import { expect, test } from "vitest";
import { pickDrills } from "../../../src/study/drills";
import { exerciseOf, grammarLesson, nextPoint, skillsOf } from "../../../src/study/grammar";
import { type Drill, begin, drilled, isDrill } from "../../../src/study/lesson";
import type { Sentence } from "../../../src/study/order";
import { type Skill, practised } from "../../../src/study/skill";
import { deck } from "../../../src/study/decks/de";

const at = (day: number) => new Date(2026, 11, day, 20);
const met = (day: number, n = 1): Skill => Array.from({ length: n }).reduce<Skill | undefined>((skill) => practised(skill, true, at(day), at(day).getTime()), undefined)!;
const short = (drills: Drill[]) => drills.map(({ kind, id }) => (kind === "grammar" ? id : `${kind}:${id}`));

test("điểm mới: quy tắc, rồi sáu câu liền; chưa có điểm cũ thì dừng ở đó", () => {
  expect(short(grammarLesson("a", {}, at(5)))).toEqual(["rule:a", ..."aaaaaa"]);
});

test("có điểm cũ cần ôn thì trộn vào sau, xen với điểm này", () => {
  expect(short(grammarLesson("a", { b: met(1), c: met(2), d: met(3) }, at(5)))).toEqual(["rule:a", ..."aaaaaa", "b", "a", "c"]);
  expect(short(grammarLesson("a", { b: met(1) }, at(5)))).toEqual(["rule:a", ..."aaaaaa", "b", "a"]);
});

test("học lại một điểm đã gặp thì bốn câu", () => {
  expect(short(grammarLesson("a", { a: met(1), b: met(2) }, at(5)))).toEqual(["rule:a", ..."aaaa", "b", "a"]);
});

test("bài mỗi ngày: điểm cần ôn thay chỗ câu xếp, tổng vẫn như cũ", () => {
  const sentence = (id: string): Sentence => ({ id, tiles: ["a", "b", "c"], verb: 1, end: ".", orders: [["a", "b", "c"]] });
  const words = ["a", "b", "c", "d", "e"].map((id) => ({ id, kind: "check" as const, fresh: false, practice: false }));
  const kinds = (count: number, grammar: string[]) => pickDrills(words.slice(0, count), words.map(({ id }) => sentence(id)), new Map(), {}, Math.random, grammar).map(({ kind }) => kind);
  expect(kinds(5, [])).toEqual(["order", "order"]);
  expect(kinds(5, ["x"])).toEqual(["grammar", "order"]);
  expect(kinds(5, ["x", "y"])).toEqual(["grammar", "grammar"]);
  expect(kinds(3, ["x", "y"])).toEqual(["grammar"]);
  expect(kinds(0, ["x"])).toEqual([]);
});

test("thẻ quy tắc và câu ngữ pháp là bài luyện: không tính là từ; câu sai thì gặp lại một lần", () => {
  const lesson = begin(grammarLesson("a", {}, at(5)));
  expect(lesson.queue.every(isDrill)).toBe(true);
  const read = drilled(lesson, true);
  expect(read.queue).toHaveLength(6);
  const wrong = drilled(read, false);
  expect(wrong.queue).toHaveLength(6);
  expect(wrong.queue.filter((item) => isDrill(item) && item.again)).toHaveLength(1);
  expect(wrong.words).toBe(0);
});

test("mỗi lần trả lời là một câu khác, hoàn tác thì ra lại đúng câu cũ; bậc nào ra dạng bài đó", () => {
  const point = deck.grammar[0]!;
  expect(exerciseOf(point, undefined)).toEqual({ stage: 1, question: point.questions[0] });
  let skill: Skill | undefined;
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    const now = exerciseOf(point, skill);
    expect(exerciseOf(point, skill)).toEqual(now);
    seen.push(now.stage === 1 ? now.question.text : `${now.stage} ${now.item.text}`);
    skill = practised(skill, true, at(5), at(5).getTime());
  }
  expect(new Set(seen).size).toBe(8);
  expect(seen.map((text) => text[0] === "2" || text[0] === "3" ? text[0] : "1").join("")).toBe("11223333");
});

test("điểm lạ từ bản mới hơn ở máy kia thì không đem ra hỏi, vì ở đây chưa có câu nào", () => {
  expect(Object.keys(skillsOf(deck.grammar, { "a2-moi": met(1), "de-verben": met(2) }))).toEqual(["de-verben"]);
});

test("điểm kế tiếp là điểm đầu tiên chưa gặp, kể cả khi đã học nhảy cóc", () => {
  expect(nextPoint(deck.grammar, {})!.id).toBe("de-verben");
  expect(nextPoint(deck.grammar, { "de-verben": met(1), "de-genus": met(1) })!.id).toBe("de-w-fragen");
  expect(nextPoint(deck.grammar, Object.fromEntries(deck.grammar.map(({ id }) => [id, met(1)])))).toBeNull();
});
