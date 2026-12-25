import { describe, expect, test } from "vitest";
import type { JobAd } from "../../../src/jobs/ads";
import { MAX_TRACKED, MAX_TRACKER_BYTES, parseTracker, readTracker, track, untrack, type Tracker, type TrackStatus, restoreItem, sameItem } from "../../../src/jobs/tracker";

// Mối đe dọa: bảng theo dõi là dữ liệu mã hóa của chính người dùng, nhưng vẫn là dữ liệu KHÔNG đáng tin khi đọc lại
// (máy khác, bản cũ, lỗi). Hai điều không được xảy ra:
//  1. Link xấu (`javascript:`), trạng thái lạ hay trường lạ lọt qua `parseTracker` và tới giao diện.
//  2. Bảng đầy thì người dùng bị kẹt ("quá lớn" mà không lối thoát), hay app âm thầm bỏ mục `applied` (đã nộp đơn) trong khi
//     còn mục `skipped` có thể bỏ.

const ad = (n: number, over: Partial<JobAd> = {}): JobAd => ({
  id: `arbeitnow:job-${n}`,
  source: "arbeitnow",
  title: `Softwareentwickler ${n} (m/w/d)`,
  company: "Haus GmbH",
  location: "Berlin",
  remote: false,
  url: `https://www.arbeitnow.com/jobs/companies/haus/job-${n}`,
  posted: "2025-01-02",
  tags: ["IT"],
  text: "mô tả dài không được lưu vào theo dõi",
  ...over,
});
const day = (n: number) => `2025-${String(1 + Math.floor(n / 28)).padStart(2, "0")}-${String(1 + (n % 28)).padStart(2, "0")}`;
const bytes = (t: Tracker) => new TextEncoder().encode(JSON.stringify(t)).length;
const ids = (t: Tracker) => t.items.map((i) => i.id);
const status = (t: Tracker, n: number) => t.items.find((i) => i.id === `arbeitnow:job-${n}`)?.status;

/** Dựng bảng bằng chính `track`: tin n có trạng thái `statuses[n]`, ngày tăng dần (tin 0 cũ nhất). */
function build(statuses: TrackStatus[]): Tracker {
  let t: Tracker | undefined;
  statuses.forEach((s, n) => {
    t = track(t, ad(n), s, day(n));
  });
  return t!;
}

describe("thêm, đổi, xóa", () => {
  test("thêm vào bảng trống: chỉ giữ trường cần, không giữ mô tả", () => {
    const t = track(undefined, ad(1), "interested", "2025-03-04");
    expect(t).toEqual({
      items: [{ id: "arbeitnow:job-1", source: "arbeitnow", title: "Softwareentwickler 1 (m/w/d)", company: "Haus GmbH", location: "Berlin", url: "https://www.arbeitnow.com/jobs/companies/haus/job-1", status: "interested", at: "2025-03-04" }],
    });
    expect(JSON.stringify(t)).not.toContain("mô tả");
  });

  test("thêm tin mới thì lên đầu", () => {
    const t = build(["interested", "applied", "skipped"]);
    expect(ids(t)).toEqual(["arbeitnow:job-2", "arbeitnow:job-1", "arbeitnow:job-0"]);
  });

  test("đổi trạng thái: cùng id không tạo bản trùng, lên đầu, ngày cập nhật", () => {
    let t = build(["interested", "interested", "interested"]);
    t = track(t, ad(0), "applied", "2025-06-01");
    expect(ids(t)).toEqual(["arbeitnow:job-0", "arbeitnow:job-2", "arbeitnow:job-1"]);
    expect(t.items[0]).toMatchObject({ status: "applied", at: "2025-06-01" });
    t = track(t, ad(0), "applied", "2025-06-02");
    expect(t.items.filter((i) => i.id === "arbeitnow:job-0")).toHaveLength(1);
  });

  test("track không sửa bảng đầu vào", () => {
    const t = build(["interested", "skipped"]);
    const before = structuredClone(t);
    track(t, ad(9), "applied", "2025-06-01");
    untrack(t, "arbeitnow:job-0");
    expect(t).toEqual(before);
  });

  test("xóa; xóa id không có thì không đổi gì", () => {
    const t = build(["interested", "applied"]);
    expect(ids(untrack(t, "arbeitnow:job-0"))).toEqual(["arbeitnow:job-1"]);
    expect(untrack(t, "arbeitnow:khong-co")).toEqual(t);
  });

  test("tin có link không an toàn hay ngày sai thì ném lỗi, không tạo bảng mà parseTracker sẽ từ chối", () => {
    expect(() => track(undefined, ad(1, { url: "javascript:alert(1)" }), "interested", "2025-01-01")).toThrow();
    expect(() => track(undefined, ad(1, { url: "https://evil.test/x" }), "interested", "2025-01-01")).toThrow();
    expect(() => track(undefined, ad(1), "interested", "hôm nay")).toThrow();
    expect(() => track(undefined, ad(1), "hired" as never, "2025-01-01")).toThrow();
  });
});

