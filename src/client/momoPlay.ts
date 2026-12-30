import type { MomoMood } from "./Momo";
import type { Clip } from "./sounds";

/**
 * Momo phản ứng thế nào khi được chạm. Không đụng giao diện, để thử được cả nghìn cú chạm trong test.
 * Cư xử như mèo thật: thích được vuốt má và mặt, ghét nhất bị chạm đuôi, khó chịu thì quật đuôi rồi quay đi (Ellis và cộng sự, 2015).
 */
export type Spot = "head" | "nose" | "berry" | "tummy" | "feet" | "tail";
/** Một phản ứng. `say`: chữ trong bóng nói. `rate`: tiếng cao hay trầm hơn bản thu bao nhiêu lần. */
export type Act = { mood: MomoMood; ms: number; say?: string; sound?: Clip; rate?: number; /** Từ tiếng Đức Momo khoe. */ word?: Word };
export type Word = { text: string; meaning: string };
export type Temper = {
  /** Đang bực chừng nào, lúc `at`. Nguội dần theo thời gian. */
  heat: number; at: number;
  /** Đang dỗi: từ lúc nào tới lúc nào. null: không dỗi. */
  sulk: { from: number; until: number } | null;
  /** Phản ứng vừa rồi, để không lặp lại ngay. */
  last: Act | null;
};
export type Touch = { spot: Spot; now: number; /** Đang ngủ thì cú chạm đầu là đánh thức. */ asleep?: boolean; /** Vài từ người học đã gặp. */ words?: readonly Word[] };

export const calm = (): Temper => ({ heat: 0, at: 0, sulk: null, last: null });

const HEAT: Record<Spot, number> = { head: 0.8, nose: 1, berry: 1, tummy: 1.3, feet: 1, tail: 2.2 };
const COOL = 0.45; // mỗi giây nguội chừng này: chạm thong thả hai giây một lần thì không bao giờ bực
export const CROSS = 5, FED_UP = 8.5; // bực, rồi dỗi
const SULK_MS = 9000, HUFF_MS = 2000, SULK_MAX = 15_000;
const RARE = 14; // cứ chừng này cú chạm thì có một điều bất ngờ

const PLAY: Record<Spot, readonly Act[]> = {
  head: [
    { mood: "pet", ms: 1600, say: "Meo~", sound: "soft" },
    { mood: "wink", ms: 1400, say: "Hihi", sound: "small" },
    { mood: "lean", ms: 1700, say: "Nữa đi", sound: "sweet" },
    { mood: "pet", ms: 1600, sound: "trill" },
  ],
  nose: [
    { mood: "sneeze", ms: 1300, say: "Hắt xì!", sound: "shake" },
    { mood: "blep", ms: 1600, say: "Lêu lêu", sound: "mew", rate: 1.12 },
    { mood: "wink", ms: 1300, say: "Bíp!", sound: "call", rate: 1.1 },
  ],
  berry: [
    { mood: "guard", ms: 1600, say: "Dâu của Momo!", sound: "call" },
    { mood: "munch", ms: 2100, say: "Măm măm" },
    { mood: "guard", ms: 1600, say: "Không cho đâu", sound: "small", rate: 0.9 },
  ],
  tummy: [
    { mood: "giggle", ms: 1400, say: "Nhột!", sound: "trill", rate: 1.1 },
    { mood: "hop", ms: 1200, say: "Hấp!", sound: "mew" },
    { mood: "giggle", ms: 1400, sound: "small", rate: 1.12 },
  ],
  feet: [
    { mood: "hop", ms: 1200, say: "Đập tay nè", sound: "call", rate: 1.06 },
    { mood: "giggle", ms: 1400, say: "Đệm thịt đó", sound: "small" },
    { mood: "blep", ms: 1500, sound: "mew" },
  ],
  tail: [
    { mood: "swish", ms: 1500, say: "Ê, đuôi mà!", sound: "call", rate: 0.84 },
    { mood: "swish", ms: 1500, say: "Đừng kéo", sound: "long", rate: 0.94 },
  ],
};
const CROSS_ACTS: readonly Act[] = [
  { mood: "frown", ms: 1700, say: "Từ từ thôi", sound: "call", rate: 0.8 },
  { mood: "frown", ms: 1700, say: "Ơ kìa…", sound: "long", rate: 0.88 },
  { mood: "frown", ms: 1700, say: "Chọc hoài", sound: "small", rate: 0.76 },
];
const TWIRL: Act = { mood: "twirl", ms: 1500, say: "Xoay nè!", sound: "trill", rate: 1.06 };
const WAKE: readonly Act[] = [
  { mood: "yawn", ms: 2000, say: "Oáp…", sound: "long", rate: 1.08 },
  { mood: "yawn", ms: 2000, say: "Năm phút nữa…", sound: "sweet", rate: 0.9 },
];
export const PURR: Act = { mood: "purr", ms: 1100 };
const FORGIVEN: Act = { mood: "purr", ms: 1800, say: "Thôi, tha đó", sound: "sweet" };
const HUFFS: readonly Act[] = [{ mood: "sulk", ms: 0, say: "Hừ!", sound: "small", rate: 0.72 }, { mood: "sulk", ms: 0, say: "Không chơi nữa", sound: "call", rate: 0.74 }];
const OVER: Act = { mood: "wink", ms: 1500, say: "Hết dỗi rồi" };

