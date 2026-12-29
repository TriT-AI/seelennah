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

/**
 * Đọc các câu đã cắt miếng. Mỗi dòng: mã thẻ | miếng | miếng thừa = vì sao | cách xếp khác
 * `*` trước động từ chia, `^` trước miếng phải đứng cuối. Các cách khác ngăn bằng ` ~ `; `=` là đã xét, chỉ có một cách.
 */
export function parseSentences(lang: string, cards: Card[], text: string): Sentence[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  const used = new Set<string>();
  return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
    const bad = (why: string) => new Error(`câu sai: ${why}: ${line}`);
    const cells = line.split("|").map((cell) => cell.trim());
    const [code, marked, extraCell, others] = cells;
    if (cells.length !== 4 || !code || !marked) throw bad("thiếu cột");
    const id = `${lang}-${code}`, card = byId.get(id);
    if (!card || used.has(id)) throw bad("mã thẻ lạ hoặc trùng");
    used.add(id);

    const raw = list(marked), tiles = raw.map((tile) => tile.replace(/^[*^]/, ""));
    const verb = raw.findIndex((tile) => tile.startsWith("*")), last = raw.findIndex((tile) => tile.startsWith("^"));
    const end = card.example.slice(-1);
    if (end !== "." && end !== "!" && end !== "?") throw bad("câu ví dụ không có dấu cuối");
    if (verb !== 0 && verb !== 1) throw bad("động từ phải đứng thứ nhất hoặc thứ hai");
    if (last !== -1 && last !== tiles.length - 1) throw bad("miếng ^ phải ở cuối");
    if (written({ end }, tiles) !== card.example) throw bad(`ghép lại khác câu ví dụ “${card.example}”`);

    const [tile, why] = (extraCell ?? "").split(" = ").map((part) => part.trim());
    if (extraCell && (!tile || !why)) throw bad("miếng thừa phải có lý do");

    if (!others) throw bad("chưa xét cách xếp khác, chỉ có một cách thì ghi =");
    const more = others === "=" ? [] : others.split(" ~ ").map(list);
    if (more.some((order) => !same([...order].sort(), [...tiles].sort()))) throw bad("cách xếp khác phải dùng đủ đúng các miếng đó");
    return {
      id, tiles, verb, end, orders: [tiles, ...more],
      ...(last !== -1 && { last: tiles[last]! }),
      ...(tile && why && { extra: { tile, why } }),
    };
  });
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
function reason({ tiles, verb, last, end, extra }: Sentence, placed: string[]): string {
  if (extra && placed.includes(extra.tile)) return extra.why;
  const word = tiles[verb]!;
  if (placed[verb] !== word) {
    if (verb === 1) return `Động từ “${word}” phải đứng thứ hai.`;
    return end === "?" ? `Câu hỏi có hay không: động từ “${word}” đứng đầu.` : `Câu yêu cầu: động từ “${word}” đứng đầu.`;
  }
  if (verb === 1 && end === "?" && placed[0] !== tiles[0]) return `Câu hỏi: “${tiles[0]}” phải đứng đầu.`;
  if (last && placed.at(-1) !== last) return `“${last}” phải đứng cuối câu.`;
  return "Đủ miếng rồi, chỉ sai thứ tự.";
}
