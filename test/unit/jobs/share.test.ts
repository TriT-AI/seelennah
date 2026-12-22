import { describe, expect, test } from "vitest";
import sodium from "libsodium-wrappers";
import { sealBox } from "../../../src/crypto/message";
import type { JobAd } from "../../../src/jobs/ads";
import type { Draft } from "../../../src/jobs/draft";
import {
  buildDraftShare, buildWin, CHEERS, cheerText, MAX_SHARE_BODY, parseCheer, parseDraftShare, parseWin, winText,
} from "../../../src/jobs/share";
import { track, type Tracker } from "../../../src/jobs/tracker";
import { sampleContact, sampleCv, sampleDraft, sampleLetter } from "./sample";

// Mối đe dọa: máy người kia (bị sửa, hay bản cũ) gửi `draft`, `win`, `cheer` sai khuôn để hại máy nhận: chữ quá dài, HTML,
// ký tự đảo chiều hay vô hình, khóa lạ, kiểu sai, số khổng lồ, ngày giả. Máy nhận phải bỏ cả trường (không âm thầm lọc).
// Phía gửi: bản nháp không được mang thông tin liên hệ, tin vui không được mang tên công ty, và không vượt trần hộp 12.000.

const TODAY = "2026-12-21";
const bytes = (s: string) => new TextEncoder().encode(s).length;
const okDraft = () => ({ kind: "letter", role: "Backend-Entwickler", body: "Erster Absatz.\nZweiter Absatz." });
const okWin = () => ({ day: TODAY, count: 2, streak: 3 });

describe("parseDraftShare", () => {
  test("nhận bản hợp lệ, giữ nguyên chữ", () => {
    expect(parseDraftShare(okDraft())).toEqual(okDraft());
  });

  test.each<[string, (d: any) => void]>([
    ["khóa lạ", (d) => { d.extra = "x"; }],
    ["thiếu body", (d) => { delete d.body; }],
    ["kind lạ", (d) => { d.kind = "memo"; }],
    ["kind không phải chuỗi", (d) => { d.kind = 1; }],
    ["body 7.001 byte", (d) => { d.body = "a".repeat(7_001); }],
    ["body rỗng", (d) => { d.body = ""; }],
    ["role 81 ký tự", (d) => { d.role = "a".repeat(81); }],
    ["role có xuống dòng", (d) => { d.role = "a\nb"; }],
    ["body có \\u0000", (d) => { d.body = "a\u0000b"; }],
    ["body có \\u202E (đảo chiều)", (d) => { d.body = "a\u202Eb"; }],
    ["body có \\u2066 (đảo chiều)", (d) => { d.body = "a\u2066b"; }],
    ["body có \\u200B (rộng bằng không)", (d) => { d.body = "a\u200Bb"; }],
    ["body có \\uFEFF", (d) => { d.body = "a\uFEFFb"; }],
    ["body có tab", (d) => { d.body = "a\tb"; }],
    ["body có \\r", (d) => { d.body = "a\r\nb"; }],
    ["role có \\u202E", (d) => { d.role = "a\u202Eb"; }],
    ["body có nửa cặp thay thế lẻ", (d) => { d.body = "a\ud800b"; }],
    ["body không phải chuỗi", (d) => { d.body = ["a"]; }],
    ["body toàn xuống dòng (JSON phình gấp đôi)", (d) => { d.body = "\n".repeat(3_501); }],
  ])("từ chối: %s", (_name, mutate) => {
    const d: any = okDraft();
    mutate(d);
    expect(parseDraftShare(d)).toBeNull();
  });

  test("từ chối __proto__, mảng, null, chuỗi, đối tượng có nguyên mẫu lạ", () => {
    expect(parseDraftShare(JSON.parse('{"kind":"cv","role":"a","body":"b","__proto__":{"x":1}}'))).toBeNull();
    expect(parseDraftShare([okDraft()])).toBeNull();
    expect(parseDraftShare(null)).toBeNull();
    expect(parseDraftShare(undefined)).toBeNull();
    expect(parseDraftShare("draft")).toBeNull();
    expect(parseDraftShare(Object.create({ kind: "cv" }))).toBeNull();
    class Evil { kind = "cv"; role = "a"; body = "b"; }
    expect(parseDraftShare(new Evil())).toBeNull();
  });

  test("nhận body đúng 7.000 byte", () => {
    const d = { ...okDraft(), body: "a".repeat(MAX_SHARE_BODY) };
    expect(parseDraftShare(d)?.body).toHaveLength(7_000);
  });

  test("role 80 ký tự code point nhận, kể cả emoji", () => {
    expect(parseDraftShare({ ...okDraft(), role: "😀".repeat(80) })).not.toBeNull();
    expect(parseDraftShare({ ...okDraft(), role: "😀".repeat(81) })).toBeNull();
  });

  test("role rỗng được nhận (bản nháp chưa đặt tên vị trí)", () => {
    expect(parseDraftShare({ ...okDraft(), role: "" })).not.toBeNull();
  });

  test("<script> được giữ nguyên là chữ, không lọc (vì hiện bằng văn bản thuần)", () => {
    const body = "<script>alert(1)</script> <img src=x onerror=alert(1)>";
    expect(parseDraftShare({ ...okDraft(), body })?.body).toBe(body);
  });

  test("ä ö ü ß và dấu tiếng Việt nguyên vẹn", () => {
    const body = "Größe: äöü ß. Trương Thị Ánh, Việt Nam.\nZeile zwei.";
    expect(parseDraftShare({ ...okDraft(), body })?.body).toBe(body);
  });
});

