import { type Random, shuffled } from "./random";
import { type States, isDue, isLearning } from "./schedule";

/** Một lần gặp một từ trong bài. */
export type Item = {
  id: string;
  /** learn: tự học. quiz: kiểm tra. */
  kind: "learn" | "quiz";
  /** Chưa gặp bao giờ. */
  fresh: boolean;
  /** Luyện thêm: không đổi lịch ôn. */
  practice: boolean;
  /** Đã quên trong bài này, nên phải qua kiểm tra mới xong. */
  retry: boolean;
};
/** `words`: số từ đã xong. `answered`: số thẻ đã trả lời. */
export type Lesson = { queue: Item[]; answered: number; words: number };

/** Độ nhớ: Mới gặp, Quen mặt, Thân quen, Thuộc lòng. */
export type Level = 0 | 1 | 2 | 3;
export type Answer = "knew" | "forgot" | "right" | "wrong";

/** Từ ôn chiếm tối đa chừng này của bài, để ngày nào cũng có từ mới. */
const DUE_SHARE = 0.7;
const GAP = 3;

/** Chọn từ cho một bài: từ tới hạn, rồi từ mới, thiếu thì lấy từ đã học để luyện. */
export function pickWords(cards: { id: string }[], states: States, now: Date, size: number, random: Random = Math.random): Item[] {
  const ids = cards.map((card) => card.id);
  const met = ids.filter((id) => states[id]);
  const urgency = (id: string) => (isLearning(states[id]!) ? 0 : states[id]!.due); // học dở thì học tiếp trước
  const due = met.filter((id) => isDue(states[id]!, now)).sort((a, b) => urgency(a) - urgency(b));
  const fresh = ids.filter((id) => !states[id]).slice(0, Math.max(size - due.length, size - Math.ceil(size * DUE_SHARE)));
  const review = due.slice(0, size - fresh.length);
  const extra = shuffled(met.filter((id) => !isDue(states[id]!, now)), random).slice(0, size - fresh.length - review.length);
  const kind = () => (random() < 0.5 ? "learn" : "quiz");
  return [
    ...review.map((id): Item => ({ id, kind: kind(), fresh: false, practice: false, retry: false })),
    ...fresh.map((id): Item => ({ id, kind: "learn", fresh: true, practice: false, retry: false })),
    ...extra.map((id): Item => ({ id, kind: kind(), fresh: false, practice: true, retry: false })),
  ];
}

export const begin = (queue: Item[]): Lesson => ({ queue, answered: 0, words: 0 });

/** Từ này xong chưa, sau câu trả lời này? `soon`: lịch ôn còn muốn hỏi lại ngay. */
export const finishes = (item: Item, remembered: boolean, soon: boolean): boolean =>
  remembered && !soon && !(item.retry && item.kind === "learn");

/** Trả lời xong thẻ đầu. Chưa xong thì từ đó chen lại vào sau vài thẻ, ở chỗ ngẫu nhiên. */
export function answer({ queue, answered, words }: Lesson, remembered: boolean, soon: boolean, random: Random = Math.random): Lesson {
  const [item, ...rest] = queue;
  if (!item) return { queue, answered, words };
  if (finishes(item, remembered, soon)) return { queue: rest, answered: answered + 1, words: words + 1 };
  const at = GAP + Math.floor(random() * GAP);
  const again: Item = { ...item, kind: remembered ? "quiz" : "learn", fresh: false, retry: item.retry || !remembered };
  return { queue: [...rest.slice(0, at), again, ...rest.slice(at)], answered: answered + 1, words };
}

/** Đếm thẻ chứ không đếm từ, để thẻ nào xong thanh cũng nhích. Từ mới tính sẵn hai thẻ: học rồi kiểm tra. */
export const progress = ({ queue, answered }: Lesson): { value: number; max: number } =>
  ({ value: answered, max: answered + queue.reduce((sum, item) => sum + (item.fresh ? 2 : 1), 0) });

export function levelAfter(level: Level, reply: Answer): Level {
  if (reply === "knew") return Math.max(1, level) as Level;
  return reply === "right" ? (Math.min(3, level + 1) as Level) : 0;
}
