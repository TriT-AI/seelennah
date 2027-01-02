import { describe, expect, it, test } from "vitest";
import { AD_HOSTS, AD_LIMITS, cleanLine, cleanText, isSafeAdUrl, parseJobAd, type JobAd } from "../../../src/jobs/ads";
import { expectFast } from "../fast";

// Mối đe dọa: tin tuyển dụng do người lạ viết (nhà tuyển dụng hay kẻ chèn vào nguồn) và nguồn có thể bị chiếm.
//  - Chèn thẻ/script để chạy mã ở máy người đọc, hoặc để "dạy" AI làm theo (prompt injection).
//  - Chữ lừa mắt: ký tự đảo chiều (U+202E), ký tự rộng 0, thực thể mã hóa hai lần.
//  - Link `javascript:`, `http:`, host giả để dẫn người dùng tới trang lạ.
//  - Tin khổng lồ hay chuỗi gây backtracking để làm Durable Object treo (ReDoS).

describe("cleanText", () => {
  it("bỏ script và style, giữ chữ quanh chúng", () => {
    expect(cleanText("<p>Koch</p><script>alert(1)</script><style>p{}</style>gesucht", 1000)).toBe("Koch\ngesucht");
  });

  it("script không đóng thì bỏ hết phần sau", () => {
    expect(cleanText("Koch<script>alert(1) und noch viel mehr", 1000)).toBe("Koch");
    expect(cleanText("Koch<SCRIPT >x", 1000)).toBe("Koch");
    expect(cleanText("Koch<scr", 1000)).toBe("Koch");
  });

  it.each(["script", "style", "template", "noscript", "iframe"])("bỏ ruột thẻ %s, kể cả viết hoa", (tag) => {
    expect(cleanText(`a<${tag.toUpperCase()}>SECRET</${tag}>b`, 1000)).toBe("ab");
  });

  it("bỏ thẻ có thuộc tính nguy hiểm, chỉ để lại chữ", () => {
    expect(cleanText("<img src=x onerror=alert(1)>Koch", 1000)).toBe("Koch");
    expect(cleanText('<a href="javascript:alert(1)">Bewerben</a>', 1000)).toBe("Bewerben");
    expect(cleanText("a<!-- <script>x</script> -->b", 1000)).toBe("ab");
    expect(cleanText("a<!-- không đóng", 1000)).toBe("a");
  });

  it("giải mã thực thể đúng một lần, kết quả là chữ trơ chứ không phải thẻ", () => {
    expect(cleanText("&lt;b&gt;", 1000)).toBe("<b>");
    expect(cleanText("&lt;script&gt;alert(1)&lt;/script&gt;", 1000)).toBe("<script>alert(1)</script>");
    expect(cleanText("&amp;lt;", 1000)).toBe("&lt;");
    expect(cleanText("&amp;amp;", 1000)).toBe("&amp;");
  });

  it("thực thể tên và số", () => {
    expect(cleanText("&auml;&szlig;&#228;&#x1F600;", 1000)).toBe("äßä😀");
    expect(cleanText("a&nbsp;b &euro; &ndash; &quot;x&quot; &apos;y&apos;", 1000)).toBe('a b € – "x" \'y\'');
  });

  it("thực thể hỏng bị bỏ, thực thể lạ để nguyên", () => {
    expect(cleanText("a&#0;b&#xD800;c&#99999999;d&#x110000;e", 1000)).toBe("abcde");
    expect(cleanText("&unbekannt; &amp", 1000)).toBe("&unbekannt; &amp");
  });

  it("thẻ khối thành dòng mới", () => {
    expect(cleanText("a<br>b<br/>c<div>d</div>e", 1000)).toBe("a\nb\nc\nd\ne");
    expect(cleanText("<ul><li>eins</li><li>zwei</li></ul>", 1000)).toBe("- eins\n- zwei");
    expect(cleanText("<h1>T</h1>x<tr>y", 1000)).toBe("T\nx\ny");
  });

  it("gộp dòng trống thừa và khoảng trắng", () => {
    expect(cleanText("a<br><br><br><br><br>b", 1000)).toBe("a\n\nb");
    expect(cleanText("  a \t  b  \r\n\r\n\r\n\r\n c  ", 1000)).toBe("a b\n\nc");
  });

  it("bỏ ký tự đảo chiều, rộng 0, điều khiển, ký tự thẻ vô hình", () => {
    const bad = "\u202A\u202B\u202C\u202D\u202E\u2066\u2067\u2068\u2069\u200B\u200C\u200D\u2060\uFEFF\u200E\u200F\u061C\u00AD\u0000\u0007\u001B\u007F\u0085\u{E0041}\u{E0001}";
    expect(cleanText(`Ko${bad}ch`, 1000)).toBe("Koch");
    expect(cleanText("txt\u202Eexe.pdf", 1000)).toBe("txtexe.pdf");
  });

  it("bỏ nửa cặp thay thế mồ côi", () => {
    expect(cleanText("a\uD800b\uDC00c", 1000)).toBe("abc");
    expect(cleanText("😀", 1000)).toBe("😀");
  });

  it("kết quả ở dạng NFC", () => {
    expect(cleanText("Köln", 1000)).toBe("Köln");
    expect(cleanText("Köln", 1000)).toBe("Köln".normalize("NFC"));
  });

  it("cắt theo code point, không để nửa cặp thay thế, thêm …", () => {
    expect(cleanText("abcdefghij", 5)).toBe("abcd…");
    expect(cleanText("abcde", 5)).toBe("abcde");
    const out = cleanText("😀".repeat(10), 4);
    expect(out).toBe("😀😀😀…");
    expect(Array.from(out)).toHaveLength(4);
    expect(/\p{Cs}/u.test(out)).toBe(false); // không có nửa cặp thay thế mồ côi
  });

  it("không bao giờ dài hơn max (kể cả dấu …)", () => {
    for (const max of [1, 2, 3, 10]) expect(Array.from(cleanText("x".repeat(500), max)).length).toBeLessThanOrEqual(max);
  });

  it("mô tả thô bị cắt còn raw trước khi làm sạch", () => {
    // Thẻ script nằm sau mốc 100.000 ký tự: phần đó không bao giờ được xét.
    const out = cleanText(`${"a".repeat(AD_LIMITS.raw)}<script>alert(1)</script>tail`, 10_000_000);
    expect(out).toBe("a".repeat(AD_LIMITS.raw));
  });

  it("'<' không phải thẻ thì giữ là chữ", () => {
    expect(cleanText("5 < 6 und 7 > 3", 1000)).toBe("5 < 6 und 7 > 3");
  });

  it("đầu vào thù địch chạy xong nhanh: không có backtracking", () => {
    const inputs = ["<".repeat(1_000_000), "<script".repeat(50_000), "<!--".repeat(250_000), "&#x".repeat(300_000), "<a ".repeat(300_000), "&".repeat(1_000_000)];
    for (const input of inputs) {
      for (const fn of [cleanText, cleanLine]) expectFast(() => fn(input, 1000), 200);
    }
  });
});

