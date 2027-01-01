import type { Level } from "./lesson";
import type { Random } from "./random";
import { sameMeaning } from "./quiz";
import type { Card } from "./types";

/** frame: chọn khuôn của động từ. choice: chọn nghĩa. listen: nghe rồi chọn nghĩa. recall: lật thẻ tự chấm. write: gõ tiếng Đức. cloze: điền vào câu. */
export type Exercise = "choice" | "listen" | "recall" | "write" | "cloze" | "frame";

export const canWrite = (card: Card): boolean => card.word.length <= 25 && /^[\p{L} -]+$/u.test(card.word);

/** Câu ví dụ khuyết đúng từ đang học. null: câu dùng dạng khác của từ, không đục được. */
export function cloze(card: Card): { before: string; answer: string; after: string } | null {
  if (!canWrite(card)) return null;
  const found = new RegExp(`(?<!\\p{L})${card.word}(?!\\p{L})`, "iu").exec(card.example);
  if (!found) return null;
  return { before: card.example.slice(0, found.index), answer: found[0], after: card.example.slice(found.index + found[0].length) };
}

type Example = Pick<Card, "example" | "exampleMeaning">;
/**
 * Các câu có từ này: câu của chính thẻ đứng đầu, rồi câu của thẻ khác. Chỉ mượn cho danh từ, và không lấy chữ đứng đầu câu: danh từ
 * viết hoa nên nhận ra chắc, còn từ khác hay trùng mặt chữ mà khác nghĩa (meinen là "nghĩ", cũng là "của tôi").
 */
export function examplesOf(card: Card, all: Card[]): Example[] {
  const own = { example: card.example, exampleMeaning: card.exampleMeaning };
  if (!card.article || !canWrite(card)) return [own];
  const inside = new RegExp(`(?<![\\p{L}-])(?<!(?:^|[.!?–„]\\s*))${card.word}(?![\\p{L}-])`, "u");
  return [own, ...all.filter((other) => other.id !== card.id && other.example !== card.example && inside.test(other.example))
    .map(({ example, exampleMeaning }) => ({ example, exampleMeaning }))];
}

/** Thẻ với câu ví dụ của lần gặp này. `asked`: từ đã được chấm mấy lần, nên mỗi lần một câu và hoàn tác thì ra lại câu cũ. */
export function withExample(card: Card, asked: number, all: Card[]): Card {
  const examples = examplesOf(card, all);
  return { ...card, ...examples[asked % examples.length]! };
}

/**
 * Nhớ càng chắc thì bài càng khó: nhận ra, rồi nhớ lại, rồi tự viết ra. `framed`: động từ này có khuôn, và người học đủ ngữ pháp để được hỏi.
 * Từ vừa quên về lại mức đầu: ở đó đổi kiểu hỏi lần lượt theo `asked` (từ đã được chấm mấy lần), để sai hai lần liền không gặp đúng một câu hỏi.
 */
export function exerciseFor(card: Card, level: Level, hear: boolean, random: Random = Math.random, framed = false, asked = 0): Exercise {
  if (level === 0) {
    const easy: Exercise[] = ["choice", ...(hear ? ["listen" as const] : []), ...(cloze(card) ? ["cloze" as const] : [])];
    return easy[asked % easy.length]!;
  }
  const kinds: Exercise[] = level === 1
    ? ["recall", "choice", ...(hear ? ["listen" as const] : [])]
    : [...(canWrite(card) ? ["write" as const, "write" as const] : []), ...(cloze(card) ? ["cloze" as const] : []), ...(framed ? ["frame" as const] : [])];
  return kinds[Math.floor(random() * kinds.length)] ?? "choice";
}

const fold = (text: string): string =>
  text.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");

const full = (card: Card) => (card.article ? `${card.article} ${card.word}` : card.word);

/** Gõ đúng chưa. Danh từ phải kèm mạo từ. Từ khác trong bộ cùng đúng nghĩa đó cũng được tính. */
export function judge(card: Card, typed: string, pool: Card[]): boolean {
  const said = fold(typed);
  return [card, ...pool.filter((other) => other.meaning === card.meaning)].some((other) => fold(full(other)) === said);
}

/** Bốn từ tiếng Đức để điền vào câu: một đúng, ba từ cùng loại nghĩa khác. */
export function clozeChoices(card: Card, answer: string, pool: Card[], random: Random = Math.random): string[] {
  const type = (c: Card) => (c.article ? "noun" : c.forms ? "verb" : "other");
  const others = pool.filter((other) => canWrite(other) && !sameMeaning(other.meaning, card.meaning) && other.word.toLowerCase() !== answer.toLowerCase());
  const ranked = [...others.filter((o) => type(o) === type(card)), ...others.filter((o) => type(o) !== type(card))].slice(0, 12);
  const wrong: string[] = [];
  while (wrong.length < 3 && ranked.length > 0) wrong.push(ranked.splice(Math.floor(random() * ranked.length), 1)[0]!.word);
  return [...wrong, answer].sort((a, b) => a.localeCompare(b, "de"));
}
