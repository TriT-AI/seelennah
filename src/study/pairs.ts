import { spoken } from "./audio";
import { sameMeaning } from "./quiz";
import { type Random, shuffled } from "./random";
import type { Card } from "./types";

export const PAIRS = 5;
const LEAST = 4; // ít hơn thì nối bằng cách loại trừ, không cần nhớ gì
const WORD = 16, MEANING = 28; // dài hơn thì vỡ hàng ở iPhone 375 px

/** Các thẻ để nối từ với nghĩa: tối đa 5, không từ hay nghĩa nào lẫn nhau. Không đủ 4 thì trả về mảng rỗng. */
export function pickPairs(cards: Card[], random: Random = Math.random): Card[] {
  const picked: Card[] = [];
  for (const card of shuffled(cards, random)) {
    if (picked.length === PAIRS) break;
    if (spoken(card).length > WORD || card.meaning.length > MEANING) continue;
    if (picked.every((other) => spoken(other) !== spoken(card) && !sameMeaning(other.meaning, card.meaning))) picked.push(card);
  }
  return picked.length < LEAST ? [] : picked;
}
