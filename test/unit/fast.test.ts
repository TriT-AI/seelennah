import { expect, test } from "vitest";
import { expectFast } from "./fast";

const burn = (ms: number) => { for (const end = performance.now() + ms; performance.now() < end;); };

test("chậm một lần vì máy bận thì bỏ qua", () => {
  let runs = 0;
  expectFast(() => burn(runs++ === 0 ? 200 : 0), 50);
  expect(runs).toBe(2);
});

test("lần nào cũng chậm thì vẫn đỏ", () => expect(() => expectFast(() => burn(150), 50)).toThrow());
