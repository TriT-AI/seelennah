import { expect, test } from "vitest";
import { toneOf } from "../../src/client/Orbs";
import { orbGap } from "../../src/client/distance";

test("càng xa thì hai vòng tròn càng cách nhau, không bao giờ ra ngoài màn hình", () => {
  const gaps = [10, 60, 2_000, 20_000, 300_000, 2_000_000, 20_000_000].map(orbGap);
  expect(gaps[0]).toBe(0);
  expect(gaps.at(-1)).toBe(1);
  expect([...gaps].sort((a, b) => a - b)).toEqual(gaps);
});

test("hai máy ra cùng màu cho mỗi người", () => {
  expect(toneOf("a", "b")).not.toBe(toneOf("b", "a"));
});