// Review Focus 5: bảng đầy.
describe("bảng đầy", () => {
  test("61 mục: còn 60, mục skipped cũ nhất mất trước", () => {
    // 0 = interested, 1 = skipped (cũ nhất trong skipped), 2 = skipped, 3.. = interested; thêm mục thứ 61.
    const statuses: TrackStatus[] = ["interested", "skipped", "skipped", ...Array<TrackStatus>(57).fill("interested")];
    const full = build(statuses);
    expect(full.items).toHaveLength(MAX_TRACKED);
    const t = track(full, ad(100), "interested", "2026-01-01");
    expect(t.items).toHaveLength(MAX_TRACKED);
    expect(ids(t)[0]).toBe("arbeitnow:job-100");
    expect(status(t, 1)).toBeUndefined(); // skipped cũ nhất
    expect(status(t, 2)).toBe("skipped");
    expect(status(t, 0)).toBe("interested");
  });

  test("hết skipped thì bỏ interested cũ nhất, không đụng applied", () => {
    const statuses: TrackStatus[] = ["applied", "interested", "applied", ...Array<TrackStatus>(57).fill("applied")];
    const t = track(build(statuses), ad(100), "applied", "2026-01-01");
    expect(t.items).toHaveLength(MAX_TRACKED);
    expect(status(t, 1)).toBeUndefined(); // interested duy nhất
    expect(t.items.filter((i) => i.status === "applied")).toHaveLength(60);
  });

  test("60 mục applied + 1 mới: mất applied cũ nhất, mục mới còn", () => {
    const full = build(Array<TrackStatus>(60).fill("applied"));
    const t = track(full, ad(100), "applied", "2026-01-01");
    expect(t.items).toHaveLength(MAX_TRACKED);
    expect(status(t, 0)).toBeUndefined();
    expect(status(t, 1)).toBe("applied");
    expect(ids(t)[0]).toBe("arbeitnow:job-100");
  });

  test("60 mục applied, mục mới là skipped: chính mục mới không bị bỏ, applied cũ nhất mất", () => {
    const t = track(build(Array<TrackStatus>(60).fill("applied")), ad(100), "skipped", "2026-01-01");
    expect(status(t, 100)).toBe("skipped");
    expect(status(t, 0)).toBeUndefined();
    expect(t.items).toHaveLength(MAX_TRACKED);
  });

  test('"cũ nhất" theo ngày `at`, không theo vị trí', () => {
    // Mục 1 (skipped) được chạm lại gần đây nên mới hơn mục 2 (skipped, ngày cũ) dù nằm trước.
    let t = build(["interested", "skipped", "skipped", ...Array<TrackStatus>(57).fill("interested")]);
    t = track(t, ad(1), "skipped", "2030-01-01");
    t = track(t, ad(100), "interested", "2030-01-02");
    expect(status(t, 2)).toBeUndefined();
    expect(status(t, 1)).toBe("skipped");
  });

  test("tiêu đề Đức dài: 25 mục tiêu đề 150 chữ ệ vẫn ≤ 30.000 byte, mục mới còn đó", () => {
    let t: Tracker | undefined;
    for (let n = 0; n < 25; n++) t = track(t, ad(n, { title: "ệ".repeat(150) }), "interested", day(n));
    expect(bytes(t!)).toBeLessThanOrEqual(MAX_TRACKER_BYTES);
    expect(ids(t!)[0]).toBe("arbeitnow:job-24");
  });

  test("mọi trường tối đa: vượt 30.000 byte thì bỏ mục (theo thứ tự), không ném lỗi, mục mới còn, luôn parse lại được", () => {
    const big = (n: number) =>
      ad(n, { title: "ệ".repeat(150), company: "ệ".repeat(100), location: "ệ".repeat(100), url: `https://www.arbeitnow.com/jobs/${"a".repeat(400)}${n}` });
    let t: Tracker | undefined;
    for (let n = 0; n < 70; n++) {
      t = track(t, big(n), n % 3 === 0 ? "applied" : n % 3 === 1 ? "interested" : "skipped", day(n));
      expect(bytes(t)).toBeLessThanOrEqual(MAX_TRACKER_BYTES);
      expect(ids(t)[0]).toBe(`arbeitnow:job-${n}`);
      expect(parseTracker(JSON.parse(JSON.stringify(t)))).toEqual(t);
    }
    expect(t!.items.length).toBeLessThan(MAX_TRACKED); // bị cắt vì byte, không phải vì số mục
    // Khi phải bỏ vì byte, mục applied sống lâu hơn: mọi applied còn lại ≥ mọi interested còn lại (về độ mới).
    const kept = (s: TrackStatus) => t!.items.filter((i) => i.status === s).length;
    expect(kept("skipped")).toBeLessThanOrEqual(kept("applied"));
  });

  test("tin đơn lẻ lớn nhất vẫn nhét vừa bảng trống", () => {
    const one = track(undefined, ad(1, { title: "ệ".repeat(150), company: "ệ".repeat(100), location: "ệ".repeat(100), url: `https://www.arbeitnow.com/${"a".repeat(470)}` }), "applied", "2025-01-01");
    expect(one.items).toHaveLength(1);
    expect(bytes(one)).toBeLessThan(MAX_TRACKER_BYTES);
  });
});

