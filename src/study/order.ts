import { type Random, shuffled } from "./random";
import type { Card, Sentence } from "./types";

export type { Sentence } from "./types";

const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((tile, i) => tile === b[i]);

/** Câu hoàn chỉnh: viết hoa chữ đầu, thêm dấu cuối. */
export function written({ end }: Pick<Sentence, "end">, tiles: string[]): string {
  const line = tiles.join(" ");
  return line.charAt(0).toUpperCase() + line.slice(1) + end;
}

const list = (cell: string): string[] => cell.split(" / ").map((tile) => tile.trim());

/** "tile = vì sao" */
export function parseExtra(cell: string): { tile: string; why: string } {
  const [tile, why] = cell.split(" = ").map((part) => part.trim());
  if (!tile || !why) throw new Error("miếng thừa phải có lý do");
  return { tile, why };
}

/**
 * Đọc một câu đã cắt miếng. `marked`: `*` trước động từ chia, `^` trước miếng phải đứng cuối.
 * `others`: các cách xếp khác cũng đúng, ngăn bằng ` ~ `; `=` là đã xét, chỉ có một cách.
 */
export function parseTiles(id: string, text: string, marked: string, extra: string, others: string): Sentence {
  const raw = list(marked), tiles = raw.map((tile) => tile.replace(/^[*^]/, ""));
  const verb = raw.findIndex((tile) => tile.startsWith("*")), last = raw.findIndex((tile) => tile.startsWith("^"));
  const end = text.slice(-1);
  if (end !== "." && end !== "!" && end !== "?") throw new Error("câu không có dấu cuối");
  if (verb !== 0 && verb !== 1) throw new Error("động từ phải đứng thứ nhất hoặc thứ hai");
  if (last !== -1 && last !== tiles.length - 1) throw new Error("miếng ^ phải ở cuối");
  if (written({ end }, tiles) !== text) throw new Error(`ghép lại khác câu “${text}”`);
  if (!others) throw new Error("chưa xét cách xếp khác, chỉ có một cách thì ghi =");
  const more = others === "=" ? [] : others.split(" ~ ").map(list);
  if (more.some((order) => !same([...order].sort(), [...tiles].sort()))) throw new Error("cách xếp khác phải dùng đủ đúng các miếng đó");
  return { id, tiles, verb, end, orders: [tiles, ...more], ...(last !== -1 && { last: tiles[last]! }), ...(extra && { extra: parseExtra(extra) }) };
}

/** Chạy `read` cho từng dòng. Dòng nào sai thì lỗi kèm cả dòng đó, để biết sửa chỗ nào. */
export function eachLine(text: string, read: (line: string) => void): void {
  for (const line of text.split("\n").map((part) => part.trim()).filter(Boolean)) {
    try {
      read(line);
    } catch (error) {
      throw new Error(`câu sai: ${(error as Error).message}: ${line}`);
    }
  }
}

/** Đọc các câu đã cắt miếng. Mỗi dòng: mã thẻ | miếng | miếng thừa = vì sao | cách xếp khác. Luật viết: `parseTiles`. */
export function parseSentences(lang: string, cards: Card[], text: string): Sentence[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const sentences = new Map<string, Sentence>();
  eachLine(text, (line) => {
    const cells = line.split("|").map((cell) => cell.trim());
    const [code, marked, extra, others] = cells;
    if (cells.length !== 4 || !code || !marked) throw new Error("thiếu cột");
    const id = `${lang}-${code}`, card = byId.get(id);
    if (!card || sentences.has(id)) throw new Error("mã thẻ lạ hoặc trùng");
    sentences.set(id, parseTiles(id, card.example, marked, extra ?? "", others ?? ""));
  });
  return [...sentences.values()];
}

/** Các miếng để chọn, gồm cả miếng thừa, đã xáo. Không bao giờ bày sẵn một câu đúng. */
export function bankOf(sentence: Sentence, random: Random = Math.random): string[] {
  const { tiles, extra, orders } = sentence;
  let mixed = shuffled(tiles, random);
  // Xáo trúng câu đúng thì đẩy miếng đầu xuống cuối, tới khi thành câu sai.
  for (let i = 1; i < tiles.length && orders.some((order) => same(order, mixed)); i++) mixed = [...mixed.slice(1), mixed[0]!];
  if (!extra) return mixed;
  const at = Math.floor(random() * (mixed.length + 1));
  return [...mixed.slice(0, at), extra.tile, ...mixed.slice(at)];
}

/** `model`: trùng câu mẫu. `why`: vì sao sai, đúng thì null. */
export type Verdict = { right: boolean; model: boolean; why: string | null };

/** So miếng theo chữ, không theo vị trí ban đầu: hai miếng giống hệt nhau đổi chỗ cho nhau thì vẫn đúng. */
export function judgeOrder(sentence: Sentence, placed: string[]): Verdict {
  const at = sentence.orders.findIndex((order) => same(order, placed));
  return at >= 0 ? { right: true, model: at === 0, why: null } : { right: false, model: false, why: reason(sentence, placed) };
}

/** Nói một lỗi thôi, lỗi gốc trước: sai dạng từ, rồi chỗ động từ, rồi từ để hỏi, rồi miếng cuối. */
function reason(sentence: Sentence, placed: string[]): string {
  if (sentence.extra && placed.includes(sentence.extra.tile)) return sentence.extra.why;
  return misplaced(sentence, placed) ?? "Đủ miếng rồi, chỉ sai thứ tự.";
}

/** Sai trật tự ở chỗ nào. null: không phải một trong các luật này. */
export function misplaced({ tiles, verb, last, end }: Sentence, placed: string[]): string | null {
  const word = tiles[verb]!;
  if (placed[verb] !== word) {
    if (verb === 1) return `Động từ “${word}” phải đứng thứ hai.`;
    return end === "?" ? `Câu hỏi có hay không: động từ “${word}” đứng đầu.` : `Câu yêu cầu: động từ “${word}” đứng đầu.`;
  }
  if (verb === 1 && end === "?" && placed[0] !== tiles[0]) return `Câu hỏi: “${tiles[0]}” phải đứng đầu.`;
  if (last && placed.at(-1) !== last) return `“${last}” phải đứng cuối câu.`;
  return null;
}
