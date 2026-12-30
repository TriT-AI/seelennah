import { describe, expect, test } from "vitest";
import type { JobAd } from "../../../src/jobs/ads";
import { MAX_DRAFTS, newDraftId } from "../../../src/jobs/draft";
import { addOrigin, MAX_ORIGINS_BYTES, originOf, parseOrigins, withoutOrigin } from "../../../src/jobs/origin";
import { jsonBytes } from "../../../src/jobs/frame";
import { ID } from "./sample";

// Mối đe dọa: kẻ sửa được dữ liệu đã lưu (máy khác bị chiếm, bản app lỗi) muốn nút "Mở tin gốc để nộp" dẫn tới trang giả, đúng lúc
// người dùng sắp tải CV lên. Link phải qua cùng luật host như tin vừa tìm. Và một mục hỏng không được khóa cả Tìm việc.

const ad = (n = 1, patch: Partial<JobAd> = {}): JobAd => ({
  id: `arbeitnow:job-${n}`, source: "arbeitnow", title: "Entwickler", company: "Beispiel GmbH", location: "Berlin", remote: true,
  url: `https://www.arbeitnow.com/jobs/x/${n}`, posted: "2026-12-01", tags: ["IT"], text: "Mô tả BIMATMOTA", ...patch,
});
const stored = (patch: Record<string, unknown> = {}) => ({ draft: ID, id: "arbeitnow:job-1", source: "arbeitnow", title: "Entwickler", company: "Beispiel GmbH", location: "Berlin", url: "https://www.arbeitnow.com/jobs/x/1", ...patch });

test("ghi rồi đọc lại: đúng bản soạn, đúng link, không chép mô tả", () => {
  const saved = JSON.parse(JSON.stringify(addOrigin([], ID, ad(), [])));
  expect(JSON.stringify(saved)).not.toContain("BIMATMOTA");
  const found = originOf(parseOrigins(saved), ID);
  expect(found).toMatchObject({ id: "arbeitnow:job-1", title: "Entwickler", company: "Beispiel GmbH", url: "https://www.arbeitnow.com/jobs/x/1" });
  expect(originOf(parseOrigins(saved), "B".repeat(22))).toBeNull();
});

describe("mục hỏng bị bỏ riêng, mục tốt vẫn còn", () => {
  test.each<[string, Record<string, unknown>]>([
    ["javascript:", { url: "javascript:alert(1)" }],
    ["http", { url: "http://www.arbeitnow.com/x" }],
    ["trang giả", { url: "https://arbeitnow.com.evil.example/x" }],
    ["user@host", { url: "https://www.arbeitnow.com@evil.example/x" }],
    ["host của nguồn khác", { url: "https://www.adzuna.de/x" }],
    ["id bản soạn lạ", { draft: "__proto__" }],
    ["trường lạ", { token: "x" }],
    ["tên có ký tự đảo chiều", { title: "Entwickler\u202E" }],
  ])("%s", (_name, patch) => {
    const good = stored({ draft: "B".repeat(22) });
    expect(parseOrigins([stored(patch), good])).toHaveLength(1);
    expect(originOf(parseOrigins([stored(patch), good]), ID)).toBeNull();
  });
  test.each([undefined, null, "x", {}, 3])("không phải danh sách (%s) thì coi như trống", (value) => expect(parseOrigins(value)).toEqual([]));
  test("trùng bản soạn: chỉ mục đầu", () => {
    expect(parseOrigins([stored(), stored({ url: "https://www.arbeitnow.com/jobs/x/2" })]).map((o) => o.url)).toEqual(["https://www.arbeitnow.com/jobs/x/1"]);
  });
  test("danh sách khổng lồ bị cắt", () => {
    expect(parseOrigins(Array.from({ length: 5000 }, () => stored({ draft: newDraftId() }))).length).toBeLessThanOrEqual(MAX_DRAFTS);
  });
});

test("thêm: thay mục cũ của cùng bản soạn, dọn mục của bản soạn không còn", () => {
  const [a, b, c] = ["A", "B", "C"].map((x) => x.repeat(22)) as [string, string, string];
  let all = addOrigin([], a, ad(1), []);
  all = addOrigin(all, b, ad(2), [a]);
  all = addOrigin(all, c, ad(3), [b]); // a đã bị xóa
  expect(all.map((o) => o.draft)).toEqual([c, b]);
  expect(addOrigin(all, b, ad(4), [b, c]).filter((o) => o.draft === b).map((o) => o.id)).toEqual(["arbeitnow:job-4"]);
  expect(withoutOrigin(all, c).map((o) => o.draft)).toEqual([b]);
});

test("link không an toàn thì không ghi gì", () => expect(addOrigin([], ID, ad(1, { url: "https://evil.example/x" }), [])).toEqual([]));

test("20 bản soạn với tin dài nhất vẫn vừa một ô, bản mới nhất luôn còn", () => {
  const ids = Array.from({ length: MAX_DRAFTS }, newDraftId);
  const long = "語".repeat(100);
  let all: ReturnType<typeof addOrigin> = [];
  for (const [i, id] of ids.entries()) all = addOrigin(all, id, ad(i, { title: "語".repeat(150), company: long, location: long, url: `https://www.arbeitnow.com/${"a".repeat(470)}` }), ids);
  expect(jsonBytes(all)).toBeLessThanOrEqual(MAX_ORIGINS_BYTES);
  expect(all[0]!.draft).toBe(ids.at(-1));
  expect(parseOrigins(JSON.parse(JSON.stringify(all)))).toEqual(all);
});
