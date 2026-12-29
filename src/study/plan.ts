import { dayOf, isDay, shift } from "./days";

/** Lộ trình của một người. Tắt thì vẫn giữ, để máy kia biết là đã tắt và bật lại thì còn nhịp cũ. */
export type Plan = {
  on: boolean;
  /** Số buổi mỗi tuần. */
  sessions: number;
  minutes: Minutes;
  /** Ngày muốn xong, nếu tự đặt. */
  goal: string | null;
  /** Thứ Hai của tuần gần nhất đã trả lời câu hỏi hằng tuần. */
  seen: string;
  /** Lần sửa cuối. Gộp hai máy thì bản sửa sau thắng. */
  at: number;
};
export type Minutes = (typeof MINUTES)[number];
export const MINUTES = [10, 15, 20] as const;
export const SESSIONS = [2, 3, 4, 5, 6, 7] as const;
const FEWEST = SESSIONS[0], EVERY_DAY = 7;

/** Còn lại bao nhiêu thì xong A1. */
export type Left = { words: number; points: number };

/** Mỗi buổi mấy từ, tính cả từ ôn. */
export const wordsIn = (minutes: Minutes): number => (minutes === 20 ? 20 : 10);

/** Sửa kế hoạch. `at` luôn lớn hơn bản đang thấy, nên một máy chạy nhanh giờ không thắng mãi được. */
export function edited(old: Plan | null, change: Partial<Omit<Plan, "at">>, now: Date): Plan {
  const base = old ?? { on: false, sessions: 4, minutes: 15, goal: null, seen: "", at: 0 };
  const starting = change.on === true && !base.on;
  return { ...base, ...(starting && { seen: weekOf(dayOf(now)) }), ...change, at: Math.max(now.getTime(), base.at + 1) };
}

/** Thứ Hai của tuần có ngày này. Tính trên ngày dạng chữ, nên múi giờ và giờ mùa hè không làm lệch. */
export const weekOf = (day: string): string => shift(day, -((new Date(day).getUTCDay() + 6) % 7));

/** Tuần bắt đầu ở `week` học được mấy buổi. Ngày nào đủ 10 từ là một buổi, dù học bằng nút nào. */
export const sessionsIn = (days: string[], week: string): number => new Set(days.filter((day) => day >= week && day <= shift(week, 6))).size;

const ENOUGH_DAYS = 5;
/** Mỗi buổi gặp thêm mấy từ mới. Học được vài buổi rồi thì lấy số thật, nhưng không tin số quá thấp hay quá cao. */
export function paceOf({ minutes }: Pick<Plan, "minutes">, met: number, days: number): number {
  const size = wordsIn(minutes);
  return days < ENOUGH_DAYS ? size / 2 : Math.min(size, Math.max(size * 0.3, met / days));
}

function daysNeeded({ sessions, minutes }: Plan, { words, points }: Left, pace: number): number {
  const lessons = Math.max(Math.ceil(words / pace), points * (minutes === 10 ? 2 : 1)); // buổi 10 phút chỉ đủ chỗ cho ngữ pháp cách buổi
  return (lessons / sessions) * 7;
}

/** Xong A1 khoảng nào. Luôn tính từ hôm nay, nên lỡ buổi thì khoảng này dời đi chứ không có gì dồn lại. null: xong rồi. */
export function forecast(plan: Plan, left: Left, pace: number, today: string): { from: string; to: string } | null {
  const days = daysNeeded(plan, left, pace);
  return days === 0 ? null : { from: shift(today, Math.ceil(days * 0.85)), to: shift(today, Math.ceil(days * 1.25)) };
}

/** more: phải học chừng này buổi mỗi tuần mới kịp. never: học mỗi ngày cũng không kịp. */
export type GoalState = { state: "ok" | "past" | "never" } | { state: "more"; sessions: number };

export function goalOf(plan: Plan, left: Left, pace: number, today: string): GoalState | null {
  const { goal } = plan;
  if (!goal || !forecast(plan, left, pace, today)) return null;
  if (goal < today) return { state: "past" };
  for (let sessions = plan.sessions; sessions <= EVERY_DAY; sessions++) {
    if (forecast({ ...plan, sessions }, left, pace, today)!.to <= goal) return sessions === plan.sessions ? { state: "ok" } : { state: "more", sessions };
  }
  return { state: "never" };
}

/** Câu hỏi đầu tuần: tuần qua mấy buổi, và nếu chưa đủ thì mời giảm còn mấy. null: chưa tới lúc hỏi. */
export function reviewOf(plan: Plan | null, days: string[], today: string): { done: number; fewer: number | null } | null {
  const week = weekOf(today);
  if (!plan?.on || plan.seen >= week) return null;
  const done = sessionsIn(days, shift(week, -7));
  const fewer = Math.max(FEWEST, Math.min(done, plan.sessions - 1));
  return { done, fewer: done < plan.sessions && fewer < plan.sessions ? fewer : null };
}

/** Kế hoạch đọc từ bản sao: mở được hộp không có nghĩa là nội dung đúng khuôn. */
export function isPlan(value: unknown): value is Plan {
  if (typeof value !== "object" || value === null) return false;
  const { on, sessions, minutes, goal, seen, at } = value as Record<string, unknown>;
  return typeof on === "boolean" && SESSIONS.includes(sessions as never) && MINUTES.includes(minutes as never) && (goal === null || isDay(goal)) && isDay(seen)
    && typeof at === "number" && Number.isSafeInteger(at) && at >= 0;
}

/** Khoảng xong, nói bằng tháng. */
export function whenText({ from, to }: { from: string; to: string }): string {
  const month = (day: string) => `tháng ${Number(day.slice(5, 7))}`, year = (day: string) => day.slice(0, 4);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${month(to)}/${year(to)}`;
  return `${month(from)}${year(from) === year(to) ? "" : `/${year(from)}`} đến ${month(to)}/${year(to)}`;
}

/** Như trên, gọn cho một dòng: "8 – 10/2027". */
export function whenShort({ from, to }: { from: string; to: string }): string {
  const month = (day: string) => Number(day.slice(5, 7)), end = `${month(to)}/${to.slice(0, 4)}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return end;
  return `${month(from)}${from.slice(0, 4) === to.slice(0, 4) ? "" : `/${from.slice(0, 4)}`} – ${end}`;
}

/** Ít hơn chừng này lần thì một câu sai đã làm con số nhảy hơn 5 điểm, nên chưa nói. */
export const ENOUGH_RECALLS = 20;
/** Tỉ lệ còn nhớ ở lần gặp lại đầu tiên sau ít nhất 7 ngày. */
export function memoryOf(recalls: Record<string, 0 | 1>): { asked: number; right: number; percent: number | null } {
  const all = Object.values(recalls), right = all.filter((value) => value === 1).length;
  return { asked: all.length, right, percent: all.length < ENOUGH_RECALLS ? null : Math.round((right / all.length) * 100) };
}
