import { expect, test } from "vitest";
import { type Drill, type Lesson, answer, begin, drilled, isDrill, levelAfter, pickWords, progress, seen, spread } from "../../../src/study/lesson";
import { type States, grade } from "../../../src/study/schedule";

const now = new Date(2026, 11, 11, 10, 0);
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
const ids = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ id: `w${from + i}` }));
/** Từ đã thuộc, giờ tới hạn ôn. */
const due = (list: { id: string }[]): States =>
  Object.fromEntries(list.map(({ id }) => [id, grade(grade(undefined, 3, daysAgo(30)), 3, daysAgo(29))]));

test("người mới: 10 từ mới, từ nào cũng được xem trước, chưa bị đố", () => {
  const words = pickWords(ids(1, 50), {}, now, 10);
  expect(words.map((w) => w.id)).toEqual(ids(1, 10).map((w) => w.id));
  expect(words.every((w) => w.kind === "meet" && w.fresh)).toBe(true);
});

test("ôn chưa nhiều thì vẫn có từ mới", () => {
  const words = pickWords(ids(1, 80), due(ids(1, 20)), now, 10);
  expect(words).toHaveLength(10);
  expect(words.filter((w) => w.fresh)).toHaveLength(3);
});

test("nợ ôn quá 20 thì ngừng từ mới, để nợ không dồn mãi", () => {
  const words = pickWords(ids(1, 80), due(ids(1, 21)), now, 10);
  expect(words).toHaveLength(10);
  expect(words.filter((w) => w.fresh)).toEqual([]);
});

test("học chủ đề sau vẫn ôn từ tới hạn của chủ đề trước, từ mới thì lấy ở chủ đề đang học", () => {
  const words = pickWords(ids(101, 130), due(ids(1, 5)), now, 10, Math.random, ids(1, 130));
  expect(words.filter((w) => !w.fresh).map((w) => w.id).sort()).toEqual(ids(1, 5).map((w) => w.id).sort());
  expect(words.filter((w) => w.fresh).map((w) => w.id)).toEqual(ids(101, 105).map((w) => w.id));
});

test("từ xếp cạnh nhau trong bộ thẻ không được đưa vào cùng một bài", () => {
  const order = spread(ids(1, 40));
  expect(order).toHaveLength(40);
  expect(new Set(order.map((w) => w.id)).size).toBe(40);
  const first = order.slice(0, 6).map((w) => Number(w.id.slice(1)));
  for (const a of first) for (const b of first) if (a !== b) expect(Math.abs(a - b)).toBeGreaterThan(1);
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

const lesson = (count: number): Lesson => begin(pickWords(ids(1, count), {}, now, count));

test("xem từ mới xong thì vài thẻ sau mới kiểm tra, chưa tính là xong từ nào", () => {
  const after = seen(lesson(10));
  const at = after.queue.findIndex((w) => w.id === "w1");
  expect(at).toBeGreaterThanOrEqual(3);
  expect(after.queue[at]!.kind).toBe("check");
  expect(after.words).toBe(0);
});

test("trả lời sai, hay đúng mà lịch còn muốn hỏi lại, thì gặp lại trong bài", () => {
  const start: Lesson = begin([{ id: "cu", kind: "check", fresh: false, practice: false }]);
  expect(answer(start, false, true).queue).toHaveLength(1);
  expect(answer(start, true, true).words).toBe(0);
  expect(answer(start, true, false)).toMatchObject({ queue: [], words: 1 });
});

test("từ gặp lại thì chen vào sau vài từ khác, không hỏi ngay lập tức", () => {
  const { queue } = answer(lesson(10), false, true);
  expect(queue.findIndex((w) => w.id === "w1")).toBeGreaterThanOrEqual(3);
});

test("thanh tiến độ: thẻ nào xong cũng nhích lên, kể cả sai, và cuối cùng thì đầy", () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 200; round++) {
    const drills = ["s1", "s2"].map((id): Drill => ({ kind: "order", id, again: false }));
    let state = begin([...lesson(1 + Math.floor(random() * 10)).queue, ...drills]);
    let last = progress(state);
    expect(last.value).toBe(0);
    for (let steps = 0; state.queue.length > 0 && steps < 400; steps++) {
      const head = state.queue[0]!;
      const remembered = random() < 0.7;
      state = isDrill(head) ? drilled(state, remembered, random) : head.kind === "meet" ? seen(state, random) : answer(state, remembered, !remembered, random);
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

test("từ phải hỏi lại thì vẫn đứng trước bài luyện, để đủ từ rồi mới tới luyện", () => {
  const drills = ["s1", "s2"].map((id): Drill => ({ kind: "order", id, again: false }));
  for (const random of [() => 0, () => 0.99]) {
    const start = begin([...lesson(2).queue, ...drills]);
    for (const { queue } of [answer(start, false, true, random), seen(start, random)]) {
      expect(queue.map(isDrill)).toEqual([false, false, true, true]);
    }
  }
});
