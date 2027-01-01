import type { Drill, Word } from "./lesson";
import { type Random, shuffled } from "./random";
import { pickPairs } from "./pairs";
import type { States } from "./schedule";
import type { Card, Sentence } from "./types";

export const FULL = 5; // bài ngắn hơn chừng này thì chỉ một câu, để phần luyện không dài hơn phần học

/**
 * Bài luyện cho các từ của một bài. Xếp câu: ưu tiên câu của chính các từ đó, thiếu thì lấy câu của từ đã gặp.
 * `grammar`: các điểm ngữ pháp cần ôn, thay chỗ câu xếp để bài không dài thêm.
 * Nối cặp đứng cuối: câu xếp sai thì làm lại sau nó, để có khoảng nghỉ.
 */
export function pickDrills(words: Word[], sentences: Sentence[], cards: Map<string, Card>, states: States, random: Random = Math.random, grammar: string[] = []): Drill[] {
  const here = new Set(words.map((word) => word.id));
  const known = shuffled(sentences.filter(({ id }) => here.has(id) || states[id]), random).sort((a, b) => Number(here.has(b.id)) - Number(here.has(a.id)));
  const count = words.length === 0 ? 0 : words.length < FULL ? 1 : 2;
  const orders = [
    ...grammar.map((id): Drill => ({ kind: "grammar", id, again: false })),
    ...known.map(({ id }): Drill => ({ kind: "order", id, again: false })),
  ].slice(0, count);
  const ids = pickPairs(words.flatMap(({ id }) => cards.get(id) ?? []), random).map((card) => card.id);
  return ids.length === 0 ? orders : [...orders, { kind: "pairs", id: "pairs", ids, again: false }];
}
