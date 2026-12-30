import { DAY_GOAL, dayOf, isDay, shift } from "./days";
import type { Level } from "./lesson";
import type { CardState, States } from "./schedule";
import { type Plan, isPlan } from "./plan";
import { CLOSE_LESSONS, type Skill, type Skills, TOP } from "./skill";

/** Phần tiến độ được sao lên server. */
export type Progress = {
  cards: States;
  levels: Record<string, Level>;
  /** Những ngày đã học đủ. */
  days: string[];
  /** Các từ đã xong trong ngày học mới nhất. */
  today: { day: string; words: string[] };
  /** Những ngày trước đó còn học dở: máy kia có thể giữ nửa còn lại, hoặc đồng hồ vừa lùi về ngày ấy (bay về phía tây). */
  earlier: Record<string, string[]>;
  /** Các điểm ngữ pháp đã gặp. */
  grammar: Skills;
  /** Lộ trình. null: chưa bật bao giờ. */
  plan: Plan | null;
  /** Kết quả kiểm tra, theo mã chủ đề. */
  checks: Record<string, CheckResult>;
  /** Lần gặp lại đầu tiên sau ít nhất 7 ngày: "<ngày> <mã>", 1 là còn nhớ. */
  recalls: Recalls;
};
/** Lần kiểm tra gần nhất. `n`: đã làm mấy lần. */
export type CheckResult = { right: number; total: number; n: number; at: number };
export type Recalls = Record<string, 0 | 1>;
export type SlotName = "days" | "grammar" | "plan" | `lesson:${string}`;

export const emptyProgress = (): Progress => ({ cards: {}, levels: {}, days: [], today: { day: "", words: [] }, earlier: {}, grammar: {}, plan: null, checks: {}, recalls: {} });

/** Một từ, xếp gọn: ghi tên trường cho từng từ thì ô lớn gấp hơn hai lần. Đổi thứ tự là phải tăng VERSION. */
type Row = [
  id: string, level: Level | null, stability: number, difficulty: number, scheduledDays: number, reps: number,
  lapses: number, learningSteps: number, state: CardState["state"], due: number, last: number,
];
const VERSION = 1;
/** Một điểm ngữ pháp. Lịch ôn là một `Row` không có mã và độ nhớ. */
type PointRow = [id: string, stage: Skill["stage"], hits: Skill["hits"], lessons: number, n: number, last: number, card: number[] | null];
type CheckRow = [lesson: string, right: number, total: number, n: number, at: number];
type Slot = { v: typeof VERSION; name: "plan"; plan: Plan | null; checks: CheckRow[]; recalls: [string, 0 | 1][] } | { v: typeof VERSION; name: "grammar"; points: PointRow[] } | { v: typeof VERSION; name: `lesson:${string}`; cards: Row[] } | { v: typeof VERSION; name: "days"; days: string[]; today: Progress["today"]; /** Vắng khi không có, để ô y hệt ô của app cũ. */ earlier?: [day: string, words: string[]][] };

/** Ô chỉ chứa 32.000 byte: giữ hơn năm năm ngày học, và số từ hôm nay đủ để biết đã xong bài. */
const MAX_DAYS = 2000;
const MAX_WORDS = 50;
const EARLIER_DAYS = 14;
export const MAX_RECALLS = 400;

type Numbers = Row extends [string, Level | null, ...infer Rest] ? Rest : never;
const numbersOf = (card: CardState): Numbers =>
  [card.stability, card.difficulty, card.scheduled_days, card.reps, card.lapses, card.learning_steps, card.state, card.due, card.last];
const cardOf = ([stability, difficulty, scheduled_days, reps, lapses, learning_steps, state, due, last]: Numbers): CardState =>
  ({ stability, difficulty, scheduled_days, reps, lapses, learning_steps, state, due, last });
const rowOf = (id: string, card: CardState, level: Level | undefined): Row => [id, level ?? null, ...numbersOf(card)];
const pointRowOf = (id: string, { stage, hits, lessons, n, last, card }: Skill): PointRow => [id, stage, hits, lessons, n, last, card ? numbersOf(card) : null];

const sorted = (values: Iterable<string>): string[] => [...new Set(values)].sort();

