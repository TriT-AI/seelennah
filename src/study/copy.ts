import { DAY_GOAL, dayOf, isDay } from "./days";
import type { Level } from "./lesson";
import type { CardState, States } from "./schedule";

/** Phần tiến độ được sao lên server. */
export type Progress = {
  cards: States;
  levels: Record<string, Level>;
  /** Những ngày đã học đủ. */
  days: string[];
  /** Các từ đã xong hôm nay. */
  today: { day: string; words: string[] };
};
export type SlotName = "days" | `lesson:${string}`;

export const emptyProgress = (): Progress => ({ cards: {}, levels: {}, days: [], today: { day: "", words: [] } });

/** Một từ, xếp gọn: ghi tên trường cho từng từ thì ô lớn gấp hơn hai lần. Đổi thứ tự là phải tăng VERSION. */
type Row = [
  id: string, level: Level | null, stability: number, difficulty: number, scheduledDays: number, reps: number,
  lapses: number, learningSteps: number, state: CardState["state"], due: number, last: number,
];
const VERSION = 1;
type Slot = { v: typeof VERSION; name: `lesson:${string}`; cards: Row[] } | { v: typeof VERSION; name: "days"; days: string[]; today: Progress["today"] };

/** Ô chỉ chứa 32.000 byte: giữ hơn năm năm ngày học, và số từ hôm nay đủ để biết đã xong bài. */
const MAX_DAYS = 2000;
const MAX_WORDS = 50;

const rowOf = (id: string, card: CardState, level: Level | undefined): Row =>
  [id, level ?? null, card.stability, card.difficulty, card.scheduled_days, card.reps, card.lapses, card.learning_steps, card.state, card.due, card.last];

const sorted = (values: Iterable<string>): string[] => [...new Set(values)].sort();

/**
 * Gộp tiến độ của hai máy. Đổi thứ tự hay gộp lại nhiều lần đều ra một kết quả, nên hai máy ghi xen kẽ thế nào cũng hội tụ,
 * và server trả bản cũ thì gộp vào không kéo lùi được gì. Một ngoại lệ: chỉ nhớ các từ của ngày gần nhất, nên hai máy mỗi bên
 * học nửa ngày mà tới hôm sau mới gộp thì ngày đó có thể không được tính.
 *
 * Từ nào ôn nhiều lần hơn thì thắng, không phải từ nào ôn gần đây hơn: máy mới chưa kéo xong mà học lại một từ đã thuộc
 * thì một lần học không được xóa cả lịch sử dài.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const cards: States = {}, levels: Progress["levels"] = {};
  for (const id of sorted([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const winner = !b.cards[id] || (a.cards[id] && beats(id, a, b)) ? a : b;
    cards[id] = winner.cards[id]!;
    const level = winner.levels[id];
    if (level !== undefined) levels[id] = level;
  }
  const today = mergeToday(a.today, b.today);
  const days = sorted([...a.days, ...b.days, ...(today.words.length >= DAY_GOAL ? [today.day] : [])]);
  return { cards, levels, days, today };
}

function beats(id: string, a: Progress, b: Progress): boolean {
  const x = a.cards[id]!, y = b.cards[id]!;
  if (x.reps !== y.reps) return x.reps > y.reps;
  if (x.last !== y.last) return x.last > y.last;
  const levelX = a.levels[id] ?? -1, levelY = b.levels[id] ?? -1;
  if (levelX !== levelY) return levelX > levelY;
  // Khác nhau mà không biết ai đúng: chọn sao cho hai máy cùng chọn một bản.
  return JSON.stringify(rowOf(id, x, undefined)) >= JSON.stringify(rowOf(id, y, undefined));
}

function mergeToday(a: Progress["today"], b: Progress["today"]): Progress["today"] {
  if (a.day !== b.day) return a.day > b.day ? { day: a.day, words: sorted(a.words) } : { day: b.day, words: sorted(b.words) };
  return { day: a.day, words: sorted([...a.words, ...b.words]) };
}

/** Chia tiến độ theo ô. Từ không thuộc chủ đề nào của app này (thẻ đã gỡ) thì ở lại trên máy. */
export function splitProgress(progress: Progress, lessonOf: (id: string) => string | undefined): Map<SlotName, Progress> {
  const parts = new Map<SlotName, Progress>();
  if (progress.days.length > 0 || progress.today.words.length > 0) parts.set("days", { ...emptyProgress(), days: progress.days, today: progress.today });
  for (const [id, card] of Object.entries(progress.cards)) {
    const lesson = lessonOf(id);
    if (lesson === undefined) continue;
    const name: SlotName = `lesson:${lesson}`;
    const part = parts.get(name) ?? emptyProgress();
    part.cards[id] = card;
    const level = progress.levels[id];
    if (level !== undefined) part.levels[id] = level;
    parts.set(name, part);
  }
  return parts;
}