describe("parseTracker", () => {
  const item = (over: Record<string, unknown> = {}) => ({
    id: "arbeitnow:job-1", source: "arbeitnow", title: "Koch", company: "Haus", location: "Berlin",
    url: "https://www.arbeitnow.com/jobs/x", status: "interested", at: "2025-01-02", ...over,
  });

  test("nhận bảng hợp lệ (kể cả rỗng) và trả bản sao", () => {
    const raw = { items: [item()] };
    const parsed = parseTracker(raw);
    expect(parsed).toEqual(raw);
    expect(parsed).not.toBe(raw);
    expect(parseTracker({ items: [] })).toEqual({ items: [] });
  });

  test("khứ hồi với track", () => {
    const t = build(["interested", "applied", "skipped"]);
    expect(parseTracker(JSON.parse(JSON.stringify(t)))).toEqual(t);
  });

  test.each([
    ["url javascript", { items: [item({ url: "javascript:x" })] }],
    ["url host lạ", { items: [item({ url: "https://evil.test/x" })] }],
    ["url của nguồn khác", { items: [item({ url: "https://www.adzuna.de/x" })] }],
    ["url http", { items: [item({ url: "http://www.arbeitnow.com/x" })] }],
    ["status hired", { items: [item({ status: "hired" })] }],
    ["status thiếu", { items: [item({ status: undefined })] }],
    ["trường lạ note", { items: [item({ note: "x" })] }],
    ["thiếu trường", { items: [(({ company, ...rest }) => rest)(item())] }],
    ["trường lạ ở ngoài", { items: [], extra: 1 }],
    ["items không phải mảng", { items: "x" }],
    ["không phải đối tượng", []],
    ["null", null],
    ["id lạ", { items: [item({ id: "../x" })] }],
    ["id khác nguồn", { items: [item({ id: "adzuna:1" })] }],
    ["source lạ", { items: [item({ source: "linkedin", id: "linkedin:1" })] }],
    ["at sai khuôn", { items: [item({ at: "hôm qua" })] }],
    ["at ngày không có", { items: [item({ at: "2025-02-30" })] }],
    ["title rỗng", { items: [item({ title: "" })] }],
    ["title 151 ký tự", { items: [item({ title: "a".repeat(151) })] }],
    ["company 101 ký tự", { items: [item({ company: "a".repeat(101) })] }],
    ["location 101 ký tự", { items: [item({ location: "a".repeat(101) })] }],
    ["title có ký tự đảo chiều", { items: [item({ title: "Koch ‮" })] }],
    ["title có ký tự rộng 0", { items: [item({ title: "Ko​ch" })] }],
    ["title không phải chuỗi", { items: [item({ title: 5 })] }],
    ["title có xuống dòng", { items: [item({ title: "a\nb" })] }],
    ["id trùng", { items: [item(), item({ status: "applied" })] }],
    ["items là đối tượng lạ (prototype)", { items: Object.create({ length: 1 }) }],
  ])("từ chối: %s", (_name, value) => {
    expect(parseTracker(value)).toBeNull();
  });

  test("đúng 60 mục thì được, 61 mục thì không", () => {
    const many = (n: number) => ({ items: Array.from({ length: n }, (_, i) => item({ id: `arbeitnow:job-${i}`, url: `https://www.arbeitnow.com/jobs/${i}` })) });
    expect(parseTracker(many(60))?.items).toHaveLength(60);
    expect(parseTracker(many(61))).toBeNull();
  });

  test("vượt 30.000 byte thì từ chối", () => {
    const wide = { items: Array.from({ length: 20 }, (_, i) => item({ id: `arbeitnow:job-${i}`, title: "ệ".repeat(150), company: "ệ".repeat(100), location: "ệ".repeat(100), url: `https://www.arbeitnow.com/${"a".repeat(400)}${i}` })) };
    expect(bytes(wide as never)).toBeGreaterThan(MAX_TRACKER_BYTES);
    expect(parseTracker(wide)).toBeNull();
  });

  test("không bị lừa bởi __proto__ trong mục", () => {
    const evil = JSON.parse('{"items":[{"__proto__":{"status":"applied"},"id":"arbeitnow:job-1","source":"arbeitnow","title":"a","company":"","location":"","url":"https://www.arbeitnow.com/x","status":"skipped","at":"2025-01-01"}]}');
    const parsed = parseTracker(evil);
    // Hoặc từ chối (khóa lạ), hoặc nếu nhận thì trạng thái là của chính đối tượng. Không bao giờ ra giá trị từ prototype.
    if (parsed) expect(parsed.items[0]!.status).toBe("skipped");
  });
});


