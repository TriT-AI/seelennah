import { type Typed, key, missingIn, wordsOf } from "./grammar";
import type { Drill } from "./lesson";
import { type Random, shuffled } from "./random";
import type { States } from "./schedule";
import type { Card } from "./types";

const COUNT = 4, SHORT = 3, LONG = 7;

/** Bài nghe và nói: bốn câu của từ đã gặp, mỗi câu nghe rồi chép, xong nói theo ngay. Chưa gặp đủ câu thì chưa có bài. */
export function talkLesson(cards: Card[], states: States, random: Random = Math.random): Drill[] {
  const fits = cards.filter(({ id, example }) => {
    const words = example.split(" ").length;
    return states[id] && words >= SHORT && words <= LONG;
  });
  if (fits.length < COUNT) return [];
  return shuffled(fits, random).slice(0, COUNT).flatMap(({ id }): Drill[] => [{ kind: "hear", id, again: false }, { kind: "say", id, again: false }]);
}

/** Chấm bài chép: phải đúng từng từ đã nghe, đúng thứ tự. Khác bài gõ ngữ pháp, ở đây không có cách nói khác. */
export function judgeHeard(text: string, typed: string): Typed {
  const said = wordsOf(typed), right = key(said) === key(wordsOf(text));
  return { right, model: right, why: null, missing: right ? [] : missingIn(text, said) };
}
