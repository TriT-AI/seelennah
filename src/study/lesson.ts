import { DAY_GOAL } from "./days";
import { type Random, shuffled } from "./random";
import { type States, isDue, isLearning } from "./schedule";

/** Một lần gặp một từ trong bài. */
export type Word = {
  id: string;
  /** meet: xem từ mới, không chấm. check: kiểm tra. */
  kind: "meet" | "check";
  /** Chưa gặp bao giờ. */
  fresh: boolean;
  /** Luyện thêm: không đổi lịch ôn. */
  practice: boolean;
  /** Đã sai mấy lần trong bài này. Vắng: chưa sai. */
  missed?: number;
};
/**
 * Bài luyện, không đụng tới lịch ôn của từ. order: xếp lại câu ví dụ của thẻ `id`. pairs: nối các từ `ids` với nghĩa.
 * rule: đọc quy tắc của điểm ngữ pháp `id`. grammar: một câu của điểm đó, ở bậc người học đang đứng.
 * `again`: đang làm lại vì lần trước sai.
 */
export type Drill = { kind: "order" | "grammar" | "hear" | "say"; id: string; again: boolean } | { kind: "rule"; id: string; again: false } | { kind: "pairs"; id: "pairs"; ids: string[]; again: boolean };
export type Item = Word | Drill;
export const isDrill = (item: Item): item is Drill => item.kind !== "meet" && item.kind !== "check";
/** `words`: số từ đã xong. `answered`: số thẻ đã qua. */
export type Lesson = { queue: Item[]; answered: number; words: number };

/** Độ nhớ: Mới gặp, Quen mặt, Thân quen, Thuộc lòng. */
export type Level = 0 | 1 | 2 | 3;
export type Answer = "knew" | "forgot" | "right" | "wrong";

/** Sai chừng này lần trong một bài thì từ đó nghỉ tới mai: vừa xem đáp án xong mà đúng thì chỉ là nhớ tạm. */
export const REST_AFTER = 2;
/** Nợ ôn gấp mấy lần một bài thì từ mới còn bao nhiêu phần. Bớt chứ không ngừng: người hay quên sẽ nợ mãi, và chỉ gặp từ cũ thì chán mà bỏ. */
const NEW_SHARE = [[4, 0.1], [2, 0.2], [0, 0.3]] as const;
const GAP = 3;
const BLOCK = 30;
const STRIDE = 5;

/**
 * Thứ tự đưa từ mới. Bộ thẻ xếp từ gần nghĩa cạnh nhau (guten Morgen, guten Tag…), học cùng lúc dễ lẫn,
 * nên trong mỗi khúc thì lấy cách quãng. Chỉ đổi thứ tự, mã thẻ giữ nguyên.
 */
export function spread<T>(cards: T[]): T[] {
  const out: T[] = [];
  for (let from = 0; from < cards.length; from += BLOCK) {
    const block = cards.slice(from, from + BLOCK);
    for (let start = 0; start < STRIDE; start++) {
      for (let i = start; i < block.length; i += STRIDE) out.push(block[i]!);
    }
  }
  return out;
}

/** Nợ gấp mấy lần một bài. Học nốt vài từ thì vẫn tính theo bài đủ. */
const debt = (due: number, size: number) => due / Math.max(size, DAY_GOAL);
const newWords = (due: number, size: number) => Math.max(1, Math.round(size * NEW_SHARE.find(([over]) => debt(due, size) > over || over === 0)![1]));
/** Đang nợ nhiều nên bài này ít từ mới hơn thường lệ. */
export const isBehind = (due: number, size: number): boolean => debt(due, size) > NEW_SHARE[1][0];

export const dueCount = (states: States, now: Date): number => Object.values(states).filter((state) => isDue(state, now)).length;

/**
 * Chọn từ cho một bài: từ tới hạn của mọi chủ đề, rồi từ mới của `topic`, thiếu thì lấy từ đã học để luyện.
 * `all` là cả bộ, để học chủ đề sau vẫn gặp lại từ của chủ đề trước.
 */
