import { type Verdict, eachLine, misplaced, parseExtra, parseTiles, written } from "./order";
import type { Card, GrammarSentence, Point, Question, Sentence } from "./types";

export type { GrammarSentence, Point, Question } from "./types";

/** Đọc các điểm ngữ pháp. Luật viết: đầu file decks/deGrammar.ts. `cut`: câu ví dụ đã cắt miếng, để dùng lại. */
export function parseGrammar(lang: string, lessons: string[], cards: Card[], cut: Sentence[], text: string): Point[] {
  const cardOf = new Map(cards.map((card) => [card.id, card])), cutOf = new Map(cut.map((sentence) => [sentence.id, sentence]));
  const points: Point[] = [];
  eachLine(text, (line) => {
    const cells = line.slice(1).split("|").map((cell) => cell.trim());
    const point = points.at(-1);
    if (line.startsWith("#")) return void points.push(pointOf(cells));
    if (!point) throw new Error("chưa có điểm nào");
    if (line.startsWith("?")) return void point.questions.push(questionOf(cells));
    if (line.startsWith("=")) return void point.sentences.push(reused(cells));
    if (line.startsWith("+")) return void point.sentences.push(fresh(cells, `${point.id}-${point.sentences.length + 1}`));
    throw new Error("dòng phải bắt đầu bằng # ? = hoặc +");
  });
  return points;

  function pointOf([code, topic, title, rule, ...more]: string[]): Point {
    if (!code || !topic || !title || !rule || more.length > 0) throw new Error("thiếu cột");
    const id = `${lang}-${code}`, lesson = `${lang}-${topic}`;
    if (!lessons.includes(lesson)) throw new Error("chủ đề lạ");
    if (points.some((other) => other.id === id)) throw new Error("trùng mã điểm");
    return { id, lesson, title, rule, questions: [], sentences: [] };
  }
  function questionOf([text, ask, right, wrong, why, ...more]: string[]): Question {
    if (!text || !ask || !right || !wrong || !why || more.length > 0) throw new Error("thiếu cột");
    return { text, ask, right, wrong: wrong.split(" ~ "), why };
  }
  function reused([code, cue, ...rest]: string[]): GrammarSentence {
    const card = cardOf.get(`${lang}-${code}`);
    if (!card || !cue) throw new Error("mã thẻ lạ hoặc thiếu gợi ý");
    const ready = cutOf.get(card.id);
    const sentence = rest.length === 3 ? parseTiles(card.id, card.example, rest[0]!, rest[1]!, rest[2]!)
      : rest.length <= 1 && ready ? { ...ready, ...(rest[0] && { extra: parseExtra(rest[0]) }) } : null;
    if (!sentence?.extra) throw new Error("câu chưa ai cắt, thừa cột, hoặc không có miếng thừa");
    return { sentence, text: card.example, meaning: card.exampleMeaning, cue };
  }
  function fresh([text, meaning, cue, marked, extra, others, ...more]: string[], id: string): GrammarSentence {
    if (!text || !meaning || !cue || !marked || !extra || !others || more.length > 0) throw new Error("thiếu cột hoặc không có miếng thừa");
    return { sentence: parseTiles(id, text, marked, extra, others), text, meaning, cue };
  }
}

const SHORT: Record<string, string> = { "in dem": "im", "in das": "ins", "an dem": "am", "an das": "ans", "zu dem": "zum", "zu der": "zur", "bei dem": "beim", "von dem": "vom" };
/** Các từ của câu, bỏ dấu câu, hoa thường, dấu của ä ö ü ß. Viết rời "in dem" cũng là "im". */
function wordsOf(text: string): string[] {
  const plain = text.toLowerCase().replace(/[.,!?;:“”„"]/g, " ").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").trim().replace(/\s+/g, " ");
  const joined = plain.replace(/\b(in dem|in das|an dem|an das|zu dem|zu der|bei dem|von dem)\b/g, (pair) => SHORT[pair]!);
  return joined ? joined.split(" ") : [];
}
const key = (words: string[]) => words.join(" ");

/** `missing`: các từ của câu mẫu mà người học không gõ, để tô đậm trong đáp án. */
export type Typed = Verdict & { missing: string[] };

/** Chấm cả câu gõ. Mọi cách xếp đúng đều được nhận. Sai thì nói lý do của đúng lỗi đó, không rõ lỗi thì nói quy tắc. */
export function judgeTyped(point: Pick<Point, "rule">, { sentence, text }: GrammarSentence, typed: string): Typed {
  const clock = wordsOf(text).includes("uhr"); // "um acht" và "um acht Uhr" đều đúng
  const said = wordsOf(typed).filter((word) => clock || word !== "uhr");
  const at = sentence.orders.findIndex((order) => key(wordsOf(written(sentence, order))) === key(said));
  if (at >= 0) return { right: true, model: at === 0, why: null, missing: [] };

  const left = [...said];
  const missing = text.replace(/[.,!?]/g, "").split(" ").filter((word) => {
    const found = left.indexOf(wordsOf(word)[0]!);
    if (found >= 0) left.splice(found, 1);
    return found < 0;
  });
  if (missing.length === 0 && left.length === 0) return { right: false, model: false, missing, why: orderWhy(sentence, said) ?? "Đủ từ rồi, chỉ sai thứ tự." };
  const { extra } = sentence;
  const slipped = extra && ` ${key(said)} `.includes(` ${key(wordsOf(extra.tile))} `) && missing.length > 0;
  return { right: false, model: false, missing, why: slipped ? extra.why : point.rule };
}

/** Đủ từ mà sai chỗ: ghép các từ lại thành miếng rồi xét như bài xếp câu. */
function orderWhy(sentence: Sentence, said: string[]): string | null {
  const open = sentence.tiles.map((tile) => ({ tile, words: wordsOf(tile) })), placed: string[] = [];
  for (let at = 0; at < said.length; ) {
    const next = open.findIndex(({ words }) => key(words) === key(said.slice(at, at + words.length)));
    if (next < 0) return null; // có miếng bị xé đôi
    const [{ tile, words }] = open.splice(next, 1) as [{ tile: string; words: string[] }];
    placed.push(tile);
    at += words.length;
  }
  return misplaced(sentence, placed);
}
