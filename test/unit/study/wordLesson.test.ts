import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { type Item, type Word, isDrill } from "../../../src/study/lesson";
import { grade } from "../../../src/study/schedule";
import { type Skill, practised } from "../../../src/study/skill";
import { wordLesson } from "../../../src/study/wordLesson";

const now = new Date(2027, 0, 6, 20, 0);
const first = deck.lessons[0]!, second = deck.lessons[1]!;
const words = (count: number): Word[] => first.cards.slice(0, count).map(({ id }) => ({ id, kind: "check", fresh: false, practice: false }));
const met = (count: number) => Object.fromEntries(deck.lessons.flatMap(({ cards }) => cards).slice(0, count).map(({ id }) => [id, grade(undefined, 3, now)]));
const skill: Skill = practised(undefined, true, new Date(2027, 0, 1), 0);
const skills = (...lessons: string[]) => Object.fromEntries(deck.grammar.filter(({ lesson }) => lessons.includes(lesson)).map(({ id }) => [id, skill]));
const make = (count: number, grammar: Record<string, Skill> = {}, topic?: string, cards = met(20)) => wordLesson(deck, { cards, grammar }, words(count), now, topic);
const middle = (items: Item[]) => items.slice(0, items.findLastIndex((item) => !isDrill(item))).filter(isDrill);
const tail = (items: Item[]) => items.slice(items.findLastIndex((item) => !isDrill(item)) + 1);

test("bài từ thường có một điểm ngữ pháp mới ở giữa: quy tắc rồi hai câu", () => {
  const items = make(10), point = deck.grammar[0]!.id;
  expect(items.slice(5, 8)).toEqual([{ kind: "rule", id: point, again: false }, { kind: "grammar", id: point, again: false }, { kind: "grammar", id: point, again: false }]);
  expect(middle(items)).toHaveLength(3);
  expect(items.filter((item) => !isDrill(item))).toEqual(words(10));
});

test("nợ ôn bao nhiêu cũng không chặn ngữ pháp", () => {
  const owed = Object.fromEntries(first.cards.slice(0, 60).map(({ id }) => [id, grade(undefined, 3, new Date(2026, 0, 1))]));
  expect(middle(make(10, {}, undefined, owed))[0]!.kind).toBe("rule");
});

test("hết điểm của các chủ đề đã tới thì giữa bài là câu ôn, và cuối bài không hỏi trùng", () => {
  const items = make(10, skills(first.id));
  expect(middle(items).map(({ kind }) => kind)).toEqual(["grammar", "grammar"]);
  expect(tail(items).filter(({ kind }) => kind === "grammar")).toEqual([]);
});

test("chọn học chủ đề sau thì được học điểm của chủ đề đó; chọn lại chủ đề trước thì không mất điểm đang tới", () => {
  expect(middle(make(10, skills(first.id), second.id))[0]).toMatchObject({ kind: "rule", id: deck.grammar.find(({ lesson }) => lesson === second.id)!.id });
  const past = met(first.cards.length);
  expect(middle(make(10, skills(first.id), first.id, past))[0]!.kind).toBe("rule");
});

test("bài ngắn thì không chen: còn vài từ là giữ được lửa", () => {
  for (const count of [1, 4]) expect(middle(make(count))).toEqual([]);
  expect(make(0)).toEqual([]);
});
