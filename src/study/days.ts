/** Ngày theo giờ trên máy, dạng 2026-12-31. */
export const dayOf = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

// Tính theo UTC để ngày đổi giờ mùa hè (23 hoặc 25 tiếng) không làm lệch.
const before = (day: string) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

/** Số ngày học liền nhau, tới hôm nay hoặc hôm qua. */
export function streak(days: string[], today: string): number {
  const set = new Set(days);
  let day = set.has(today) ? today : before(today);
  let count = 0;
  for (; set.has(day); day = before(day)) count++;
  return count;
}