describe("parseWin", () => {
  test("nhận bản hợp lệ", () => {
    expect(parseWin(okWin(), TODAY)).toEqual(okWin());
  });
  test("nhận ngày mai (máy lệch múi giờ)", () => {
    expect(parseWin({ ...okWin(), day: "2026-12-22" }, TODAY)).not.toBeNull();
  });
  test.each<[string, (w: any) => void]>([
    ["count 0", (w) => { w.count = 0; }],
    ["count 100", (w) => { w.count = 100; }],
    ["count 1.5", (w) => { w.count = 1.5; }],
    ["count chuỗi", (w) => { w.count = "3"; }],
    ["count âm", (w) => { w.count = -1; }],
    ["count NaN", (w) => { w.count = Number.NaN; }],
    ["count Infinity", (w) => { w.count = Infinity; }],
    ["streak 0", (w) => { w.streak = 0; }],
    ["streak 1000", (w) => { w.streak = 1_000; }],
    ["streak chuỗi", (w) => { w.streak = "3"; }],
    ["day giả 2026-13-40", (w) => { w.day = "2026-13-40"; }],
    ["day 2026-02-30", (w) => { w.day = "2026-02-30"; }],
    ["day quá ngày mai", (w) => { w.day = "2026-12-23"; }],
    ["day sai dạng", (w) => { w.day = "21/12/2026"; }],
    ["day không phải chuỗi", (w) => { w.day = 20261221; }],
    ["khóa lạ company", (w) => { w.company = "ZZZ-Firma-Geheim"; }],
    ["thiếu streak", (w) => { delete w.streak; }],
    ["thiếu day", (w) => { delete w.day; }],
  ])("từ chối: %s", (_name, mutate) => {
    const w: any = okWin();
    mutate(w);
    expect(parseWin(w, TODAY)).toBeNull();
  });
  test("từ chối mảng, null, __proto__", () => {
    expect(parseWin([okWin()], TODAY)).toBeNull();
    expect(parseWin(null, TODAY)).toBeNull();
    expect(parseWin(JSON.parse('{"day":"2026-12-21","count":1,"streak":1,"__proto__":{"a":1}}'), TODAY)).toBeNull();
  });
  test("biên: count 1 và 99, streak 1 và 999 nhận", () => {
    expect(parseWin({ day: TODAY, count: 1, streak: 1 }, TODAY)).not.toBeNull();
    expect(parseWin({ day: TODAY, count: 99, streak: 999 }, TODAY)).not.toBeNull();
  });
});

describe("parseCheer", () => {
  test("nhận bốn loại hợp lệ", () => {
    for (const kind of ["tiepluc", "tuhao", "ancung", "rieng"]) {
      expect(parseCheer({ kind, day: TODAY }, TODAY)).toEqual({ kind, day: TODAY });
    }
  });
  test.each<[string, unknown]>([
    ["kind lạ", { kind: "spam", day: TODAY }],
    ["kind __proto__", { kind: "__proto__", day: TODAY }],
    ["kind constructor", { kind: "constructor", day: TODAY }],
    ["khóa lạ", { kind: "tuhao", day: TODAY, text: "x" }],
    ["thiếu day", { kind: "tuhao" }],
    ["day giả", { kind: "tuhao", day: "2026-13-40" }],
    ["day quá ngày mai", { kind: "tuhao", day: "2027-01-01" }],
    ["mảng", [{ kind: "tuhao", day: TODAY }]],
    ["null", null],
    ["chuỗi", "tuhao"],
  ])("từ chối: %s", (_name, value) => {
    expect(parseCheer(value, TODAY)).toBeNull();
  });
});

