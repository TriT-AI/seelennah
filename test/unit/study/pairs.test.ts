import { expect, test } from "vitest";
import { spoken } from "../../../src/study/audio";
import { deck } from "../../../src/study/decks/de";
import { pickDrills } from "../../../src/study/drills";
import { type Word, spread } from "../../../src/study/lesson";
import { PAIRS, pickPairs } from "../../../src/study/pairs";
import { sameMeaning } from "../../../src/study/quiz";
import { shuffled } from "../../../src/study/random";
import type { Card } from "../../../src/study/types";

const all = deck.lessons.flatMap((lesson) => lesson.cards);
const byId = new Map(all.map((card) => [card.id, card]));
const word = ({ id }: Card): Word => ({ id, kind: "check", fresh: false, practice: false });
const clash = (cards: Card[]) => cards.some((a, i) => cards.slice(i + 1).some((b) => sameMeaning(a.meaning, b.meaning) || spoken(a) === spoken(b)));

test("bốn hoặc năm cặp, không hai nghĩa nào lẫn nhau, ô nào cũng vừa màn hẹp", () => {
  for (const { id, cards } of deck.lessons) {
    let full = 0;
    for (let i = 0; i < 200; i++) {
      const pairs = pickPairs(shuffled(cards).slice(0, 10));
      if (pairs.length === PAIRS) full++;
      expect([0, 4, 5], id).toContain(pairs.length);
      expect(clash(pairs), id).toBe(false);
      expect(pairs.filter((card) => spoken(card).length > 16 || card.meaning.length > 28).map((card) => card.id)).toEqual([]);
    }
    expect(full, `${id}: gần như bài nào cũng đủ năm cặp`).toBeGreaterThan(180);
  }
});

test("mười từ mới nào đi liền nhau cũng ra được bài nối cặp", () => {
  for (const { id, cards } of deck.lessons) {
    const order = spread(cards);
    for (let from = 0; from + 10 <= order.length; from += 10) expect(pickPairs(order.slice(from, from + 10)).length, `${id} từ ${from}`).toBeGreaterThanOrEqual(4);
  }
});

test("dưới bốn cặp phân biệt được thì không ra bài", () => {
  expect(pickPairs(all.slice(0, 3))).toEqual([]);
  expect(pickPairs(Array.from({ length: 10 }, (_, i) => ({ ...all[0]!, id: `x${i}` })))).toEqual([]);
});

test("nối cặp luôn đứng cuối bài, và chỉ gồm từ của bài", () => {
  for (const { cards } of deck.lessons) {
    const words = spread(cards).slice(0, 10).map(word);
    const drills = pickDrills(words, deck.sentences, byId, {});
    expect(drills.map((drill) => drill.kind)).toEqual(["order", "order", "pairs"]);
    const last = drills.at(-1)!;
    if (last.kind !== "pairs") throw new Error("không phải nối cặp");
    expect(last.ids.filter((id) => !words.some((w) => w.id === id))).toEqual([]);
    expect(new Set(last.ids).size).toBe(PAIRS);
  }
});

test("bài còn hai từ thì không có nối cặp", () => {
  expect(pickDrills(all.slice(0, 2).map(word), deck.sentences, byId, {}).filter((drill) => drill.kind === "pairs")).toEqual([]);
});