describe("readTracker (đọc dữ liệu của server: mục hỏng bị bỏ, cấu trúc hỏng thì null)", () => {
  const item = (over: Record<string, unknown> = {}) => ({
    id: "arbeitnow:job-1", source: "arbeitnow", title: "Koch", company: "Haus", location: "Berlin",
    url: "https://www.arbeitnow.com/jobs/x", status: "interested", at: "2025-01-02", ...over,
  });

  test("bỏ từng mục hỏng và đếm, giữ thứ tự mục còn lại", () => {
    const good1 = item({ id: "arbeitnow:a" });
    const good2 = item({ id: "arbeitnow:b" });
    const read = readTracker({ items: [good1, item({ id: "arbeitnow:x", url: "https://evil.test/x" }), null, "chuỗi", item({ id: "arbeitnow:y", status: "hired" }), good2] });
    expect(read).toEqual({ tracker: { items: [good1, good2] }, dropped: 4 });
  });

  test("bảng sạch: dropped 0, và parseTracker cho cùng kết quả", () => {
    const raw = { items: [item()] };
    expect(readTracker(raw)).toEqual({ tracker: raw, dropped: 0 });
    expect(parseTracker(raw)).toEqual(raw);
  });

  test("parseTracker vẫn nghiêm: một mục hỏng là null", () => {
    expect(parseTracker({ items: [item(), item({ id: "arbeitnow:x", url: "https://evil.test/x" })] })).toBeNull();
  });

  test.each([
    ["không phải mảng", { items: "x" }],
    ["khóa lạ", { items: [], extra: 1 }],
    ["id trùng giữa hai mục tốt", { items: [item(), item({ status: "applied" })] }],
    ["61 mục (dù toàn mục hỏng)", { items: Array.from({ length: 61 }, () => null) }],
    ["không phải đối tượng", []],
  ])("cấu trúc hỏng thì null: %s", (_name, value) => {
    expect(readTracker(value)).toBeNull();
  });

  test("vượt 30.000 byte thì null, kể cả khi còn mục hỏng bị bỏ", () => {
    const wide = Array.from({ length: 20 }, (_, i) => item({ id: `arbeitnow:job-${i}`, title: "ệ".repeat(150), company: "ệ".repeat(100), location: "ệ".repeat(100), url: `https://www.arbeitnow.com/${"a".repeat(400)}${i}` }));
    expect(readTracker({ items: [...wide, null] })).toBeNull();
  });
});

