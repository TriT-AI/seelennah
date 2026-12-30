import { expect, test } from "vitest";
import { pickDrills } from "../../../src/study/drills";
import { type Drill, type Word, begin, drilled } from "../../../src/study/lesson";
import type { Sentence } from "../../../src/study/order";
import { grade } from "../../../src/study/schedule";

const sentence = (id: string): Sentence => ({ id, tiles: ["a", "b", "c"], verb: 1, end: ".", orders: [["a", "b", "c"]] });
const word = (id: string): Word => ({ id, kind: "check", fresh: false, practice: false });
const met = grade(undefined, 3, new Date(2026, 11, 29));
const ids = (drills: Drill[]) => drills.map((drill) => drill.id);
const none = new Map(); // không có thẻ nào để nối, nên chỉ còn xếp câu
const order: Drill = { kind: "order", id: "de-backen", again: false };

test("đủ 5 từ thì hai câu, ít hơn thì một câu, không từ nào thì không có", () => {
  const all = ["a", "b", "c", "d", "e"];
  expect(pickDrills(all.map(word), all.map(sentence), none, {})).toHaveLength(2);
  expect(pickDrills(all.slice(0, 4).map(word), all.map(sentence), none, {})).toHaveLength(1);
  expect(pickDrills([], all.map(sentence), none, { a: met })).toEqual([]);
});

test("ưu tiên câu của từ trong bài, thiếu thì lấy của từ đã gặp, không lấy từ chưa gặp", () => {
  const words = ["a", "b", "c", "d", "e"].map(word);
  for (let i = 0; i < 50; i++) {
    expect(ids(pickDrills(words, ["x", "y", "a", "b"].map(sentence), none, { x: met, y: met })).sort()).toEqual(["a", "b"]);
    expect(ids(pickDrills(words, ["x", "y", "a"].map(sentence), none, { x: met }))).toEqual(["a", "x"]);
    expect(pickDrills(words, ["x", "y"].map(sentence), none, {})).toEqual([]);
  }
});

test("hai câu trong một bài không trùng nhau, kể cả khi từ trong bài cũng là từ đã gặp", () => {
  const words = ["a", "b", "c", "d", "e"].map(word);
  for (let i = 0; i < 50; i++) expect(new Set(ids(pickDrills(words, ["a", "b"].map(sentence), none, { a: met, b: met }))).size).toBe(2);
});

test("xong bài luyện: thanh nhích, số từ đứng yên", () => {
  expect(drilled(begin([order]), true)).toEqual({ queue: [], answered: 1, words: 0 });
});

test("sai thì gặp lại đúng một lần", () => {
  const once = drilled(begin([order]), false);
  expect(once.queue).toEqual([{ ...order, again: true }]);
  expect(drilled(once, false).queue).toEqual([]);
});
