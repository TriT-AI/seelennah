import { expect, test } from "vitest";
import { cheer } from "../../src/client/cheer";

test("đúng thì gật, câu ngay trước mốc 3 thì nháy mắt, đủ 3 câu liền thì nhảy và meow, sai thì nghiêng đầu", () => {
  expect(cheer(true, 1, true)).toEqual({ mood: "nod", meow: false });
  for (const streak of [2, 5]) expect(cheer(true, streak, true)).toEqual({ mood: "wink", meow: false });
  expect(cheer(true, 3, true)).toEqual({ mood: "cheer", meow: true });
  expect(cheer(true, 4, true)).toEqual({ mood: "nod", meow: false });
  expect(cheer(true, 6, true)).toEqual({ mood: "cheer", meow: true });
  expect(cheer(false, 0, true)).toEqual({ mood: "tilt", meow: false });
});

test("theme Mặc định: không gì đổi", () => {
  for (const n of [0, 1, 3]) expect(cheer(n > 0, n, false)).toEqual({ mood: null, meow: false });
});
