import type { Progress } from "./copy";
import { pickDrills } from "./drills";
import { grammarLesson, nextPoint, skillsOf } from "./grammar";
import type { Drill, Item, Word } from "./lesson";
import type { Left, Plan } from "./plan";
import type { Random } from "./random";
import { pickSkills } from "./skill";
import { talkLesson } from "./talk";
import type { Deck } from "./types";

const REVIEW = 4;

/** Còn bao nhiêu thì gặp hết A1. */
export const leftOf = (deck: Deck, { cards, grammar }: Pick<Progress, "cards" | "grammar">): Left => ({
  words: deck.lessons.flatMap((lesson) => lesson.cards).filter(({ id }) => !cards[id]).length,
  points: deck.grammar.filter(({ id }) => !grammar[id]).length,
});

/**
 * Một buổi của lộ trình: từ (đã chọn sẵn, ôn trước mới sau), rồi ngữ pháp, rồi nghe nói. Từ luôn đứng đầu, vì đủ 10 từ là giữ
 * được lửa, ai phải dừng giữa chừng cũng không mất ngày. Buổi 10 phút chỉ đủ chỗ cho một trong hai phần sau, nên luân phiên.
 */
export function planLesson(deck: Deck, { cards, grammar, days }: Pick<Progress, "cards" | "grammar" | "days">, plan: Plan, words: Word[], now: Date, random: Random = Math.random): Item[] {
  const all = deck.lessons.flatMap((lesson) => lesson.cards);
  const turn = plan.minutes === 10 ? (days.length % 2 === 0 ? "grammar" : "talk") : "both";
  const met = { ...cards, ...Object.fromEntries(words.map(({ id }) => [id, true])) };
  const parts: Drill[] = [...(turn === "talk" ? [] : grammarPart()), ...(turn === "grammar" ? [] : talkLesson(all, met, random))];
  return [...words, ...(parts.length > 0 ? parts : pickDrills(words, deck.sentences, new Map(all.map((card) => [card.id, card])), cards, random))];

  /** Điểm mới của chủ đề đang học, hoặc các điểm cũ cần ôn. Điểm của chủ đề sau thì chờ: câu của nó dùng từ chưa gặp. */
  function grammarPart(): Drill[] {
    const skills = skillsOf(deck.grammar, grammar), next = nextPoint(deck.grammar, skills);
    const here = deck.lessons.findIndex((lesson) => lesson.cards.some(({ id }) => !cards[id]));
    if (next && (here < 0 || deck.lessons.findIndex(({ id }) => id === next.lesson) <= here)) return grammarLesson(next.id, skills, now);
    return pickSkills(skills, now, REVIEW).map((id): Drill => ({ kind: "grammar", id, again: false }));
  }
}
