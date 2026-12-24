import { describe, expect, test } from "vitest";
import { AD_HOSTS, type JobAd } from "../../src/jobs/ads";
import { track, type Tracker } from "../../src/jobs/tracker";
import { adLink, droppedNote, formatPosted, groupTracked, itemAd, localDay, mergeInbox, scoreNotice, seedFor, snippet, sourceCredit, sourceNote, visibleAds } from "../../src/client/jobsList";

const ad = (n: number, over: Partial<JobAd> = {}): JobAd => ({
  id: `arbeitnow:job-${n}`, source: "arbeitnow", title: `Entwickler ${n}`, company: "Haus GmbH", location: "Berlin", remote: false,
  url: `https://www.arbeitnow.com/jobs/job-${n}`, posted: "2026-12-01", tags: [], text: "mô tả", ...over,
});

describe("visibleAds", () => {
  test("ẩn đúng tin skipped và đếm đúng, gắn trạng thái cho tin đã theo dõi", () => {
    let t: Tracker | undefined;
    t = track(t, ad(1), "skipped", "2026-12-01");
    t = track(t, ad(2), "interested", "2026-12-01");
    t = track(t, ad(4), "skipped", "2026-12-01");
    const out = visibleAds([ad(1), ad(2), ad(3), ad(4)], t);
    expect(out.hidden).toBe(2);
    expect(out.ads.map((a) => [a.id, a.status])).toEqual([["arbeitnow:job-2", "interested"], ["arbeitnow:job-3", undefined]]);
  });
  test("chưa có bảng theo dõi thì không ẩn gì", () => {
    expect(visibleAds([ad(1), ad(2)], undefined)).toMatchObject({ hidden: 0, ads: [{ id: "arbeitnow:job-1" }, { id: "arbeitnow:job-2" }] });
  });
  test("không đổi các trường của tin và không sửa mảng đầu vào", () => {
    const ads = [ad(1)];
    const out = visibleAds(ads, track(undefined, ad(1), "applied", "2026-12-01"));
    expect(out.ads[0]).toEqual({ ...ad(1), status: "applied" });
    expect(ads[0]).not.toHaveProperty("status");
  });
});

describe("snippet", () => {
  test("ngắn hơn giới hạn thì giữ nguyên, dài hơn thì cắt và thêm …", () => {
    expect(snippet("abc", 5)).toBe("abc");
    expect(snippet("abcde", 5)).toBe("abcde");
    expect(snippet("abcdef", 5)).toBe("abcde…");
  });
  test("không cắt đôi emoji hay ký tự ngoài BMP", () => {
    const out = snippet("😀😀😀😀", 3);
    expect(out).toBe("😀😀😀…");
    expect(snippet("a👨‍👩‍👧b", 2)).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    for (let n = 0; n < 8; n++) expect(snippet("😀a😀b😀c", n)).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });
  test("max 0 hay âm thì không ném", () => {
    expect(snippet("abc", 0)).toBe("…");
    expect(snippet("abc", -3)).toBe("…");
  });
});

describe("formatPosted", () => {
  const today = "2026-12-18";
  test("hôm nay, hôm qua, vài ngày trước", () => {
    expect(formatPosted("2026-12-18", today)).toBe("hôm nay");
    expect(formatPosted("2026-12-17", today)).toBe("hôm qua");
    expect(formatPosted("2026-12-15", today)).toBe("3 ngày trước");
  });
  test("40 ngày trước thì dạng dd/MM", () => {
    expect(formatPosted("2026-11-08", today)).toBe("08/11");
  });
  test("không có ngày hoặc ngày xấu thì rỗng", () => {
    expect(formatPosted("", today)).toBe("");
    expect(formatPosted("hôm qua", today)).toBe("");
    expect(formatPosted("2026-02-30", today)).toBe("");
    expect(formatPosted("2026-12-15", "xấu")).toBe("");
  });
  test("ngày ở tương lai (đồng hồ lệch) coi như hôm nay", () => {
    expect(formatPosted("2026-12-20", today)).toBe("hôm nay");
  });
  test("qua ranh giới năm và năm nhuận", () => {
    expect(formatPosted("2025-12-31", "2026-01-02")).toBe("2 ngày trước");
    expect(formatPosted("2028-02-28", "2028-03-01")).toBe("2 ngày trước");
  });
});