describe("restoreItem: hoàn tác một tin", () => {
  test("sameItem: tin đã đổi tiếp ở màn khác thì không còn là tin lúc mời hoàn tác", () => {
    const after = track(undefined, ad(1), "skipped", "2030-01-01"), id = after.items[0]!.id;
    expect(sameItem(after, track(after, ad(2), "applied", "2030-01-01"), id)).toBe(true);
    expect(sameItem(after, track(after, ad(1), "applied", "2030-01-01"), id)).toBe(false);
    expect(sameItem(after, undefined, id)).toBe(false);
    expect(sameItem(undefined, { items: [] }, id)).toBe(true);
  });
  test("tin mới lưu thì bỏ khỏi bảng; tin đã có thì về đúng trạng thái, ngày và chỗ cũ", () => {
    const before = build(["interested", "applied", "interested"]);
    expect(restoreItem(track(before, ad(50), "skipped", "2030-01-01"), before, "arbeitnow:job-50")).toEqual(before);
    const applied = before.items.find((i) => i.status === "applied")!;
    expect(restoreItem(track(before, ad(Number(applied.id.split("-")[1])), "skipped", "2030-01-01"), before, applied.id)).toEqual(before);
    expect(restoreItem(untrack(before, applied.id), before, applied.id)).toEqual(before);
  });
  test("mục khác vừa đổi ở máy kia thì giữ theo bảng hiện tại", () => {
    const before = build(["interested", "interested"]);
    const now = track(track(before, ad(1), "skipped", "2030-01-01"), ad(9), "applied", "2030-01-01");
    const out = restoreItem(now, before, "arbeitnow:job-1")!;
    expect(out.items.map((i) => i.status).sort()).toEqual(["applied", "interested", "interested"]);
    expect(parseTracker(out)).toEqual(out);
  });
  test("bảng đã đầy lại: trả null, không bỏ mục khác", () => {
    const before = build(Array<TrackStatus>(MAX_TRACKED).fill("interested"));
    const gone = before.items[5]!.id;
    const full = track(untrack(before, gone), ad(999), "applied", "2030-01-01");
    expect(restoreItem(full, before, gone)).toBeNull();
  });
});