describe("chữ hiển thị dựng từ trường có cấu trúc", () => {
  test("winText có số đơn và số ngày, không có gì khác", () => {
    const text = winText({ day: TODAY, count: 3, streak: 4 }, TODAY);
    expect(text).toContain("3");
    expect(text).toContain("4");
    expect(text).not.toContain("<");
  });
  test("winText một đơn, streak 1: không khoe chuỗi", () => {
    expect(winText({ day: TODAY, count: 1, streak: 1 }, TODAY)).not.toMatch(/liền/);
  });
  test("cheerText câu chọn sẵn bỏ qua custom", () => {
    expect(cheerText({ kind: "tuhao", day: TODAY }, "chữ lạ của máy kia")).toBe(CHEERS.tuhao);
    expect(cheerText({ kind: "tuhao", day: TODAY }, "chữ lạ của máy kia")).not.toContain("lạ");
  });
  test("cheerText rieng dùng custom; rỗng thì có câu dự phòng", () => {
    expect(cheerText({ kind: "rieng", day: TODAY }, "Giỏi lắm")).toBe("Giỏi lắm");
    expect(cheerText({ kind: "rieng", day: TODAY }, "").length).toBeGreaterThan(0);
  });
  test("CHEERS: ba câu ngắn, không HTML", () => {
    expect(Object.keys(CHEERS).sort()).toEqual(["ancung", "tiepluc", "tuhao"]);
    for (const text of Object.values(CHEERS)) {
      expect(text.length).toBeLessThanOrEqual(60);
      expect(text).not.toMatch(/[<>]/);
    }
  });
});