describe("cleanLine", () => {
  it("đổi xuống dòng thành một khoảng trắng", () => {
    expect(cleanLine("a<br>b\nc\r\nd<p>e</p>", 1000)).toBe("a b c d e");
  });
  it("toàn khoảng trắng thì rỗng", () => {
    expect(cleanLine(" \n\t\u200B \u202E ", 1000)).toBe("");
  });
  it("cũng bỏ script và cắt", () => {
    expect(cleanLine("Koch<script>x</script> (m/w/d)", 1000)).toBe("Koch (m/w/d)");
    expect(cleanLine("abcdefghij", 5)).toBe("abcd…");
  });
});

describe("isSafeAdUrl", () => {
  const good = "https://www.arbeitnow.com/jobs/companies/se3/ui-ux-86585";

  it("nhận link đúng", () => {
    expect(isSafeAdUrl("arbeitnow", good)).toBe(true);
    expect(isSafeAdUrl("adzuna", "https://www.adzuna.de/details/123?x=1")).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "http://www.arbeitnow.com/x",
    "https://evil.test/x",
    "https://www.arbeitnow.com.evil.test/",
    "https://u:p@www.arbeitnow.com/",
    "https://www.arbeitnow.com:8443/",
    "data:text/html,x",
    `https://www.arbeitnow.com/${"a".repeat(480)}`,
    "https://www.arbeitnow.com./x",
    "https://arbeitnow.com/x",
    "https://www.arbeitnow.com\\@evil.test/",
    "https://www.arbeitnow.com/a b",
    "https://www.arbeitnow.com/\u202Efdp",
    "https://www.arbeitnow.com/x\n",
    " https://www.arbeitnow.com/x",
    "//www.arbeitnow.com/x",
    "",
    123,
    null,
    undefined,
    {},
    ["https://www.arbeitnow.com/x"],
  ])("từ chối %j", (url) => {
    expect(isSafeAdUrl("arbeitnow", url)).toBe(false);
  });

  it("chuỗi đúng 500 ký tự thì nhận, 501 thì từ chối", () => {
    const base = "https://www.arbeitnow.com/";
    expect(isSafeAdUrl("arbeitnow", base + "a".repeat(500 - base.length))).toBe(true);
    expect(isSafeAdUrl("arbeitnow", base + "a".repeat(501 - base.length))).toBe(false);
  });

  it("host của nguồn này không dùng được cho nguồn kia", () => {
    expect(isSafeAdUrl("adzuna", good)).toBe(false);
    expect(isSafeAdUrl("arbeitnow", "https://www.adzuna.de/x")).toBe(false);
  });

  it("danh sách host đúng như kế hoạch", () => {
    expect(AD_HOSTS).toEqual({ arbeitnow: ["www.arbeitnow.com", "www.arbeitnow.fr", "www.arbeitnow.nl"], adzuna: ["www.adzuna.de", "adzuna.de"],
      company: ["job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "jobs.ashbyhq.com", "jobs.lever.co", "jobs.eu.lever.co", "jobs.smartrecruiters.com"] });
  });
});

describe("link của trang công ty", () => {
  test.each(["https://codecentric.jobs.personio.de/job/1", "https://ailylabs.jobs.personio.com/job/1", "https://jobs.ashbyhq.com/DeepL/x"])("nhận %s", (url) => {
    expect(isSafeAdUrl("company", url)).toBe(true);
    expect(isSafeAdUrl("arbeitnow", url)).toBe(false); // host của nguồn này không dùng được cho nguồn kia
  });
  test.each([
    "http://codecentric.jobs.personio.de/job/1", "https://jobs.personio.de/job/1", "https://a.b.jobs.personio.de/", "https://jobs.personio.de.evil.test/",
    "https://evil.test/x.jobs.personio.de", "https://x.jobs.personio.de:8443/", "https://u@x.jobs.personio.de/", "https://xjobs.personio.de/", "https://x.jobs.personio.eu/", "https://jobs.ashbyhq.com.evil.test/",
  ])("từ chối %s", (url) => expect(isSafeAdUrl("company", url)).toBe(false));
});

describe("parseJobAd", () => {
  const sample = (): JobAd => ({
    id: "arbeitnow:ui-ux-86585",
    source: "arbeitnow",
    title: "Softwareentwickler (m/w/d)",
    company: "Haus GmbH",
    location: "Berlin",
    remote: false,
    url: "https://www.arbeitnow.com/jobs/companies/se3/ui-ux-86585",
    posted: "2026-12-01",
    tags: ["IT", "Berlin"],
    text: "Wir suchen.\n- Java\n- SQL",
  });

  it("nhận tin mẫu và trả bản sao", () => {
    const input = sample();
    const out = parseJobAd(input);
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });

  it("nhận remote null, posted rỗng, text rỗng, tags rỗng", () => {
    expect(parseJobAd({ ...sample(), remote: null, posted: "", text: "", tags: [], location: "" })).not.toBeNull();
  });

  it("nhận đúng giới hạn", () => {
    const edge = { ...sample(), title: "t".repeat(150), company: "c".repeat(100), location: "l".repeat(100), text: "x".repeat(1000), tags: Array(5).fill("g".repeat(40)) };
    expect(parseJobAd(edge)).not.toBeNull();
  });

  test.each<[string, unknown]>([
    ["trường lạ html", { ...sample(), html: "<b>x</b>" }],
    ["trường lạ __proto__", JSON.parse(`{"id":"arbeitnow:a","source":"arbeitnow","title":"t","company":"c","location":"","remote":null,"url":"https://www.arbeitnow.com/x","posted":"","tags":[],"text":"","__proto__":{"x":1}}`)],
    ["thiếu trường", (() => { const { posted: _p, ...rest } = sample(); return rest; })()],
    ["id ../", { ...sample(), id: "arbeitnow:../x" }],
    ["id nguồn lạ", { ...sample(), id: "other:1" }],
    ["id khác nguồn", { ...sample(), id: "adzuna:1" }],
    ["id rỗng phần sau", { ...sample(), id: "arbeitnow:" }],
    ["id 121 ký tự", { ...sample(), id: `arbeitnow:${"a".repeat(121)}` }],
    ["source lạ", { ...sample(), source: "linkedin" }],
    ["title rỗng", { ...sample(), title: "" }],
    ["title toàn khoảng trắng", { ...sample(), title: "   " }],
    ["title 151 ký tự", { ...sample(), title: "t".repeat(151) }],
    ["title có U+202E", { ...sample(), title: "Koch\u202Egnp" }],
    ["title có rộng 0", { ...sample(), title: "Ko\u200Bch" }],
    ["title có xuống dòng", { ...sample(), title: "Ko\nch" }],
    ["title có khoảng trắng đầu", { ...sample(), title: " Koch" }],
    ["title không NFC", { ...sample(), title: "Köln" }],
    ["title không phải chuỗi", { ...sample(), title: 5 }],
    ["company 101 ký tự", { ...sample(), company: "c".repeat(101) }],
    ["location 101 ký tự", { ...sample(), location: "l".repeat(101) }],
    ["tags 6 mục", { ...sample(), tags: ["a", "b", "c", "d", "e", "f"] }],
    ["tag 41 ký tự", { ...sample(), tags: ["g".repeat(41)] }],
    ["tag rỗng", { ...sample(), tags: [""] }],
    ["tag không phải chuỗi", { ...sample(), tags: [1] }],
    ["tags không phải mảng", { ...sample(), tags: "IT" }],
    ["text 1.001 ký tự", { ...sample(), text: "x".repeat(1001) }],
    ["text có U+202E", { ...sample(), text: "a\u202Eb" }],
    ["text có ký tự điều khiển", { ...sample(), text: "a\u0000b" }],
    ["remote chuỗi", { ...sample(), remote: "true" }],
    ["remote số", { ...sample(), remote: 1 }],
    ["posted tháng 13", { ...sample(), posted: "2026-13-01" }],
    ["posted ngày 30/2", { ...sample(), posted: "2026-02-30" }],
    ["posted ISO đầy đủ", { ...sample(), posted: "2026-12-01T00:00:00Z" }],
    ["url javascript", { ...sample(), url: "javascript:alert(1)" }],
    ["url http", { ...sample(), url: "http://www.arbeitnow.com/x" }],
    ["url host lạ", { ...sample(), url: "https://evil.test/x" }],
    ["null", null],
    ["mảng", [sample()]],
    ["chuỗi", "x"],
    ["số", 5],
    ["undefined", undefined],
  ])("từ chối: %s", (_name, value) => {
    expect(parseJobAd(value)).toBeNull();
  });

  it("từ chối đối tượng có nguyên mẫu lạ", () => {
    class Fake { id = "arbeitnow:a"; }
    expect(parseJobAd(Object.assign(new Fake(), sample()))).toBeNull();
  });

  it("chạy nhanh với tin khổng lồ", () => {
    expectFast(() => {
      parseJobAd({ ...sample(), text: "x".repeat(5_000_000) });
      parseJobAd({ ...sample(), tags: Array(1_000_000).fill("a") });
    }, 200);
  });
});

// ---------- Sau review lô B ----------

const sample = (): JobAd => ({
  id: "arbeitnow:ui-ux-86585",
  source: "arbeitnow",
  title: "Softwareentwickler (m/w/d)",
  company: "Haus GmbH",
  location: "Berlin",
  remote: false,
  url: "https://www.arbeitnow.com/jobs/companies/haus/ui-ux-86585",
  posted: "2025-01-01",
  tags: ["IT"],
  text: "Wir suchen",
});

describe("ký tự vô hình theo thuộc tính Unicode (không theo danh sách tay)", () => {
  // Mỗi ký tự viết bằng \u để mã nguồn không chứa ký tự ẩn thật (Trojan Source).
  const invisible: Array<[string, string]> = [
    ["bộ chọn biến thể U+FE0F", "\uFE0F"],
    ["bộ chọn biến thể U+FE00", "\uFE00"],
    ["bộ chọn biến thể U+E0100", "\u{E0100}"],
    ["bộ chọn biến thể U+E01EF", "\u{E01EF}"],
    ["thực thể &#xE0100;", "&#xE0100;"],
    ["U+180E", "\u180E"],
    ["U+FFF9", "\uFFF9"],
    ["U+206A", "\u206A"],
    ["U+206F", "\u206F"],
    ["U+0600", "\u0600"],
    ["U+034F", "\u034F"],
    ["U+1D173", "\u{1D173}"],
    ["Hangul filler U+3164", "\u3164"],
    ["Hangul filler U+115F", "\u115F"],
    ["Hangul filler U+FFA0", "\uFFA0"],
    ["ô braille trống U+2800 (Minor 8: trước đây chỉ frame.ts bỏ nó)", "\u2800"],
    ["vùng riêng U+E000", "\uE000"],
    ["vùng riêng U+F0000", "\u{F0000}"],
  ];

  test.each(invisible)("cleanText và cleanLine bỏ %s", (_name, ch) => {
    expect(cleanText(`Ko${ch}ch`, 1000)).toBe("Koch");
    expect(cleanLine(`Ko${ch}ch`, 1000)).toBe("Koch");
  });

  test.each(invisible.filter(([, ch]) => !ch.startsWith("&")))("parseJobAd từ chối %s ở title, company, location, tag và text", (_name, ch) => {
    for (const field of ["title", "company", "location", "text"] as const) {
      expect(parseJobAd({ ...sample(), [field]: `a${ch}b` })).toBeNull();
    }
    expect(parseJobAd({ ...sample(), tags: [`a${ch}b`] })).toBeNull();
  });

  it("chữ thường vẫn nguyên: dấu tiếng Việt, ä, emoji", () => {
    expect(cleanText("ä😀 Đặng Thị Hà", 1000)).toBe("ä😀 Đặng Thị Hà");
    expect(parseJobAd({ ...sample(), title: "ä😀 Entwickler" })).not.toBeNull();
  });
});

describe("id không bắt đầu bằng dấu chấm", () => {
  test.each(["arbeitnow:..", "arbeitnow:.x", "arbeitnow:-x", "arbeitnow:_x"])("parseJobAd từ chối %s", (id) => {
    expect(parseJobAd({ ...sample(), id })).toBeNull();
  });
  it("vẫn nhận id thường", () => {
    expect(parseJobAd({ ...sample(), id: "arbeitnow:ui-ux_86585.v2" })).not.toBeNull();
  });
});

describe("dấu kết hợp chồng chất (Zalgo)", () => {
  const zalgo = `x${"\u0301".repeat(500)}b`; // x không có chữ ghép sẵn với dấu này, nên NFC không gộp
  it("gộp còn tối đa 3 dấu liên tiếp", () => {
    expect(cleanText(zalgo, 1000)).toBe(`x${"\u0301".repeat(3)}b`);
    expect(cleanLine(zalgo, 1000)).toBe(`x${"\u0301".repeat(3)}b`);
  });
  it("dấu tiếng Việt thường (1 đến 2 dấu) không đổi", () => {
    expect(cleanText("Việt Nam, ệ, Hà Nội", 1000)).toBe("Việt Nam, ệ, Hà Nội");
  });
  it("parseJobAd từ chối chuỗi có hơn 3 dấu liên tiếp", () => {
    expect(parseJobAd({ ...sample(), title: zalgo })).toBeNull();
  });
});

describe("link được lưu ở dạng chuẩn", () => {
  it("parseJobAd trả parsed.href", () => {
    const ad = parseJobAd({ ...sample(), url: "https://WWW.Arbeitnow.com/a/./b" });
    expect(ad?.url).toBe("https://www.arbeitnow.com/a/b");
  });
});
