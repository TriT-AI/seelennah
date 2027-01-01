import type { Progress } from "./copy";
import { FULL, pickDrills } from "./drills";
import { nextPoint, skillsOf } from "./grammar";
import type { Drill, Item, Word } from "./lesson";
import type { Random } from "./random";
import { pickSkills } from "./skill";
import type { Deck } from "./types";

const ASKED = 2;

/**
 * Một bài từ vựng: nửa số từ, một đoạn ngữ pháp ngắn, nửa còn lại, rồi bài luyện.
 * Ngữ pháp đứng giữa chứ không đứng cuối, vì người hay quên thường thoát trước khi tới cuối bài. Nó ngắn (ba thẻ), nên đủ 10 từ vẫn
 * tới gần như cũ. Bài chỉ còn vài từ thì không chen. `topic`: chủ đề người học tự chọn.
 */
export function wordLesson(deck: Deck, { cards, grammar }: Pick<Progress, "cards" | "grammar">, words: Word[], now: Date, topic?: string, random: Random = Math.random): Item[] {
  const all = new Map(deck.lessons.flatMap((lesson) => lesson.cards).map((card) => [card.id, card]));
  const skills = skillsOf(deck.grammar, grammar), review = pickSkills(skills, now, ASKED);
  const drills = (points: string[]) => pickDrills(words, deck.sentences, all, cards, random, points);
  if (words.length < FULL) return [...words, ...drills(review)];

  const ask = (id: string): Drill => ({ kind: "grammar", id, again: false });
  const point = freshPoint();
  const short: Drill[] = point ? [{ kind: "rule", id: point, again: false }, ...Array.from({ length: ASKED }, () => ask(point))] : review.map(ask);
  const half = Math.ceil(words.length / 2);
  return [...words.slice(0, half), ...short, ...words.slice(half), ...drills(point ? review : [])];

  /** Điểm chưa gặp kế tiếp, nếu đã tới chủ đề của nó. Điểm của chủ đề sau thì chờ: câu của nó dùng từ chưa gặp. */
  function freshPoint(): string | null {
    const next = nextPoint(deck.grammar, skills);
    if (!next) return null;
    const at = (id: string | undefined) => deck.lessons.findIndex((lesson) => lesson.id === id);
    const here = deck.lessons.findIndex((lesson) => lesson.cards.some(({ id }) => !cards[id]));
    return here < 0 || at(next.lesson) <= Math.max(here, at(topic)) ? next.id : null;
  }
}
