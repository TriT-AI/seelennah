import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanPhrase, missText, saveMiss, savedMiss } from "../../src/client/miss";

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

test("câu tự viết đi kèm khoảng cách như câu có sẵn", () =>
  expect(missText("rieng", "2,2 km", "Nhớ em xỉu")).toBe("Nhớ em xỉu 💗 Đang cách nhau 2,2 km"));

test("câu tự viết gọn trong một dòng, không cắt đôi emoji", () => {
  expect(cleanPhrase("  nhớ \n\n em  ")).toBe("nhớ em");
  expect(cleanPhrase("🥰".repeat(100))).toBe("🥰".repeat(60));
});

test("đã chọn câu tự viết mà máy không còn câu đó: hỏi lại, không gửi câu trống", () => {
  saveMiss("rieng");
  expect(savedMiss("")).toBeNull();
  expect(savedMiss("Nhớ em xỉu")).toBe("rieng");
  saveMiss("em");
  expect(savedMiss("")).toBe("em");
});
