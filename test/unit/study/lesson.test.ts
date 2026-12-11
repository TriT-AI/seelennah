import { expect, test } from "vitest";
import { type Lesson, answer, begin, levelAfter, pickWords, progress } from "../../../src/study/lesson";
import { type States, grade } from "../../../src/study/schedule";

const now = new Date(2026, 11, 11, 10, 0);
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: `w${from + i}` }));
/** Từ đã thuộc, giờ tới hạn ôn. */
const due = (list: { id: string }[]): States =>
  Object.fromEntries(list.map(({ id }) => [id, grade(grade(undefined, 3, daysAgo(30)), 3, daysAgo(29))]));

test("người mới: 10 từ mới, từ nào cũng tự học trước", () => {
  const words = pickWords(ids(1, 50), {}, now, 10);
  expect(words.map((w) => w.id)).toEqual(ids(1, 10).map((w) => w.id));
  expect(words.every((w) => w.kind === "learn" && w.fresh)).toBe(true);
});

test("nhiều từ tới hạn cũng không chiếm hết chỗ của từ mới", () => {
  const words = pickWords(ids(1, 80), due(ids(1, 40)), now, 10);
  expect(words).toHaveLength(10);
  expect(words.filter((w) => w.fresh)).toHaveLength(3);
});

test("hết từ mới thì ôn, hết từ ôn thì luyện", () => {
  expect(pickWords(ids(1, 20), due(ids(1, 20)), now, 10).filter((w) => w.practice)).toEqual([]);
  const known = Object.fromEntries(ids(1, 20).map(({ id }) => [id, grade(grade(undefined, 3, now), 3, now)]));
  const words = pickWords(ids(1, 20), known, now, 10);
  expect(words).toHaveLength(10);
  expect(words.every((w) => w.practice)).toBe(true);
});

test("từ đang học dở trong hôm nay thì học tiếp trước, dù còn nhiều từ quá hạn", () => {
  const states = { ...due(ids(1, 40)), w50: grade(undefined, 1, now) };
  expect(pickWords(ids(1, 80), states, now, 4)[0]!.id).toBe("w50");
});

test("từ cũ thì lúc tự học, lúc kiểm tra", () => {
  const kinds = (random: () => number) => new Set(pickWords(ids(1, 20), due(ids(1, 20)), now, 10, random).map((w) => w.kind));
  expect(kinds(() => 0.2)).toEqual(new Set(["learn"]));
  expect(kinds(() => 0.8)).toEqual(new Set(["quiz"]));
});

const lesson = (count: number): Lesson => begin(pickWords(ids(1, count), {}, now, count));

test("nhớ rồi mà còn phải gặp lại thì lần sau là kiểm tra; quên thì học lại", () => {
  const knew = answer(lesson(1), true, true);
  expect(knew.queue[0]).toMatchObject({ id: "w1", kind: "quiz" });
  const forgot = answer(lesson(1), false, true);
  expect(forgot.queue[0]).toMatchObject({ id: "w1", kind: "learn" });
});

test("đã quên trong lượt này thì tự bảo nhớ là chưa đủ, phải qua kiểm tra", () => {
  let state: Lesson = begin([{ id: "cu", kind: "quiz", fresh: false, practice: false, retry: false }]);
  state = answer(state, false, true);
  state = answer(state, true, false); // lịch ôn thấy đủ rồi
  expect(state.words).toBe(0);
  expect(state.queue[0]!.kind).toBe("quiz");
  expect(answer(state, true, false)).toMatchObject({ queue: [], words: 1 });
});

test("từ gặp lại thì chen vào sau vài từ khác, không hỏi ngay lập tức", () => {
  const { queue } = answer(lesson(10), true, true);
  expect(queue.findIndex((w) => w.id === "w1")).toBeGreaterThanOrEqual(3);
});

test("thanh tiến độ: thẻ nào xong cũng nhích lên, kể cả sai, và cuối cùng thì đầy", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 200; round++) {
    let state = lesson(1 + Math.floor(random() * 10));
    let last = progress(state);
    expect(last.value).toBe(0);
    for (let steps = 0; state.queue.length > 0 && steps < 400; steps++) {
      const head = state.queue[0]!;
      const remembered = random() < 0.7;
      state = answer(state, remembered, !remembered || head.kind === "learn", random);
      const next = progress(state);
      expect(next.value / next.max).toBeGreaterThan(last.value / last.max);
      last = next;
    }
    expect(last.value).toBe(last.max);
  }
});

test("độ nhớ: tự chấm chỉ tới Quen mặt, kiểm tra đúng mới lên cao, quên thì về đầu", () => {
  expect(levelAfter(0, "knew")).toBe(1);
  expect(levelAfter(1, "knew")).toBe(1);
  expect(levelAfter(3, "knew")).toBe(3);
  expect(levelAfter(1, "right")).toBe(2);
  expect(levelAfter(3, "right")).toBe(3);
  expect(levelAfter(3, "wrong")).toBe(0);
  expect(levelAfter(2, "forgot")).toBe(0);
});