/** Nội dung một ô. Cùng tiến độ thì cùng JSON, để biết có cần ghi lại không. */
export function encodeSlot(name: SlotName, { cards, levels, days, today }: Progress): Slot {
  if (name === "days") return { v: VERSION, name, days: sorted(days).slice(-MAX_DAYS), today: { day: today.day, words: sorted(today.words).slice(0, MAX_WORDS) } };
  return { v: VERSION, name, cards: Object.keys(cards).sort().map((id) => rowOf(id, cards[id]!, levels[id])) };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,80}$/.test(value) && value !== "__proto__";
const isLevel = (value: unknown): value is Level => value === 0 || value === 1 || value === 2 || value === 3;

function isRow(value: unknown): value is Row {
  if (!Array.isArray(value) || value.length !== 11) return false;
  const [id, level, ...numbers] = value as unknown[];
  const [, , , reps, , , state] = numbers;
  return isId(id) && (level === null || isLevel(level)) && numbers.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)
    && Number.isInteger(reps) && isLevel(state);
}

/**
 * Đọc nội dung một ô. Mở được hộp chỉ chứng minh hộp do khóa của mình tạo ra, không chứng minh nội dung đúng khuôn
 * (bản app lỗi, máy sai giờ), nên vẫn kiểm. Hàng hỏng thì bỏ riêng hàng đó.
 * "newer": do app mới hơn ghi, máy này không hiểu nên không được ghi đè. null: sai khuôn.
 */
export function decodeSlot(value: unknown, now: Date): Progress | "newer" | null {
  if (!isObject(value) || typeof value.v !== "number") return null;
  if (value.v > VERSION) return "newer";
  if (value.v !== VERSION || typeof value.name !== "string") return null;
  const progress = emptyProgress();
  if (value.name === "days") {
    if (!Array.isArray(value.days) || !isObject(value.today) || !Array.isArray(value.today.words)) return null;
    // Ngày ở tương lai vẫn giữ: có khi chính máy này chạy chậm giờ, bỏ rồi ghi lại là xóa ngày học thật. Chuỗi ngày chỉ tính tới hôm nay.
    // Riêng "hôm nay" thì bỏ: một máy sai giờ sẽ thắng mãi, và các từ vừa học không được đếm nữa.
    progress.days = sorted(value.days.filter(isDay));
    const tomorrow = dayOf(new Date(now.getTime() + 86_400_000));
    if (isDay(value.today.day) && value.today.day <= tomorrow) progress.today = { day: value.today.day, words: sorted(value.today.words.filter(isId)) };
    return progress;
  }
  if (!value.name.startsWith("lesson:")) return "newer"; // loại ô app này chưa biết
  if (!Array.isArray(value.cards)) return null;
  for (const row of value.cards.filter(isRow)) {
    const [id, level, stability, difficulty, scheduled_days, reps, lapses, learning_steps, state, due, last] = row;
    progress.cards[id] = { stability, difficulty, scheduled_days, reps, lapses, learning_steps, state, due, last };
    if (level !== null) progress.levels[id] = level;
  }
  return progress;
}
