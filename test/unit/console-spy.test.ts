import { afterEach, expect, test, vi } from "vitest";
import { flatten, spyConsole } from "../support/console-spy";

// Test của test: bộ gom log phải THẤY token nằm trong đối tượng lỗi. Nếu nó mù (như `JSON.stringify(new Error(...))` ra `{}`) thì
// mọi test "console không nhận token" ở các tệp khác chỉ là đồ trang trí.

const SECRET = `tok-gia-${crypto.randomUUID()}`;
afterEach(() => vi.restoreAllMocks());

test("JSON.stringify mù trước Error (lý do phải có bộ gom riêng)", () => {
  expect(JSON.stringify([["tag", new Error(SECRET)]])).not.toContain(SECRET);
});

test("bắt token trong message của Error truyền thẳng cho console.warn", () => {
  const spy = spyConsole();
  console.warn("auto_ai", new Error(SECRET));
  expect(spy.text()).toContain(SECRET);
});

test("bắt token trong stack, trong cause, trong đối tượng lồng nhau và mảng, ở mọi mức console", () => {
  const spy = spyConsole();
  const inStack = new Error("x");
  inStack.stack = `Error: x\n    at https://${SECRET}.example/v1`;
  console.error(inStack);
  console.log({ a: [{ b: new Error("trong", { cause: new Error(`${SECRET}-cause`) }) }] });
  console.info("tag", { nested: { deep: [`${SECRET}-str`] } });
  console.debug(new Map([["k", SECRET]]));
  const text = spy.text();
  for (const needle of [`https://${SECRET}.example/v1`, `${SECRET}-cause`, `${SECRET}-str`]) expect(text).toContain(needle);
  expect(flatten(new Map([["k", SECRET]]))).toContain(SECRET);
});

test("không treo với đối tượng vòng, và không bắt nhầm khi không có gì để bắt", () => {
  const spy = spyConsole();
  const loop: Record<string, unknown> = { name: "vòng" };
  loop.self = loop;
  console.warn("auto_ai", loop);
  console.warn("auto_ai", new TypeError("an toàn"));
  expect(spy.text()).not.toContain(SECRET);
  expect(spy.text()).toContain("TypeError");
});
