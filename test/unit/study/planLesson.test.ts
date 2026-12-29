import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { type Item, type Word, isDrill } from "../../../src/study/lesson";
import { type Minutes, edited } from "../../../src/study/plan";
import { leftOf, planLesson } from "../../../src/study/planLesson";
import { grade } from "../../../src/study/schedule";
import { type Skill, practised } from "../../../src/study/skill";

const now = new Date(2027, 0, 6, 20, 0);
const plan = (minutes: Minutes) => edited(null, { on: true, minutes }, now);
const words = (count: number): Word[] => deck.lessons[0]!.cards.slice(0, count).map(({ id }) => ({ id, kind: "meet", fresh: true, practice: false }));
const kinds = (items: Item[]) => [...new Set(items.map(({ kind }) => kind))];
const state = grade(undefined, 3, now);
const met = (count: number) => Object.fromEntries(deck.lessons.flatMap((lesson) => lesson.cards).slice(0, count).map(({ id }) => [id, state]));
const skill: Skill = practised(undefined, true, new Date(2027, 0, 1), 0);
const make = (minutes: Minutes, { cards = met(60), grammar = {}, days = 0, count = 30 }: { cards?: ReturnType<typeof met>; grammar?: Record<string, Skill>; days?: number; count?: number } = {}) =>
  planLesson(deck, { cards, grammar, days: Array.from({ length: days }, (_, i) => `2026-01-${10 + i}`) }, plan(minutes), words(count), now);

test("từ luôn đứng trước, để thoát sớm vẫn giữ được lửa", () => {
  for (const minutes of [10, 15, 20] as const) {
    const items = make(minutes), first = items.findIndex(isDrill);
    expect(first).toBe(30);
    expect(items.slice(first).every(isDrill)).toBe(true);
  }
});

test("15 và 20 phút có cả ngữ pháp mới lẫn nghe nói; 10 phút thì luân phiên theo buổi", () => {
  for (const minutes of [15, 20] as const) expect(kinds(make(minutes))).toEqual(expect.arrayContaining(["rule", "grammar", "hear", "say"]));
  expect(kinds(make(10, { days: 0 }))).toContain("rule");
  expect(kinds(make(10, { days: 0 }))).not.toContain("hear");
  expect(kinds(make(10, { days: 1 }))).toContain("hear");
  expect(kinds(make(10, { days: 1 }))).not.toContain("rule");
});

test("ngữ pháp không chạy trước chủ đề đang học: hết điểm của chủ đề đầu thì ôn điểm cũ", () => {
  const first = deck.grammar.filter(({ lesson }) => lesson === deck.lessons[0]!.id);
  const grammar = Object.fromEntries(first.map(({ id }) => [id, skill]));
  const items = make(15, { grammar });
  expect(kinds(items)).not.toContain("rule");
  expect(items.filter(({ kind }) => kind === "grammar").map(({ id }) => id).sort()).toEqual(first.map(({ id }) => id).sort());
  const second = make(15, { grammar, cards: met(deck.lessons[0]!.cards.length) });
  expect(second.find(({ kind }) => kind === "rule")!.id).toBe(deck.grammar[first.length]!.id);
});

test("buổi đầu tiên chưa gặp từ nào: nghe nói bằng chính các từ vừa học; không có gì để nghe thì xếp câu", () => {
  expect(kinds(make(15, { cards: {}, count: 30 }))).toContain("hear");
  const three = deck.sentences.slice(0, 3).map(({ id }): Word => ({ id, kind: "meet", fresh: true, practice: false }));
  const few = planLesson(deck, { cards: {}, grammar: {}, days: ["2027-01-05"] }, plan(10), three, now);
  expect(few.filter(isDrill).length).toBeGreaterThan(0);
  expect(kinds(few)).not.toContain("hear");
});

test("còn lại: từ chưa gặp và điểm chưa gặp. Thẻ app này không biết thì không trừ vào", () => {
  const total = deck.lessons.flatMap((lesson) => lesson.cards).length;
  expect(leftOf(deck, { cards: {}, grammar: {} })).toEqual({ words: total, points: 19 });
  expect(leftOf(deck, { cards: { ...met(10), "de-la": state }, grammar: { "de-verben": skill, "de-la": skill } })).toEqual({ words: total - 10, points: 18 });
});
