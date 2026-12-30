// Câu hỏi mỗi ngày (docs/protocol.md, "Câu hỏi mỗi ngày"). Thuần logic: chọn câu, kiểm câu trả lời, và nên nhắc gì. Không đụng mạng.
import { type Bytes, hkdf } from "../crypto/encoding";
import { cleanChars, isPlainObject } from "../jobs/frame";
import { dayNumber, shiftDay, utcDay } from "./day";
import { SETS } from "./questions";

export const MAX_ANSWER = 300;

/** `q`: mã câu hỏi người trả lời đã thấy. Hai máy chạy hai bản app thì có thể lệch nhau. */
export type Answer = { q: string; text: string };
/** `broken`: có bản mã mà không mở được. `locked`: người kia đã trả lời, chờ mình. */
export type DailyDay = { day: string; mine: Answer | "broken" | null; theirs: Answer | "broken" | null; locked: boolean };
/** `skew`: giờ server trừ giờ máy. Ngày tính theo giờ server, kẻo đồng hồ máy sai thì ra câu khác với người kia. */
export type Daily = { skew: number; days: Record<string, DailyDay> };

export const cleanAnswer = (text: string): string => cleanChars(text).trim();

/** Dữ liệu từ máy người kia: đúng hai khóa, đúng kiểu, đúng cỡ, không thì bỏ cả. */
export function parseAnswer(value: unknown): Answer | null {
  if (!isPlainObject(value) || Object.keys(value).length !== 2) return null;
  const { q, text } = value;
  if (typeof q !== "string" || !/^[a-z0-9]{1,8}$/.test(q) || typeof text !== "string" || text.length > MAX_ANSWER) return null;
  const clean = cleanAnswer(text);
  return clean && clean.length <= MAX_ANSWER ? { q, text: clean } : null;
}

/**
 * Mã câu hỏi của một ngày. Trộn bằng khóa cặp: bộ câu nằm trong mã nguồn, nên nếu chọn theo ngày thì ai cũng tính ra hôm nay hỏi gì.
 * Mỗi vòng đi hết cả bộ rồi mới lặp.
 */
export async function questionFor(key: Bytes, day: string, sets = SETS): Promise<string> {
  const { ids } = sets.findLast((s) => s.from <= day) ?? sets[0]!;
  const n = dayNumber(day), round = Math.floor(n / ids.length);
  const ranked = await Promise.all(ids.map(async (id) => ({ id, rank: [...(await hkdf(key, `seelennah/daily-order/v1:${round}:${id}`, 16))].map((b) => b.toString(16).padStart(2, "0")).join("") })));
  ranked.sort((a, b) => (a.rank < b.rank ? -1 : 1));
  return ranked[n % ids.length]!.id;
}

/** `ask`: chưa ai trả lời. `locked`: người ấy trả lời rồi. `open`: đủ hai câu mà máy này chưa xem. */
export type Nudge = { kind: "ask" | "locked" | "open"; day: string };

export const todayOf = (daily: Daily, now: number): string => utcDay(now + daily.skew);

/** Việc nên làm lúc này, nếu có. Câu hôm qua người ấy đang chờ thì đi trước, vì hết hôm nay là đóng. */
export function nudgeOf(daily: Daily, now: number, seen: readonly string[]): Nudge | null {
  const today = todayOf(daily, now), yesterday = shiftDay(today, -1);
  if (daily.days[yesterday]?.locked) return { kind: "locked", day: yesterday };
  for (const day of [today, yesterday]) {
    const d = daily.days[day];
    if (d?.mine && d.theirs && !seen.includes(day)) return { kind: "open", day };
  }
  const d = daily.days[today];
  return d?.mine ? null : { kind: d?.locked ? "locked" : "ask", day: today };
}
