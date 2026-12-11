import { expect, test } from "vitest";
import { type CardState, grade, isDue, isSoon } from "../../../src/study/schedule";

const now = new Date(2026, 11, 11, 10, 0);
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const known = grade(grade(undefined, 3, now), 3, now);

test("nhớ thì lâu mới gặp lại, quên thì gặp lại ngay trong lượt học", () => {
  expect(isSoon(grade(undefined, 1, now), now)).toBe(true);
  expect(isSoon(grade(undefined, 3, now), now)).toBe(true); // từ mới phải qua thêm một lần nữa
  expect(isSoon(known, now)).toBe(false);
  expect(grade(known, 3, later(60 * 24 * 3)).due).toBeGreaterThan(grade(known, 1, later(60 * 24 * 3)).due);
});

test("trạng thái cất đi lấy lại vẫn y nguyên", () => {
  const state = grade(known, 1, later(60 * 24 * 10));
  const copy = JSON.parse(JSON.stringify(state)) as CardState;
  expect(grade(copy, 3, later(60 * 24 * 11))).toEqual(grade(state, 3, later(60 * 24 * 11)));
});

test("tới hạn tính theo ngày: sáng có từ nào thì cả ngày có từ đó, không lát lát lại thêm một từ", () => {
  const state = { ...known, due: new Date(2026, 11, 13, 22, 15).getTime() };
  expect(isDue(state, new Date(2026, 11, 12, 23, 59))).toBe(false);
  expect(isDue(state, new Date(2026, 11, 13, 0, 1))).toBe(true);
});

test("trạng thái chấm Khó, Dễ của bản cũ vẫn dùng được", () => {
  const old = grade(undefined, 4 as never, now);
  expect(grade(old, 3, later(60 * 24 * 8)).due).toBeGreaterThan(later(60 * 24 * 8).getTime());
});
