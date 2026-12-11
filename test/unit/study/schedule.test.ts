import { expect, test } from "vitest";
import { type CardState, grade, isDue, plan, preview } from "../../../src/study/schedule";

const now = new Date("2026-12-11T10:00:00Z");
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const cards = ["a", "b", "c", "d"].map((id) => ({ id }));

test("càng dễ thì càng lâu mới gặp lại", () => {
  const { 1: again, 2: hard, 3: good, 4: easy } = preview(undefined, now);
  expect(again < hard && hard < good && good < easy).toBe(true);
  expect(grade(undefined, 4, now).due).toBe(easy);
});

test("quên thì gặp lại ngay trong lượt học", () => {
  const state = grade(undefined, 1, now);
  expect(isDue(state, now)).toBe(false);
  expect(isDue(state, later(5))).toBe(true);
});

test("trạng thái cất đi lấy lại vẫn y nguyên", () => {
  const state = grade(grade(undefined, 4, now), 1, later(60 * 24 * 10));
  const copy = JSON.parse(JSON.stringify(state)) as CardState;
  expect(grade(copy, 3, later(60 * 24 * 11))).toEqual(grade(state, 3, later(60 * 24 * 11)));
});

test("từ tới hạn lâu nhất lên trước, từ mới theo thứ tự bài và có giới hạn", () => {
  const states = { b: grade(undefined, 1, later(-10)), c: grade(undefined, 1, later(-60)) };
  expect(plan(cards, states, now, 1)).toEqual({ due: ["c", "b"], fresh: ["a"] });
  expect(plan(cards, states, now, 0).fresh).toEqual([]);
  expect(plan(cards, states, now, -3).fresh).toEqual([]);
});

test("từ chưa tới hạn thì không bắt ôn", () =>
  expect(plan(cards, { a: grade(undefined, 4, now) }, now, 0).due).toEqual([]));

test("từ sẽ tới hạn trong hôm nay chưa tính, để không hiện con số sắp tới", () =>
  expect(plan(cards, { a: grade(undefined, 3, now) }, later(1), 0).due).toEqual([]));
