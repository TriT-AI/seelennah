import type { Drill, Word } from "./lesson";
import { type Random, shuffled } from "./random";
import type { States } from "./schedule";
import type { Sentence } from "./types";

const FULL = 5; // bài ngắn hơn chừng này thì chỉ một câu, để phần luyện không dài hơn phần học

/** Bài luyện cho các từ của một bài: ưu tiên câu của chính các từ đó, thiếu thì lấy câu của từ đã gặp. */
export function pickDrills(words: Word[], sentences: Sentence[], states: States, random: Random = Math.random): Drill[] {
  const here = new Set(words.map((word) => word.id));
  const known = shuffled(sentences.filter(({ id }) => here.has(id) || states[id]), random).sort((a, b) => Number(here.has(b.id)) - Number(here.has(a.id)));
  const count = words.length === 0 ? 0 : words.length < FULL ? 1 : 2;
  return known.slice(0, count).map(({ id }) => ({ kind: "order", id, again: false }));
}
