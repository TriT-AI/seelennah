import { isPlainObject } from "../jobs/frame";
import { isDay } from "../study/days";
import { localDay } from "./jobsList";

/** Ngày yêu, đi trong bản mã `profile` (docs/protocol.md). `day` rỗng là đã bỏ; `t` là lúc đặt, để hai máy cùng lấy bản mới nhất. */
export type Love = { day: string; t: number };

const DAY_MS = 86_400_000;
export const FIRST_DAY = "1950-01-01";
export const lastDay = (now: Date): string => localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

/** Dữ liệu từ máy người kia: sai một chỗ thì bỏ cả. `t` ở tương lai xa sẽ khóa giá trị mãi mãi nên cũng bỏ. */
export function parseLove(value: unknown, now: Date): Love | null {
  if (!isPlainObject(value) || Object.keys(value).length !== 2) return null;
  const { day, t } = value;
  if (typeof t !== "number" || !Number.isSafeInteger(t) || t < 0 || t > now.getTime() + DAY_MS) return null;
  if (day === "") return { day, t };
  return isDay(day) && day >= FIRST_DAY && day <= lastDay(now) ? { day, t } : null;
}

/** Bản mới hơn thắng. Bằng giờ thì so chữ, để hai máy luôn ra cùng kết quả. */
export function newerLove(a: Love | null, b: Love | null): Love | null {
  if (!a || !b) return a ?? b;
  return b.t > a.t || (b.t === a.t && b.day > a.day) ? b : a;
}

/** Ngày bắt đầu là ngày 1. */
export const daysTogether = (day: string, today: string): number => Math.round((Date.parse(today) - Date.parse(day)) / DAY_MS) + 1;

/** `null`: chưa đặt, hoặc ngày đó chưa tới. */
export function loveText(love: Love | null, now: Date): string | null {
  if (!love?.day) return null;
  const today = localDay(now), n = daysTogether(love.day, today);
  if (n < 1) return null;
  const years = Number(today.slice(0, 4)) - Number(love.day.slice(0, 4));
  const leapDay = love.day.endsWith("-02-29") && !isDay(`${today.slice(0, 4)}-02-29`);
  if (years > 0 && today.slice(4) === (leapDay ? "-02-28" : love.day.slice(4))) return `Tròn ${years} năm`;
  if (n % 100 === 0 && n <= 1000) return `Tròn ${n.toLocaleString("vi-VN")} ngày`;
  return `${n.toLocaleString("vi-VN")} ngày`;
}
