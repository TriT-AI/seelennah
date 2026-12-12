import { type Random, shuffled } from "./random";
import type { Card } from "./types";

const WRONG = 3;

const split = (meaning: string): string[] =>
  meaning.toLowerCase().replace(/\(.*?\)/g, " ").split(/[,;/]/).map((part) => part.replace(/[^\p{L}\p{N}]+/gu, " ").trim()).filter(Boolean);

// Một câu đố so một nghĩa với cả bài, nên cùng một chuỗi bị tách rất nhiều lần. Nhớ lại kết quả: chỉ có các nghĩa trong bộ thẻ, không lớn thêm mãi.
const seen = new Map<string, string[]>();

/** "tạm biệt (lịch sự); chào" → ["tạm biệt", "chào"] */
function parts(meaning: string): string[] {
  let found = seen.get(meaning);
  if (!found) seen.set(meaning, (found = split(meaning)));
  return found;
}

const within = (whole: string, part: string) => ` ${whole} `.includes(` ${part} `);

/** Hai nghĩa có phần nào trùng nhau không? Trùng thì câu đố sẽ có hai đáp án đúng. */
export function sameMeaning(a: string, b: string): boolean {
  if (a === b) return true;
  const theirs = parts(b);
  return parts(a).some((x) => theirs.some((y) => within(x, y) || within(y, x)));
}

const type = (card: Card) => (card.article ? "danh từ" : card.forms ? "động từ" : "khác");

/** Bốn nghĩa để chọn: một đúng, ba sai. Ưu tiên cùng loại từ, để không loại trừ được dễ dàng. */
export function quizChoices(card: Card, pool: Card[], random: Random = Math.random): string[] {
  const others = shuffled(pool.filter((other) => !sameMeaning(other.meaning, card.meaning)), random);
  const alike = others.filter((other) => type(other) === type(card));
  const wrong = new Set([...alike, ...others].map((other) => other.meaning));
  return shuffled([card.meaning, ...[...wrong].slice(0, WRONG)], random);
}