type Random = () => number;
const same = (a: Act, b: Act | null) => a.mood === b?.mood && a.say === b.say && a.sound === b.sound;
/** Bốc một cái, trừ cái vừa làm. */
function pick(from: readonly Act[], last: Act | null, random: Random): Act {
  const others = from.filter((act) => !same(act, last));
  const pool = others.length > 0 ? others : from;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
}

/** Chạm ở (x, y), tính theo phần của khung hình: 0 là mép trái/trên, 1 là mép phải/dưới. */
export function spotAt(x: number, y: number): Spot {
  if (x < 0.31 && y > 0.57) return "tail";
  if (y > 0.8) return "feet";
  if (x > 0.56 && x < 0.77 && y > 0.465 && y < 0.63) return "berry";
  if (Math.hypot(x - 0.616, (y - 0.42) * 1.3) < 0.075) return "nose";
  return y < 0.57 ? "head" : "tummy";
}

const heatAt = ({ heat, at }: Temper, now: number) => Math.max(0, heat - (Math.max(0, now - at) / 1000) * COOL);
export const sulking = ({ sulk }: Temper, now: number): boolean => sulk !== null && now < sulk.until;

/** Một cú chạm. */
export function touched(before: Temper, { spot, now, asleep = false, words = [] }: Touch, random: Random = Math.random): { temper: Temper; act: Act } {
  const done = (act: Act, rest: Partial<Temper> = {}) => ({ temper: { ...before, at: now, last: act, ...rest }, act });
  if (sulking(before, now)) {
    // Chọc tiếp thì dỗi lâu hơn một chút, nhưng có trần: không bao giờ phạt người chơi mãi.
    const { from, until } = before.sulk!;
    const sulk = { from, until: Math.max(until, Math.min(now + HUFF_MS + 1500, from + SULK_MAX)) };
    return done({ ...pick(HUFFS, before.last, random), ms: sulk.until - now }, { sulk });
  }
  if (asleep) return done(pick(WAKE, before.last, random), { heat: 0, sulk: null });
  const heat = heatAt(before, now) + HEAT[spot];
  if (heat >= FED_UP) return done({ mood: "sulk", ms: SULK_MS, say: "Dỗi rồi!", sound: "long", rate: 0.8 }, { heat: 0, sulk: { from: now, until: now + SULK_MS } });
  const rest = { heat, sulk: null };
  if (heat >= CROSS) return done(pick(CROSS_ACTS, before.last, random), rest);
  if (spot !== "tail" && !same(TWIRL, before.last) && !before.last?.word && random() < 1 / RARE) {
    const word = words[Math.floor(random() * words.length)];
    return done(word && random() < 0.7 ? { mood: "pet", ms: 2600, say: word.text, word } : TWIRL, rest);
  }
  return done(pick(PLAY[spot], before.last, random), rest);
}

/** Vuốt một đoạn. Vuốt đúng chỗ thì nguội hẳn, và là cách làm lành khi Momo dỗi. */
export function stroked(before: Temper, { spot, now }: Touch, random: Random = Math.random): { temper: Temper; act: Act } {
  if (spot === "tail" && !sulking(before, now)) return touched(before, { spot, now }, random);
  const act = sulking(before, now) ? FORGIVEN : PURR;
  return { temper: { heat: 0, at: now, sulk: null, last: act }, act };
}

/** Phản ứng vừa hết giờ: có làm gì tiếp không. */
export function after(act: Act): Act | null {
  return act.mood === "sulk" ? OVER : null;
}
/** Dỗi được một lúc mà chưa ai dỗ: chỉ cách làm lành. */
export const HINT_MS = 3500, HINT = "Vuốt má đi…";

const IDLE: readonly Act[] = [
  { mood: "look", ms: 2600 }, { mood: "blep", ms: 1800 }, { mood: "munch", ms: 2100 }, { mood: "wink", ms: 1100 }, { mood: "lean", ms: 1700 }, { mood: "yawn", ms: 1900 },
];
/** Tự làm gì đó khi không ai chạm. Luôn im lặng: tiếng chỉ có khi người dùng chạm. */
export const onItsOwn = (last: Act | null, random: Random = Math.random): Act => pick(IDLE, last, random);
export const nextIdle = (random: Random = Math.random): number => 6000 + random() * 7000;

const DAY_MS = 86_400_000;
/** Lời chào lần đầu mở màn Học trong ngày. `seen`: ngày gặp lần trước, dạng 2026-12-31. */
export function greeting(seen: string | null, today: string, hour: number): Act | null {
  if (seen === today) return null;
  const away = seen === null ? 0 : (Date.parse(today) - Date.parse(seen)) / DAY_MS;
  const say = seen === null ? "Chào, Momo nè" : away >= 2 ? "Nhớ bạn ghê!" : hour < 11 ? "Chào buổi sáng" : hour < 18 ? "Bạn tới rồi!" : "Tối rồi, học nhé";
  return { mood: "hop", ms: 2600, say };
}
