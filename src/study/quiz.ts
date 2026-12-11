import { type Random, shuffled } from "./random";
import type { Card } from "./types";

const WRONG = 3;

/** "tạm biệt (lịch sự); chào" → ["tạm biệt", "chào"] */
const parts = (meaning: string): string[] =>
  meaning.toLowerCase().replace(/\(.*?\)/g, " ").split(/[,;/]/).map((part) => part.replace(/[^\p{L}\p{N}]+/gu, " ").trim()).filter(Boolean);

const within = (whole: string, part: string) => ` ${whole} `.includes(` ${part} `);

/** Hai nghĩa có phần nào trùng nhau không? Trùng thì câu đố sẽ có hai đáp án đúng. */
export const sameMeaning = (a: string, b: string): boolean =>
  a === b || parts(a).some((x) => parts(b).some((y) => within(x, y) || within(y, x)));

const type = (card: Card) => (card.article ? "danh từ" : card.forms ? "động từ" : "khác");

/** Bốn nghĩa để chọn: một đúng, ba sai. Ưu tiên cùng loại từ, để không loại trừ được dễ dàng. */
export function quizChoices(card: Card, pool: Card[], random: Random = Math.random): string[] {
  const others = shuffled(pool.filter((other) => !sameMeaning(other.meaning, card.meaning)), random);
  const alike = others.filter((other) => type(other) === type(card));
  const wrong = new Set([...alike, ...others].map((other) => other.meaning));
  return shuffled([card.meaning, ...[...wrong].slice(0, WRONG)], random);
}