describe("buildDraftShare", () => {
  test("T5: thư mang thông tin liên hệ đầy đủ ở nơi khác, kết quả không chứa tên, đường, email, điện thoại", () => {
    const c = sampleContact();
    const out = buildDraftShare(sampleDraft(), "letter");
    expect("error" in out).toBe(false);
    const json = JSON.stringify(out);
    for (const secret of [c.name, c.street, c.city, c.email, c.phone, "Musterstraße", "anh@example.org", "1234567"]) {
      expect(json).not.toContain(secret);
    }
    expect((out as any).kind).toBe("letter");
    expect((out as any).body).toContain("Zahlungen");
  });

  test("T5: CV cũng không chứa liên hệ, và có thân CV", () => {
    const c = sampleContact();
    const out = buildDraftShare(sampleDraft(), "cv");
    const json = JSON.stringify(out);
    for (const secret of [c.name, c.street, c.email, c.phone]) expect(json).not.toContain(secret);
    expect((out as any).body).toContain("Nordpay GmbH");
    expect((out as any).body).toContain("TypeScript");
  });

  test("hàm chỉ nhận hai tham số: không có đường nào đưa Contact vào", () => {
    expect(buildDraftShare.length).toBe(2);
  });

  test("kết quả luôn qua được parseDraftShare", () => {
    for (const kind of ["letter", "cv"] as const) {
      const out = buildDraftShare(sampleDraft(), kind);
      expect(parseDraftShare(out)).toEqual(out);
    }
  });

  test("role lấy từ bản nháp, rồi từ reading", () => {
    expect((buildDraftShare(sampleDraft(), "letter") as any).role).toBe("Backend-Entwickler");
    const d: Draft = { ...sampleDraft(), role: "" };
    expect((buildDraftShare(d, "letter") as any).role).toBe("Backend-Entwickler");
  });

  test("chữ vô hình trong thư bị làm sạch, nên vẫn qua kiểm khuôn", () => {
    const d = sampleDraft();
    d.letter!.paragraphs[0]!.text = "Hallo\u200B Welt\u202E!";
    const out = buildDraftShare(d, "letter") as any;
    expect(out.body).toContain("Hallo Welt!");
    expect(parseDraftShare(out)).not.toBeNull();
  });

  test("bản nháp rỗng trả empty", () => {
    expect(buildDraftShare({ ...sampleDraft(), letter: null, cv: null }, "letter")).toEqual({ error: "empty" });
    expect(buildDraftShare({ ...sampleDraft(), letter: null, cv: null }, "cv")).toEqual({ error: "empty" });
    const blank = sampleLetter();
    for (const p of blank.paragraphs) p.text = "  ";
    expect(buildDraftShare({ ...sampleDraft(), letter: blank }, "letter")).toEqual({ error: "empty" });
  });

  test("CV dài quá trần trả too_long, không cắt âm thầm", () => {
    const cv = sampleCv();
    cv.experience = Array.from({ length: 10 }, (_, i) => ({
      from: "2020-01", to: "2021-01", title: `Titel ${i}`, org: "Org", place: "Ort",
      items: Array.from({ length: 4 }, () => ({ text: "ä".repeat(200), source: { from: "ai" as const } })),
      source: { from: "ai" as const },
    }));
    expect(buildDraftShare({ ...sampleDraft(), cv }, "cv")).toEqual({ error: "too_long" });
  });

  test("T7: ở đúng trần 7.000 byte (cả các dạng chữ xấu nhất), hộp niêm phong vẫn ≤ 12.000 ký tự và khớp BOX", async () => {
    await sodium.ready;
    const key = sodium.randombytes_buf(32);
    // Mỗi body dưới đây đo như JSON đúng 7.000 byte: ASCII, xuống dòng (thành \\n, 2 byte), ä (2 byte), emoji (4 byte).
    for (const body of ["a".repeat(7_000), "\n".repeat(3_500), "ä".repeat(3_500), "😀".repeat(1_750)]) {
      const draft = { kind: "letter", role: "😀".repeat(80), body };
      expect(parseDraftShare(draft)).not.toBeNull();
      const box = await sealBox(key, { room: "r", from: "an", id: "i", kind: "msg" }, { n: 1, text: "Bản nháp thư", draft });
      expect(box.length).toBeLessThanOrEqual(12_000);
      expect(box).toMatch(/^[\w-]{4,12000}$/);
    }
  });

  test("T7: bản dựng từ bản nháp mẫu nằm dưới trần và niêm phong vừa hộp", async () => {
    await sodium.ready;
    const key = sodium.randombytes_buf(32);
    for (const kind of ["letter", "cv"] as const) {
      const out = buildDraftShare(sampleDraft(), kind) as any;
      expect(bytes(JSON.stringify(out.body).slice(1, -1))).toBeLessThanOrEqual(MAX_SHARE_BODY);
      const box = await sealBox(key, { room: "r", from: "an", id: "i", kind: "msg" }, { n: 1, text: "x", draft: out });
      expect(box).toMatch(/^[\w-]{4,12000}$/);
    }
  });
});

