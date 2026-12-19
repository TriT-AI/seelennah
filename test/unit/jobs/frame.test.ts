import { expect, test } from "vitest";
import { boundedText, clip, defang, firstValid, isPlainObject, jsonBytes } from "../../../src/jobs/frame";
import { AI_MAX_CONTENT, AI_MAX_MESSAGES, AI_MAX_TOTAL } from "../../../src/jobs/limits";

// Mối đe dọa: chữ không đáng tin (CV, tin tuyển dụng) phá khung dữ liệu bằng thẻ đóng.
// Các hàm này được chuyển nguyên từ prompts.ts: test này khóa hành vi để việc tách file không đổi gì.

test("defang đổi MỌI dấu < thành ‹", () => {
  expect(defang("<a></a><job>< /job>")).toBe("‹a>‹/a>‹job>‹ /job>");
  expect(defang("không có gì")).toBe("không có gì");
});

test("clip không cắt đôi một cặp thay thế", () => {
  expect(clip("a😀", 2)).toBe("a");
  expect(clip("a😀", 3)).toBe("a😀");
  expect(clip("abc", 10)).toBe("abc");
});

test("boundedText đếm theo code point và cắt khoảng trắng hai đầu", () => {
  expect(boundedText("😀😀😀", 3)).toBe("😀😀😀");
  expect(boundedText("😀😀😀😀", 3)).toBeNull();
  expect(boundedText("  ", 5)).toBeNull();
  expect(boundedText("  ab  ", 5)).toBe("ab");
  expect(boundedText(5, 5)).toBeNull();
});

test("jsonBytes đếm byte UTF-8", () => {
  expect(jsonBytes({ a: "ä" })).toBe(10);
});

test("isPlainObject từ chối mảng, null và lớp lạ", () => {
  expect(isPlainObject({})).toBe(true);
  expect(isPlainObject(Object.create(null))).toBe(true);
  expect(isPlainObject([])).toBe(false);
  expect(isPlainObject(null)).toBe(false);
  expect(isPlainObject(new Date())).toBe(false);
});

test("firstValid nhận khối đầu tiên qua được kiểm tra, chịu được hàng rào và dấu { lẻ", () => {
  const check = (v: unknown) => (isPlainObject(v) && v.ok === true ? { ok: true } : null);
  expect(firstValid('{ nhiễu ```json\n{"ok": true}\n```', check)).toEqual({ ok: true });
  expect(firstValid('{"ok": false}', check)).toBeNull();
});

test("ba trần của POST /api/ai", () => {
  expect([AI_MAX_MESSAGES, AI_MAX_CONTENT, AI_MAX_TOTAL]).toEqual([20, 40_000, 60_000]);
});

test("calm đổi ký tự điều khiển và khoảng trắng thừa trong mọi chuỗi, kể cả lồng nhau, và cắt hai đầu", async () => {
  const { calm } = await import("../../../src/jobs/frame");
  expect(calm({ a: "  x\ny\t z\u0000 ", b: ["q\r\nr", { c: "ok" }], n: 5, t: true, z: null })).toEqual({ a: "x y z", b: ["q r", { c: "ok" }], n: 5, t: true, z: null });
});