describe("localDay", () => {
  test("ngày theo giờ máy, đủ hai chữ số", () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("sourceNote", () => {
  test("fresh thì không có ghi chú", () => {
    expect(sourceNote({ source: "arbeitnow", state: "fresh", fetchedAt: Date.now() })).toBeNull();
  });
  test("stale nói giờ lấy tin và có thể đã cũ, định dạng tay", () => {
    const at = new Date(2026, 11, 8, 7, 5).getTime();
    expect(sourceNote({ source: "arbeitnow", state: "stale", fetchedAt: at })).toBe("Tin từ Arbeitnow lấy lúc 07:05 08/12, nguồn đang lỗi nên có thể đã cũ.");
  });
  test("stale không có giờ vẫn nói có thể đã cũ", () => {
    expect(sourceNote({ source: "arbeitnow", state: "stale", fetchedAt: null })).toContain("có thể đã cũ");
  });
  test("down", () => {
    expect(sourceNote({ source: "arbeitnow", state: "down", fetchedAt: null })).toBe("Arbeitnow đang lỗi.");
    expect(sourceNote({ source: "adzuna", state: "down", fetchedAt: null })).toBe("Adzuna đang lỗi.");
  });
});

describe("adLink", () => {
  test("link an toàn thì trả lại, javascript: và http: thì null", () => {
    expect(adLink(ad(1))).toBe("https://www.arbeitnow.com/jobs/job-1");
    expect(adLink({ source: "arbeitnow", url: "javascript:alert(1)" })).toBeNull();
    expect(adLink({ source: "arbeitnow", url: "http://www.arbeitnow.com/jobs/1" })).toBeNull();
    // Mở thêm đúng hai tên miền trong EU, không mở theo mẫu "arbeitnow.*".
    for (const host of ["www.arbeitnow.fr", "www.arbeitnow.nl"]) expect(adLink({ source: "arbeitnow", url: `https://${host}/jobs/1` })).toBe(`https://${host}/jobs/1`);
    for (const host of ["www.arbeitnow.co.uk", "www.arbeitnow.ch", "arbeitnow.fr", "x.arbeitnow.fr", "www.arbeitnow.fr.evil.test", "www.arbeitnow.eu", "www.arbeitnow.fr@evil.test"]) {
      expect(adLink({ source: "arbeitnow", url: `https://${host}/jobs/1` })).toBeNull();
    }
    expect(adLink({ source: "adzuna", url: "https://www.arbeitnow.fr/jobs/1" })).toBeNull();
  });
  test("sai host của nguồn thì null (link Adzuna không hợp lệ cho nguồn Arbeitnow)", () => {
    expect(adLink({ source: "arbeitnow", url: "https://www.adzuna.de/x" })).toBeNull();
    expect(adLink({ source: "adzuna", url: "https://www.adzuna.de/x" })).toBe("https://www.adzuna.de/x");
  });
});

describe("sourceCredit", () => {
  test("Adzuna: chữ Adzuna, link về https://www.adzuna.de", () => {
    expect(sourceCredit("adzuna")).toEqual({ label: "Adzuna", href: "https://www.adzuna.de" });
  });
  test("Arbeitnow: link về Arbeitnow.com", () => {
    expect(sourceCredit("arbeitnow")).toEqual({ label: "Arbeitnow.com", href: "https://www.arbeitnow.com" });
  });
  test("link ghi công luôn https và đúng host của nguồn (không thành đường thoát)", () => {
    for (const source of ["arbeitnow", "adzuna"] as const) {
      const url = new URL(sourceCredit(source).href);
      expect(url.protocol).toBe("https:");
      expect(AD_HOSTS[source]).toContain(url.hostname);
    }
  });
});

describe("itemAd và groupTracked", () => {
  test("itemAd cho ra tin mà track nhận lại được", () => {
    const t = track(undefined, ad(1), "interested", "2026-12-01");
    const again = track(t, itemAd(t.items[0]!), "applied", "2026-12-02");
    expect(again.items).toHaveLength(1);
    expect(again.items[0]).toMatchObject({ id: "arbeitnow:job-1", status: "applied", at: "2026-12-02" });
  });
  test("groupTracked chia ba nhóm, giữ thứ tự", () => {
    let t: Tracker | undefined;
    t = track(t, ad(1), "applied", "2026-12-01");
    t = track(t, ad(2), "interested", "2026-12-01");
    t = track(t, ad(3), "interested", "2026-12-01");
    t = track(t, ad(4), "skipped", "2026-12-01");
    const g = groupTracked(t);
    expect(g.interested.map((i) => i.id)).toEqual(["arbeitnow:job-3", "arbeitnow:job-2"]);
    expect(g.applied.map((i) => i.id)).toEqual(["arbeitnow:job-1"]);
    expect(g.skipped.map((i) => i.id)).toEqual(["arbeitnow:job-4"]);
    expect(groupTracked(undefined)).toEqual({ interested: [], applied: [], skipped: [] });
  });
});

describe("lời báo", () => {
  test("droppedNote chỉ hiện khi có mục bị bỏ", () => {
    expect(droppedNote(undefined)).toBeNull();
    expect(droppedNote(0)).toBeNull();
    expect(droppedNote(2)).toBe("2 mục không đọc được đã bị bỏ.");
  });
  test("scoreNotice nói đúng số tin sẽ gửi, tối đa 10", () => {
    expect(scoreNotice(10)).toBe("Hồ sơ gọn và 10 tin này sẽ gửi tới AI của bạn.");
    expect(scoreNotice(25)).toBe("Hồ sơ gọn và 10 tin này sẽ gửi tới AI của bạn.");
    expect(scoreNotice(3)).toBe("Hồ sơ gọn và 3 tin này sẽ gửi tới AI của bạn.");
  });
});

describe("mergeInbox", () => {
  const job = (id: string, n: number, score: number, createdAt: number) => ({ id, ad: ad(n), score, reasons: [`lý do ${id}`], createdAt });

  test("xếp theo điểm giảm dần, hòa thì hộp mới hơn trước", () => {
    const out = mergeInbox([job("a", 1, 40, 100), job("b", 2, 90, 100), job("c", 3, 40, 200)]);
    expect(out.map((e) => e.ad.id)).toEqual(["arbeitnow:job-2", "arbeitnow:job-3", "arbeitnow:job-1"]);
  });

  test("gộp trùng ad.id: giữ điểm cao nhất và lý do của nó, nhưng nhớ mọi id hộp để xóa hết", () => {
    const out = mergeInbox([job("old", 1, 60, 100), job("new", 1, 90, 50), job("mid", 1, 70, 300)]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ score: 90, reasons: ["lý do new"], createdAt: 50 });
    expect([...out[0]!.ids].sort()).toEqual(["mid", "new", "old"]);
  });

  test("cùng điểm thì giữ hộp mới hơn; hộp rỗng thì không có gì", () => {
    expect(mergeInbox([job("a", 1, 50, 100), job("b", 1, 50, 200)])[0]).toMatchObject({ reasons: ["lý do b"] });
    expect(mergeInbox([])).toEqual([]);
  });

  test("không sửa đầu vào", () => {
    const input = [job("a", 1, 10, 1), job("b", 1, 20, 2)];
    const copy = structuredClone(input);
    mergeInbox(input);
    expect(input).toEqual(copy);
  });
});

describe("seedFor: chữ điền sẵn vào màn dán tin", () => {
  const base = { title: "Koch (m/w/d)", company: "Haus GmbH", location: "Berlin", text: "Đoạn trích ngắn", source: "arbeitnow" as const, url: "https://www.arbeitnow.com/jobs/x" };

  test("có mô tả đầy đủ thì điền nó, kèm link tin gốc", () => {
    const seed = seedFor(base, "Deine Aufgaben: kochen.");
    expect(seed.ad).toBe("Koch (m/w/d)\nHaus GmbH · Berlin\n\nDeine Aufgaben: kochen.");
    expect(seed.note).toBe("Đã điền mô tả. Xem lại rồi bấm Đọc tin.");
    expect(seed.link).toBe(base.url);
  });

  test("bị cắt, chỉ có đoạn trích, hay chỉ có tên: nói thật", () => {
    expect(seedFor(base, "a".repeat(9000)).note).toBe("Mô tả bị cắt cuối. Phần còn lại ở tin gốc.");
    expect(seedFor(base).note).toBe("Đây là đoạn trích. Dán mô tả đầy đủ từ tin gốc để khớp hơn.");
    expect(seedFor({ ...base, text: "" }).note).toBe("Chưa có mô tả. Dán từ tin gốc vào dưới.");
  });

  test("link lạ thì không đưa ra", () => {
    expect(seedFor({ ...base, url: "javascript:alert(1)" }).link).toBeNull();
    expect(seedFor({ ...base, url: "https://evil.example/x" }).link).toBeNull();
  });
});

test("mergeInbox giữ mô tả đầy đủ, kể cả khi hộp thắng không có", () => {
  const job = (id: string, score: number, full?: string) => ({ id, ad: { id: "arbeitnow:a" } as JobAd, score, reasons: [], createdAt: 1, ...(full && { full }) });
  expect(mergeInbox([job("1", 10, "cũ"), job("2", 90)])[0]!.full).toBe("cũ");
  expect(mergeInbox([job("1", 10), job("2", 90, "mới")])[0]!.full).toBe("mới");
});
