import { expect, test } from "vitest";
import { expectFast } from "./fast";

/** Đốt đúng `ms` giờ CPU, cùng thước với `expectFast`: đốt theo đồng hồ treo tường thì máy bận sẽ đốt thiếu. */
const spent = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
const burn = (ms: number) => { for (const end = spent() + ms; spent() < end;); };

test("chậm một lần vì máy bận thì bỏ qua", () => {
  let runs = 0;
  expectFast(() => burn(runs++ === 0 ? 200 : 0), 50);
  expect(runs).toBe(2);
});

test("lần nào cũng chậm thì vẫn đỏ", () => expect(() => expectFast(() => burn(150), 50)).toThrow());