export function pickWords(
  topic: { id: string }[], states: States, now: Date, size: number, random: Random = Math.random, all: { id: string }[] = topic,
): Word[] {
  const met = all.map((card) => card.id).filter((id) => states[id]);
  const urgency = (id: string) => (isLearning(states[id]!) ? 0 : states[id]!.due); // học dở thì học tiếp trước
  const due = met.filter((id) => isDue(states[id]!, now)).sort((a, b) => urgency(a) - urgency(b));
  const room = Math.max(size - due.length, newWords(due.length, size));
  const fresh = topic.map((card) => card.id).filter((id) => !states[id]).slice(0, room);
  const review = due.slice(0, size - fresh.length);
  const here = new Set(topic.map((card) => card.id));
  // Chưa tới hạn mà còn đang học là từ đang nghỉ tới mai: đừng lôi ra luyện thêm.
  const rest = shuffled(met.filter((id) => !isDue(states[id]!, now) && !isLearning(states[id]!)), random).sort((a, b) => Number(here.has(b)) - Number(here.has(a)));
  const extra = rest.slice(0, size - fresh.length - review.length);
  return [
    ...review.map((id): Word => ({ id, kind: "check", fresh: false, practice: false })),
    ...fresh.map((id): Word => ({ id, kind: "meet", fresh: true, practice: false })),
    ...extra.map((id): Word => ({ id, kind: "check", fresh: false, practice: true })),
  ];
}

export const begin = (queue: Item[]): Lesson => ({ queue, answered: 0, words: 0 });

/** Từ này xong chưa, sau câu trả lời này? `soon`: lịch ôn còn muốn hỏi lại ngay. */
export const finishes = (remembered: boolean, soon: boolean): boolean => remembered && !soon;

/** Sai câu này nữa thì từ nghỉ tới mai? */
export const rests = ({ missed = 0 }: Word, remembered: boolean): boolean => !remembered && missed + 1 >= REST_AFTER;

/**
 * Từ thì chen trước các bài luyện cuối bài: học đủ từ rồi mới luyện, để ai thoát sớm vẫn giữ được lửa.
 * Ngữ pháp giữa bài thì từ được đứng sau nó, nhưng không chen vào trong, vì câu hỏi phải đi liền quy tắc.
 */
function later(rest: Item[], again: Item, random: Random): Item[] {
  const end = isDrill(again) ? rest.length : rest.findLastIndex((item) => !isDrill(item)) + 1;
  let at = Math.min(GAP + Math.floor(random() * GAP), end);
  if (!isDrill(again)) while (at > 0 && at < end && isDrill(rest[at - 1]!) && isDrill(rest[at]!)) at++;
  return [...rest.slice(0, at), again, ...rest.slice(at)];
}

/** Xem xong từ mới: vài thẻ nữa thì kiểm tra. Chưa chấm gì. */
export function seen({ queue, answered, words }: Lesson, random: Random = Math.random): Lesson {
  const [item, ...rest] = queue;
  if (!item || isDrill(item)) return { queue, answered, words };
  return { queue: later(rest, { ...item, kind: "check" }, random), answered: answered + 1, words };
}

/** Trả lời xong thẻ đầu. Chưa xong thì từ đó chen lại vào sau vài thẻ, ở chỗ ngẫu nhiên. Sai đủ số lần thì nghỉ, và vẫn tính là một từ. */
export function answer({ queue, answered, words }: Lesson, remembered: boolean, soon: boolean, random: Random = Math.random): Lesson {
  const [item, ...rest] = queue;
  if (!item || isDrill(item)) return { queue, answered, words };
  if (finishes(remembered, soon) || rests(item, remembered)) return { queue: rest, answered: answered + 1, words: words + 1 };
  return { queue: later(rest, { ...item, fresh: false, ...(!remembered && { missed: (item.missed ?? 0) + 1 }) }, random), answered: answered + 1, words };
}

/** Xong một bài luyện. Không tính là một từ. Sai lần đầu thì chen lại một lần, sai nữa thì thôi: đã xem đáp án hai lần rồi. */
export function drilled({ queue, answered, words }: Lesson, right: boolean, random: Random = Math.random): Lesson {
  const [item, ...rest] = queue;
  if (!item || !isDrill(item)) return { queue, answered, words };
  return { queue: right || item.again || item.kind === "rule" ? rest : later(rest, { ...item, again: true }, random), answered: answered + 1, words };
}

/** Đếm thẻ chứ không đếm từ, để thẻ nào xong thanh cũng nhích. Từ mới tính sẵn hai thẻ: xem rồi kiểm tra. */
export const progress = ({ queue, answered }: Lesson): { value: number; max: number } =>
  ({ value: answered, max: answered + queue.reduce((sum, item) => sum + (item.kind === "meet" ? 2 : 1), 0) });

export function levelAfter(level: Level, reply: Answer): Level {
  if (reply === "knew") return Math.max(1, level) as Level;
  return reply === "right" ? (Math.min(3, level + 1) as Level) : 0;
}
