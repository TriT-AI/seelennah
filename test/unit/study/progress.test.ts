import { expect, test } from "vitest";
import { DAY_GOAL, doneToday, emptyStudy, levelOf, recorded, usable, wordsLeft } from "../../../src/client/study";
import { grade } from "../../../src/study/schedule";

const now = new Date(2026, 11, 11, 23, 0);
const tomorrow = new Date(2026, 11, 12, 0, 5);
type S = ReturnType<typeof emptyStudy>;
const learn = (study: S, id: string, { at = now, finished = true, practice = false } = {}) =>
  recorded(study, { id, finished, ...(!practice && { state: grade(study.cards[id], 3, at), level: 1 as const }) }, at);
const words = (study: S, count: number, at = now) =>
  Array.from({ length: count }, (_, i) => `w${i}`).reduce((s, id) => learn(s, id, { at }), study);

test("đủ 10 từ khác nhau mới tính một ngày, và chỉ tính một lần", () => {
  const almost = words(emptyStudy("u"), DAY_GOAL - 1);
  expect(doneToday(almost, now)).toBe(false);
  expect(wordsLeft(almost, now)).toBe(1);
  expect(doneToday(learn(almost, "w0"), now)).toBe(false); // từ này tính rồi
  const done = learn(almost, "khac");
  expect(doneToday(done, now)).toBe(true);
  expect(learn(done, "nua").days).toEqual(["2026-12-11"]);
});

test("từ chưa xong thì chưa tính", () =>
  expect(wordsLeft(learn(emptyStudy("u"), "a", { finished: false }), now)).toBe(DAY_GOAL));

test("qua nửa đêm thì đếm lại từ đầu, tính cho ngày mới", () => {
  const study = words(emptyStudy("u"), 9);
  expect(wordsLeft(study, tomorrow)).toBe(DAY_GOAL);
  expect(learn(study, "x", { at: tomorrow }).today).toEqual({ day: "2026-12-12", words: ["x"] });
});

test("luyện thêm tính vào ngày học nhưng không đổi lịch ôn", () => {
  const before = learn(emptyStudy("u"), "a");
  const after = learn(before, "b", { practice: true });
  expect(after.cards).toEqual(before.cards);
  expect(after.levels).toEqual(before.levels);
  expect(wordsLeft(after, now)).toBe(DAY_GOAL - 2);
});

test("tiến độ lưu từ bản cũ vẫn mở được; hôm nay đã đủ thì không bắt học lại", () => {
  const state = grade(grade(undefined, 3, now), 3, now);
  const old = { userId: "u", cards: { a: state, b: grade(undefined, 1, now) }, days: ["2026-12-11"], today: { day: "2026-12-11", count: 14, fresh: 10 } };
  const study = usable(old as never, "u");
  expect(doneToday(study, now)).toBe(true);
  expect(learn(study, "c").days).toEqual(["2026-12-11"]);
  expect([levelOf(study, "a"), levelOf(study, "b"), levelOf(study, "chua-gap")]).toEqual([1, 0, 0]);
});

test("tấn công: tài khoản khác trên cùng máy không thấy tiến độ cũ", () => {
  const mine = learn(emptyStudy("u"), "a");
  expect(usable(mine, "u")).toEqual(mine);
  expect(usable(mine, "khac")).toEqual(emptyStudy("khac"));
  expect(usable(null, "u")).toEqual(emptyStudy("u"));
});
