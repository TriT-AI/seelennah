import { expect, test } from "vitest";
import { exerciseOf } from "../../../src/study/grammar";
import { deck } from "../../../src/study/decks/de";
import { fresh } from "./talkSetup";
import { judgeHeard, talkLesson } from "../../../src/study/talk";
import type { Skill } from "../../../src/study/skill";

const cards = deck.lessons.flatMap((lesson) => lesson.cards);
const met = (count: number) => fresh(cards.slice(0, count).map((card) => card.id));

test("bốn câu của từ đã gặp; chép câu nào thì nói theo ngay câu đó", () => {
  const states = met(60), drills = talkLesson(cards, states);
  expect(drills.map(({ kind }) => kind)).toEqual(["hear", "say", "hear", "say", "hear", "say", "hear", "say"]);
  for (let i = 0; i < 8; i += 2) expect(drills[i]!.id).toBe(drills[i + 1]!.id);
  expect(new Set(drills.map(({ id }) => id)).size).toBe(4);
  for (const { id } of drills) expect(states[id]).toBeDefined();
});

test("câu quá ngắn hoặc quá dài thì không chép; chưa gặp đủ thì chưa có bài", () => {
  for (let i = 0; i < 20; i++) for (const { id } of talkLesson(cards, met(cards.length))) {
    const words = cards.find((card) => card.id === id)!.example.split(" ").length;
    expect(words).toBeGreaterThanOrEqual(3);
    expect(words).toBeLessThanOrEqual(7);
  }
  expect(talkLesson(cards, {})).toEqual([]);
  expect(talkLesson(cards, met(3))).toEqual([]);
});

test("chấm bài chép: bỏ qua hoa thường, dấu câu, cách viết ae và ss; đúng từng từ, đúng thứ tự", () => {
  const text = "Die Schule schließt um fünf, oder?";
  expect(judgeHeard(text, "die schule schliesst um fuenf oder")).toEqual({ right: true, model: true, why: null, missing: [] });
  expect(judgeHeard(text, "die Schule schließt um oder")).toMatchObject({ right: false, missing: ["fünf"] });
  expect(judgeHeard(text, "Schule die schließt um fünf oder")).toMatchObject({ right: false, missing: [] });
  expect(judgeHeard(text, "  ")).toMatchObject({ right: false, missing: ["Die", "Schule", "schließt", "um", "fünf", "oder"] });
  expect(judgeHeard(text, "die Schule schließt um fünf Uhr oder").right).toBe(false); // chép, nên thừa một từ cũng là sai
});

test("bậc nói xen kẽ với gõ, để lịch ôn không chỉ dựa vào tự chấm", () => {
  const point = deck.grammar[0]!, at = (n: number): Skill => ({ stage: 4, hits: 0, lessons: 0, n, last: 0 });
  expect([6, 7, 8, 9].map((n) => exerciseOf(point, at(n)).stage)).toEqual([4, 3, 4, 3]);
});