/**
 * Gộp tiến độ của hai máy. Đổi thứ tự hay gộp lại nhiều lần đều ra một kết quả, nên hai máy ghi xen kẽ thế nào cũng hội tụ,
 * và server trả bản cũ thì gộp vào không kéo lùi được gì.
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
  const grammar: Skills = {};
  for (const id of sorted([...Object.keys(a.grammar), ...Object.keys(b.grammar)])) grammar[id] = further(id, a.grammar[id], b.grammar[id]);
  return { cards, levels, ...mergeDays(a, b), grammar, plan: laterPlan(a.plan, b.plan), checks: mergeChecks(a.checks, b.checks), recalls: mergeRecalls(a.recalls, b.recalls) };
}

const planOf = ({ on, sessions, minutes, goal, seen, at }: Plan): Plan => ({ on, sessions, minutes, goal, seen, at });

function laterPlan(a: Plan | null, b: Plan | null): Plan | null {
  if (!a || !b) return a ?? b;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  return JSON.stringify(planOf(a)) >= JSON.stringify(planOf(b)) ? a : b;
}

const checkRowOf = (id: string, { right, total, n, at }: CheckResult): CheckRow => [id, right, total, n, at];

function mergeChecks(a: Progress["checks"], b: Progress["checks"]): Progress["checks"] {
  const merged: Progress["checks"] = {};
  for (const id of sorted([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[id], y = b[id];
    merged[id] = !x || !y ? (x ?? y)! : x.n !== y.n ? (x.n > y.n ? x : y) : x.at !== y.at ? (x.at > y.at ? x : y) : x.right >= y.right ? x : y;
  }
  return merged;
}

/** Khóa bắt đầu bằng ngày, nên xếp theo chữ là xếp theo thời gian. Hai máy ghi khác nhau thì tính là quên. */
function mergeRecalls(a: Recalls, b: Recalls): Recalls {
  const newest = sorted([...Object.keys(a), ...Object.keys(b)]).slice(-MAX_RECALLS);
  return Object.fromEntries(newest.map((key) => [key, Math.min(a[key] ?? 1, b[key] ?? 1) as 0 | 1]));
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

/** Điểm ngữ pháp: bên trả lời nhiều câu hơn thắng, cùng lý do với từ. */
function further(id: string, x: Skill | undefined, y: Skill | undefined): Skill {
  if (!x || !y) return (x ?? y)!;
  if (x.n !== y.n) return x.n > y.n ? x : y;
  if (x.last !== y.last) return x.last > y.last ? x : y;
  return JSON.stringify(pointRowOf(id, x)) >= JSON.stringify(pointRowOf(id, y)) ? x : y;
}

type Days = Pick<Progress, "days" | "today" | "earlier">;

/** Ngày nào đủ từ thì vào `days` và thôi giữ từ của ngày đó. Ngày mới nhất luôn nằm ở `today`, để app cũ vẫn đọc được. */
export function mergeDays(a: Days, b: Days): Days {
  const words = new Map<string, Set<string>>();
  for (const [day, list] of [a, b].flatMap(({ today, earlier }) => [[today.day, today.words] as const, ...Object.entries(earlier)])) {
    const old = words.get(day) ?? new Set();
    for (const id of list) old.add(id);
    words.set(day, old);
  }
  const latest = [...words.keys()].sort().at(-1)!;
  const days = sorted([...a.days, ...b.days, ...[...words].filter(([, ids]) => ids.size >= DAY_GOAL).map(([day]) => day)]);
  const unfinished = [...words.keys()].sort().filter((day) => day !== "" && day !== latest && words.get(day)!.size > 0 && !days.includes(day) && day > shift(latest, -EARLIER_DAYS));
  return { days, today: { day: latest, words: sorted(words.get(latest)!) }, earlier: Object.fromEntries(unfinished.map((day) => [day, sorted(words.get(day)!)])) };
}

/** Chia tiến độ theo ô. Từ không thuộc chủ đề nào của app này (thẻ đã gỡ) thì ở lại trên máy. */
export function splitProgress(progress: Progress, lessonOf: (id: string) => string | undefined): Map<SlotName, Progress> {
  const parts = new Map<SlotName, Progress>();
  if (progress.days.length > 0 || progress.today.words.length > 0) parts.set("days", { ...emptyProgress(), days: progress.days, today: progress.today, earlier: progress.earlier });
  if (Object.keys(progress.grammar).length > 0) parts.set("grammar", { ...emptyProgress(), grammar: progress.grammar });
  const { plan, checks, recalls } = progress;
  if (plan || Object.keys(checks).length > 0 || Object.keys(recalls).length > 0) parts.set("plan", { ...emptyProgress(), plan, checks, recalls });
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
export function encodeSlot(name: SlotName, { cards, levels, days, today, earlier, grammar, plan, checks, recalls }: Progress): Slot {
  if (name === "plan") return {
    v: VERSION, name, plan: plan && planOf(plan), checks: Object.keys(checks).sort().map((id) => checkRowOf(id, checks[id]!)),
    recalls: Object.keys(recalls).sort().slice(-MAX_RECALLS).map((key) => [key, recalls[key]!]),
  };
  if (name === "days") {
    const before = Object.keys(earlier).sort().map((day): [string, string[]] => [day, sorted(earlier[day]!)]);
    return { v: VERSION, name, days: sorted(days).slice(-MAX_DAYS), today: { day: today.day, words: sorted(today.words).slice(0, MAX_WORDS) }, ...(before.length > 0 && { earlier: before }) };
  }
  if (name === "grammar") return { v: VERSION, name, points: Object.keys(grammar).sort().map((id) => pointRowOf(id, grammar[id]!)) };
  return { v: VERSION, name, cards: Object.keys(cards).sort().map((id) => rowOf(id, cards[id]!, levels[id])) };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && /^[\w-]{1,80}$/.test(value) && value !== "__proto__";
const isLevel = (value: unknown): value is Level => value === 0 || value === 1 || value === 2 || value === 3;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

function isNumbers(value: unknown): value is Numbers {
  return Array.isArray(value) && value.length === 9 && value.every(isCount) && Number.isInteger(value[3]) && isLevel(value[6]);
}

function isRow(value: unknown): value is Row {
  if (!Array.isArray(value)) return false;
  const [id, level, ...numbers] = value as unknown[];
  return isId(id) && (level === null || isLevel(level)) && isNumbers(numbers);
}

function isPointRow(value: unknown): value is PointRow {
  if (!Array.isArray(value) || value.length !== 7) return false;
  const [id, stage, hits, lessons, n, last, card] = value as unknown[];
  const whole = (x: unknown, from: number, to: number) => Number.isInteger(x) && (x as number) >= from && (x as number) <= to;
  return isId(id) && whole(stage, 1, TOP) && whole(hits, 0, 1) && whole(lessons, 0, CLOSE_LESSONS) && whole(n, 1, Number.MAX_SAFE_INTEGER) && isCount(last)
    && (card === null || isNumbers(card));
}

const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

function isCheckRow(value: unknown): value is CheckRow {
  if (!Array.isArray(value) || value.length !== 5) return false;
  const [id, right, total, n, at] = value as unknown[];
  return isId(id) && isTime(right) && isTime(total) && right <= total && total >= 1 && total <= 100 && isTime(n) && n >= 1 && isTime(at);
}

function isRecall(value: unknown): value is [string, 0 | 1] {
  if (!Array.isArray(value) || value.length !== 2 || typeof value[0] !== "string" || (value[1] !== 0 && value[1] !== 1)) return false;
  const [day, id, ...more] = value[0].split(" ");
  return isDay(day) && isId(id) && more.length === 0;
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
    for (const row of Array.isArray(value.earlier) ? (value.earlier as unknown[]) : []) {
      if (!Array.isArray(row)) continue;
      const [day, words] = row as unknown[];
      if (isDay(day) && day <= tomorrow && Array.isArray(words)) progress.earlier[day] = sorted(words.filter(isId));
    }
    return progress;
  }
  if (value.name === "grammar") {
    if (!Array.isArray(value.points)) return null;
    for (const [id, stage, hits, lessons, n, last, card] of value.points.filter(isPointRow)) {
      progress.grammar[id] = { stage, hits, lessons, n, last, ...(card && { card: cardOf(card as Numbers) }) };
    }
    return progress;
  }
  if (value.name === "plan") {
    if (!Array.isArray(value.checks) || !Array.isArray(value.recalls)) return null;
    if (isPlan(value.plan)) progress.plan = planOf(value.plan);
    for (const [id, right, total, n, at] of value.checks.filter(isCheckRow)) progress.checks[id] = { right, total, n, at };
    progress.recalls = Object.fromEntries(value.recalls.filter(isRecall));
    return progress;
  }
  if (!value.name.startsWith("lesson:")) return "newer"; // loại ô app này chưa biết
  if (!Array.isArray(value.cards)) return null;
  for (const row of value.cards.filter(isRow)) {
    const [id, level, ...numbers] = row;
    progress.cards[id] = cardOf(numbers);
    if (level !== null) progress.levels[id] = level;
  }
  return progress;
}
