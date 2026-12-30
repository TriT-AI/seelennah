import { type Verdict, eachLine, misplaced, parseExtra, parseTiles, written } from "./order";
import type { Drill } from "./lesson";
import { type Skill, type Skills, pickSkills } from "./skill";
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
export function wordsOf(text: string): string[] {
  const plain = text.toLowerCase().replace(/[.,!?;:“”„"]/g, " ").replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").trim().replace(/\s+/g, " ");
  const joined = plain.replace(/\b(in dem|in das|an dem|an das|zu dem|zu der|bei dem|von dem)\b/g, (pair) => SHORT[pair]!);
  return joined ? joined.split(" ") : [];
}
export const key = (words: string[]) => words.join(" ");

/** `missing`: các từ của câu mẫu mà người học không gõ, để tô đậm trong đáp án. */
export type Typed = Verdict & { missing: string[] };

/** Các từ của `text` mà người học không gõ. */
export function missingIn(text: string, said: string[]): string[] {
  const left = [...said];
  return text.replace(/[.,!?]/g, "").split(" ").filter((word) => {
    const found = left.indexOf(wordsOf(word)[0]!);
    if (found >= 0) left.splice(found, 1);
    return found < 0;
  });
}

/** Chấm cả câu gõ. Mọi cách xếp đúng đều được nhận. Sai thì nói lý do của đúng lỗi đó, không rõ lỗi thì nói quy tắc. */
export function judgeTyped(point: Pick<Point, "rule">, { sentence, text }: GrammarSentence, typed: string): Typed {
  const clock = wordsOf(text).includes("uhr"); // "um acht" và "um acht Uhr" đều đúng
  const said = wordsOf(typed).filter((word) => clock || word !== "uhr");
  const at = sentence.orders.findIndex((order) => key(wordsOf(written(sentence, order))) === key(said));
  if (at >= 0) return { right: true, model: at === 0, why: null, missing: [] };

  const missing = missingIn(text, said);
  if (missing.length === 0 && said.length === wordsOf(text).length) return { right: false, model: false, missing, why: orderWhy(sentence, said) ?? "Đủ từ rồi, chỉ sai thứ tự." };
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

/** Tiến độ của các điểm mà bản này có. Bản mới hơn ở máy kia có thể đã thêm điểm: giữ trong bản sao, nhưng ở đây chưa có câu để hỏi. */
export const skillsOf = (points: Point[], skills: Skills): Skills => Object.fromEntries(points.flatMap(({ id }) => (skills[id] ? [[id, skills[id]]] : [])));

/** Điểm nên học tiếp: điểm đầu tiên chưa gặp. Gặp hết rồi thì null. */
export const nextPoint = (points: Point[], skills: Skills): Point | null => points.find(({ id }) => !skills[id]) ?? null;

const FRESH = 6, AGAIN = 4, MIXED = 2;

/** Bài của một điểm: quy tắc, vài câu liền cùng điểm cho quen, rồi xen với điểm cũ, vì trộn lẫn mới phải tự nhận ra lúc nào dùng quy tắc nào. */
export function grammarLesson(id: string, skills: Skills, now: Date): Drill[] {
  const { [id]: skill, ...others } = skills;
  const one = (id: string): Drill => ({ kind: "grammar", id, again: false });
  const mixed = pickSkills(others, now, MIXED).flatMap((old, i) => (i === 0 ? [one(old), one(id)] : [one(old)]));
  return [{ kind: "rule", id, again: false }, ...Array.from({ length: skill ? AGAIN : FRESH }, () => one(id)), ...mixed];
}

export type GrammarExercise = { stage: 1; question: Question } | { stage: 2 | 3 | 4; item: GrammarSentence };

/** Câu tiếp theo của một điểm. Chỉ tính từ tiến độ, nên trả lời xong là sang câu khác, và hoàn tác thì ra lại đúng câu cũ. */
export function exerciseOf({ questions, sentences }: Point, skill: Skill | undefined): GrammarExercise {
  const { stage, n } = skill ?? { stage: 1, n: 0 };
  if (stage === 1) return { stage, question: questions[n % questions.length]! };
  // Bậc nói là tự chấm, nên xen với gõ: lịch ôn cần cả những câu máy chấm được.
  return { stage: stage === 4 && n % 2 === 1 ? 3 : stage, item: sentences[n % sentences.length]! };
}
