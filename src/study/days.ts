/** Ngày học đổi lúc 4 giờ sáng. Đổi lúc nửa đêm thì bài học khuya rơi sang hôm sau, hôm nay trống và chuỗi đứt. */
export const DAY_START = 4;
export const DAY_GOAL = 10; // xong chừng này từ thì tính là một ngày có học

/** Ngày học theo giờ trên máy, dạng 2026-12-31. */
export function dayOf(date: Date): string {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (date.getHours() < DAY_START ? 1 : 0));
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

const DAY_MS = 86_400_000;
// Tính theo UTC để ngày đổi giờ mùa hè (23 hoặc 25 tiếng) không làm lệch.
export const shift = (day: string, by: number) => new Date(Date.parse(day) + by * DAY_MS).toISOString().slice(0, 10);

/** Một chuỗi ngày học liền nhau: ngày đầu và ngày cuối. So sánh được như chữ, vì viết năm trước. */
export type Run = { from: string; to: string };

/** Chuỗi đang giữ, tới hôm nay hoặc hôm qua. */
export function runOf(days: string[], today: string): Run | null {
  const set = new Set(days);
  const to = set.has(today) ? today : shift(today, -1);
  if (!set.has(to)) return null;
  let from = to;
  while (set.has(shift(from, -1))) from = shift(from, -1);
  return { from, to };
}

export const lengthOf = (run: Run | null): number => (run ? Math.round((Date.parse(run.to) - Date.parse(run.from)) / DAY_MS) + 1 : 0);
export const covers = (run: Run | null, day: string): boolean => run !== null && run.from <= day && day <= run.to;

/** Nối hai đoạn của cùng một người. Rời nhau thì đoạn sau mới là chuỗi hiện tại. */
export function joinRuns(a: Run | null, b: Run | null): Run | null {
  if (!a || !b) return a ?? b;
  const [first, last] = a.to <= b.to ? [a, b] : [b, a];
  if (shift(first.to, 1) < last.from) return last;
  return { from: first.from < last.from ? first.from : last.from, to: last.to };
}

/** Số ngày liền nhau cả hai cùng học. Mỗi bên chỉ cho biết chuỗi hiện tại, nên phần chung là đoạn giao nhau. */
export function sharedStreak(a: Run | null, b: Run | null, today: string): number {
  if (!a || !b) return 0;
  const both = { from: a.from > b.from ? a.from : b.from, to: a.to < b.to ? a.to : b.to };
  if (both.from > both.to || both.to < shift(today, -1)) return 0;
  return lengthOf(both);
}

export const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && value.length === 10 && !Number.isNaN(Date.parse(value)) && shift(value, 0) === value;

/** Đọc chuỗi nhận từ ngoài. Không tin: sai dạng, ngày ngược, hay quá ngày mai thì bỏ. */
export function parseRun(value: unknown, today: string): Run | null {
  const { from, to } = (value ?? {}) as { from?: unknown; to?: unknown };
  return isDay(from) && isDay(to) && from <= to && to <= shift(today, 1) ? { from, to } : null;
}