describe("buildWin", () => {
  const ad = (n: number, company = "Haus GmbH"): JobAd => ({
    id: `arbeitnow:job-${n}`, source: "arbeitnow", title: `Softwareentwickler ${n} (m/w/d)`, company, location: "Berlin", remote: false,
    url: `https://www.arbeitnow.com/jobs/companies/haus/job-${n}`, posted: "2026-12-01", tags: [], text: "",
  });
  const day = (offset: number) => new Date(Date.UTC(2026, 11, 21 + offset)).toISOString().slice(0, 10);
  /** `plan`: cho mỗi ngày (offset so với hôm nay) số đơn đã nộp. */
  const tracked = (plan: Record<number, number>, company = "Haus GmbH"): Tracker => {
    let t: Tracker | undefined;
    let n = 0;
    for (const [off, count] of Object.entries(plan)) for (let i = 0; i < count; i++) t = track(t, ad(n++, company), "applied", day(Number(off)));
    return t ?? { items: [] };
  };

  test("T4: tin vui dựng từ số, không có tên công ty", () => {
    const win = buildWin(tracked({ 0: 1 }, "ZZZ-Firma-Geheim"), TODAY);
    expect(win).toEqual({ day: TODAY, count: 1, streak: 1 });
    expect(JSON.stringify(win)).not.toContain("ZZZ-Firma-Geheim");
    expect(JSON.stringify(win)).not.toContain("Softwareentwickler");
    expect(JSON.stringify(win)).not.toContain("arbeitnow");
    expect(winText(win!, TODAY)).not.toContain("ZZZ");
  });

  test("hôm nay không nộp đơn nào thì null", () => {
    expect(buildWin({ items: [] }, TODAY)).toBeNull();
    expect(buildWin(tracked({ [-1]: 2 }), TODAY)).toBeNull();
  });

  test("chỉ tính mục applied, không tính quan tâm hay bỏ qua", () => {
    let t = track(undefined, ad(1), "interested", TODAY);
    t = track(t, ad(2), "skipped", TODAY);
    expect(buildWin(t, TODAY)).toBeNull();
    t = track(t, ad(3), "applied", TODAY);
    expect(buildWin(t, TODAY)?.count).toBe(1);
  });

  test("đếm đúng số đơn hôm nay", () => {
    expect(buildWin(tracked({ 0: 3, [-1]: 5 }), TODAY)?.count).toBe(3);
  });

  test("nộp 3 ngày liền thì streak 3", () => {
    expect(buildWin(tracked({ 0: 1, [-1]: 1, [-2]: 2 }), TODAY)?.streak).toBe(3);
  });

  test("đứt một ngày thì tính lại từ chỗ đứt", () => {
    expect(buildWin(tracked({ 0: 1, [-1]: 1, [-3]: 4, [-4]: 1 }), TODAY)?.streak).toBe(2);
    expect(buildWin(tracked({ 0: 1, [-2]: 1 }), TODAY)?.streak).toBe(1);
  });

  test("số đơn tối đa 99: trên đó cắt về 99, và qua được parseWin", () => {
    const items = Array.from({ length: 60 }, (_, i) => ad(i));
    let t: Tracker | undefined;
    for (const a of items) t = track(t, a, "applied", TODAY);
    expect(buildWin(t!, TODAY)?.count).toBe(60);
    const forged: Tracker = { items: Array.from({ length: 150 }, (_, i) => ({ ...t!.items[i % 60]!, id: `arbeitnow:x-${i}` })) };
    const win = buildWin(forged, TODAY);
    expect(win?.count).toBe(99);
    expect(parseWin(win, TODAY)).toEqual(win);
  });

  test("today sai dạng thì null, không ném lỗi", () => {
    expect(buildWin(tracked({ 0: 1 }), "hôm nay")).toBeNull();
  });
});

// M4: ngày phải thật sự gần. Ngày cũ vô nghĩa (0000-01-01) hay quá một tuần là tin vui kẹt hoặc khai gian, bỏ cả trường.
describe("tuổi của ngày", () => {
  test("đúng 7 ngày trước vẫn nhận, 8 ngày thì bỏ (win và cheer)", () => {
    expect(parseWin({ day: "2026-12-14", count: 1, streak: 1 }, TODAY)).not.toBeNull();
    expect(parseWin({ day: "2026-12-13", count: 1, streak: 1 }, TODAY)).toBeNull();
    expect(parseCheer({ kind: "tuhao", day: "2026-12-14" }, TODAY)).not.toBeNull();
    expect(parseCheer({ kind: "tuhao", day: "2026-12-13" }, TODAY)).toBeNull();
  });
  test.each(["0000-01-01", "1970-01-01", "2025-12-21"])("ngày xa %s bị bỏ", (day) => {
    expect(parseWin({ day, count: 1, streak: 1 }, TODAY)).toBeNull();
    expect(parseCheer({ kind: "tuhao", day }, TODAY)).toBeNull();
  });
  test("ngày mai vẫn nhận (lệch múi giờ)", () => {
    expect(parseWin({ day: "2026-12-22", count: 1, streak: 1 }, TODAY)).not.toBeNull();
  });
});

describe("winText dùng ngày thật", () => {
  test("trùng hôm nay thì nói 'Hôm nay'", () => {
    expect(winText({ day: TODAY, count: 2, streak: 1 }, TODAY)).toMatch(/^Hôm nay mình đã nộp 2 đơn/);
  });
  test("ngày khác thì nói ngày dd/mm, không nói 'Hôm nay'", () => {
    const text = winText({ day: "2026-12-18", count: 2, streak: 3 }, TODAY);
    expect(text).toContain("18/12");
    expect(text).not.toContain("Hôm nay");
    expect(text).toContain("2 đơn");
  });
});
