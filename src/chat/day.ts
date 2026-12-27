// Ngày của câu hỏi mỗi ngày: ngày UTC, để hai người ở hai múi giờ vẫn đổi câu cùng một khoảnh khắc.
const DAY_MS = 86_400_000;

export const utcDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const shiftDay = (day: string, by: number): string => utcDay(Date.parse(day) + by * DAY_MS);
/** Ngày thứ mấy kể từ 1970. */
export const dayNumber = (day: string): number => Math.floor(Date.parse(day) / DAY_MS);
