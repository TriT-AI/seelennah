import type { MomoMood } from "./Momo";
import type { Song } from "./sounds";

/**
 * Momo phản ứng thế nào khi được chạm. Không đụng giao diện, để thử được cả nghìn cú chạm trong test.
 * Cư xử như mèo thật: thích được vuốt má và mặt, ghét nhất bị chạm đuôi, khó chịu thì quật đuôi rồi quay đi (Ellis và cộng sự, 2015).
 */
export type Spot = "head" | "nose" | "berry" | "tummy" | "feet" | "tail";
/** Một phản ứng. `say`: chữ trong bóng nói. */
export type Act = { mood: MomoMood; ms: number; say?: string; /** Kêu bằng giọng nào; vắng thì im lặng. */ tone?: Tone; /** Câu gốc, để nhận ra cùng một phản ứng dù đổi ngôn ngữ. */ line?: string; /** Có thì `say` là tiếng Đức, đây là nghĩa. */ meaning?: string; /** Khoe một từ người học đã gặp. */ word?: true; /** Vừa được dỗ xong. */ forgiven?: true };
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

/**
 * Câu Momo nói bằng tiếng Đức: lời thân mật (du) mà người yêu hay bạn bè nói thật khi vui, khi giận.
 * Đừng viết câu nào có "Schwanz": là cái đuôi, nhưng cũng là tiếng lóng tục.
 */
export const DE = {
  cozy: { text: "Das tut gut!", meaning: "Dễ chịu ghê!" },
  love: { text: "Hab dich lieb!", meaning: "Thương bạn lắm!" },
  flirt: { text: "Na, du?", meaning: "Này, bạn ơi~" },
  cuddle: { text: "Komm kuscheln!", meaning: "Lại ôm cái nào!" },
  sneeze: { text: "Hatschi!", meaning: "Hắt xì!" },
  tease: { text: "Ätsch!", meaning: "Lêu lêu!" },
  boop: { text: "Stups!", meaning: "Chạm mũi nè!" },
  mine: { text: "Das ist meine!", meaning: "Của Momo mà!" },
  yummy: { text: "Mmh, lecker!", meaning: "Ưm, ngon quá!" },
  hands: { text: "Finger weg!", meaning: "Bỏ tay ra!" },
  tickle: { text: "Das kitzelt!", meaning: "Nhột quá!" },
  yay: { text: "Juhu!", meaning: "Hoan hô!" },
  stopIt: { text: "Hör auf, hihi!", meaning: "Thôi mà, hihi!" },
  five: { text: "Gib mir fünf!", meaning: "Đập tay nào!" },
  fun: { text: "Das macht Spaß!", meaning: "Vui ghê!" },
  silly: { text: "Du bist lustig!", meaning: "Bạn vui tính ghê!" },
  leaveIt: { text: "Hey, lass das!", meaning: "Ê, đừng làm vậy!" },
  dislike: { text: "Das mag ich nicht!", meaning: "Không thích đâu!" },
  enough: { text: "Jetzt reicht’s!", meaning: "Đủ rồi đó!" },
  annoying: { text: "Du nervst!", meaning: "Bạn phiền ghê!" },
  seriously: { text: "Echt jetzt?", meaning: "Thật luôn hả?" },
  look: { text: "Schau mal!", meaning: "Nhìn nè!" },
  minutes: { text: "Noch fünf Minuten…", meaning: "Năm phút nữa…" },
  tired: { text: "Ich bin so müde…", meaning: "Buồn ngủ quá…" },
  mad: { text: "Ich bin sauer!", meaning: "Giận rồi!" },
  alone: { text: "Lass mich in Ruhe!", meaning: "Để Momo yên!" },
  hmph: { text: "Mir egal!", meaning: "Kệ bạn!" },
  forgiven: { text: "Schon gut.", meaning: "Thôi, không sao." },
  again: { text: "Alles wieder gut!", meaning: "Hết giận rồi!" },
  morning: { text: "Guten Morgen!", meaning: "Chào buổi sáng!" },
  there: { text: "Da bist du ja!", meaning: "Bạn đây rồi!" },
  evening: { text: "Guten Abend!", meaning: "Chào buổi tối!" },
  missed: { text: "Du hast mir gefehlt!", meaning: "Nhớ bạn ghê!" },
  party: { text: "Gut gemacht!", meaning: "Làm tốt lắm!" },
} as const satisfies Record<string, Word>;
export const GERMAN: readonly Word[] = Object.values(DE);

/** Phản ứng khi chưa chọn tiếng: `say` là câu tiếng Việt, `de` là câu tiếng Đức cùng tâm trạng. */
type Line = Act & { de?: Word };

const PLAY: Record<Spot, readonly Line[]> = {
  head: [
    { mood: "pet", tone: "cozy", ms: 1600, say: "Meo~", de: DE.cozy },
    { mood: "wink", tone: "happy", ms: 1400, say: "Hihi", de: DE.flirt },
    { mood: "lean", tone: "cozy", ms: 1700, say: "Nữa đi", de: DE.cuddle },
    { mood: "pet", tone: "cozy", ms: 1600, say: "Thích ghê", de: DE.love },
  ],
  nose: [
    { mood: "sneeze", tone: "sneeze", ms: 1300, say: "Hắt xì!", de: DE.sneeze },
    { mood: "blep", tone: "happy", ms: 1600, say: "Lêu lêu", de: DE.tease },
    { mood: "wink", tone: "happy", ms: 1300, say: "Bíp!", de: DE.boop },
  ],
  berry: [
    { mood: "guard", tone: "guard", ms: 1600, say: "Dâu của Momo!", de: DE.mine },
    { mood: "munch", tone: "happy", ms: 2100, say: "Măm măm", de: DE.yummy },
    { mood: "guard", tone: "guard", ms: 1600, say: "Không cho đâu", de: DE.hands },
  ],
  tummy: [
    { mood: "giggle", tone: "happy", ms: 1400, say: "Nhột!", de: DE.tickle },
    { mood: "hop", tone: "happy", ms: 1200, say: "Hấp!", de: DE.yay },
    { mood: "giggle", tone: "happy", ms: 1400, say: "Thôi mà", de: DE.stopIt },
  ],
  feet: [
    { mood: "hop", tone: "happy", ms: 1200, say: "Đập tay nè", de: DE.five },
    { mood: "giggle", tone: "happy", ms: 1400, say: "Đệm thịt đó", de: DE.silly },
    { mood: "blep", tone: "happy", ms: 1500, say: "Hì hì", de: DE.fun },
  ],
  tail: [
    { mood: "swish", tone: "cross", ms: 1500, say: "Ê, đuôi mà!", de: DE.leaveIt },
    { mood: "swish", tone: "cross", ms: 1500, say: "Đừng kéo", de: DE.dislike },
  ],
};
const CROSS_ACTS: readonly Line[] = [
  { mood: "frown", tone: "cross", ms: 1700, say: "Từ từ thôi", de: DE.enough },
  { mood: "frown", tone: "cross", ms: 1700, say: "Ơ kìa…", de: DE.seriously },
  { mood: "frown", tone: "cross", ms: 1700, say: "Chọc hoài", de: DE.annoying },
];
const TWIRL: Line = { mood: "twirl", tone: "happy", ms: 1500, say: "Xoay nè!", de: DE.look };
const WAKE: readonly Line[] = [
  { mood: "yawn", tone: "sleepy", ms: 2000, say: "Oáp…", de: DE.tired },
  { mood: "yawn", tone: "sleepy", ms: 2000, say: "Năm phút nữa…", de: DE.minutes },
];
export const PURR: Act = { mood: "purr", ms: 1100 };
const FORGIVEN: Line = { mood: "purr", tone: "cozy", ms: 1800, say: "Thôi, tha đó", forgiven: true, de: DE.forgiven };
const SULK: Line = { mood: "sulk", tone: "cross", ms: SULK_MS, say: "Dỗi rồi!", de: DE.mad };
const HUFFS: readonly Line[] = [{ mood: "sulk", tone: "cross", ms: 0, say: "Hừ!", de: DE.hmph }, { mood: "sulk", tone: "cross", ms: 0, say: "Không chơi nữa", de: DE.alone }];
const OVER: Line = { mood: "wink", ms: 1500, say: "Hết dỗi rồi", de: DE.again };

const READ_MS = 2600; // câu tiếng Đức kèm nghĩa thì để lâu hơn, đủ đọc hết
/** Chọn tiếng: khoảng một nửa số lần là tiếng Đức. */
function speak({ de, ...act }: Line, random: Random): Act {
  return de && random() < 0.5 ? { ...act, line: act.say, say: de.text, meaning: de.meaning, ms: Math.max(act.ms, READ_MS) } : act;
}

/** Momo kêu theo tâm trạng, bằng tiếng mèo thật. Vui thì meow meow, ấm thì ríu rít, bực thì gừ. Momo không nói tiếng người: câu tiếng Đức chỉ hiện chữ. */
export type Tone = "happy" | "cozy" | "guard" | "cross" | "sleepy" | "sneeze";
export const SONGS: Record<Tone, readonly Song[]> = {
  happy: [[["mew"]], [["kitten"]], [["tiny"], ["tiny", 1.12]], [["short", 1.1]], [["call", 1.06], ["small", 1.1]], [["chirp", 1.08]], [["mew", 1.1], ["mew", 1.2], ["kitten", 1.08]], [["brr", 1.15], ["tiny", 1.05]]],
  cozy: [[["soft"]], [["sweet"]], [["trill"]], [["chirp"]], [["tiny", 0.94], ["soft", 1.06]], [["brr", 1.1], ["sweet", 1.05]]],
  guard: [[["grr", 1.15]], [["grr", 1.25], ["huff", 1.15]], [["grumble", 1.2]], [["call"], ["grr", 1.2]]],
  cross: [[["grumble", 1.1]], [["grr", 1.05]], [["huff"]], [["grr", 1.1], ["huff", 0.95]], [["call", 0.82]], [["grr", 1.2], ["grumble", 1.12]]],
  sleepy: [[["long", 1.08]], [["sweet", 0.9]], [["soft", 0.88]], [["brr", 0.9], ["long", 1.12]]],
  sneeze: [[["shake"], ["tiny", 1.1]], [["shake"], ["brr", 1.2]], [["shake", 1.1], ["shake"], ["mew", 1.12]]],
};

type Random = () => number;
/** Bốc một chuỗi hợp tâm trạng, trừ chuỗi vừa kêu. */
export function sing(tone: Tone, last: Song | null, random: Random = Math.random): Song {
  const others = SONGS[tone].filter((song) => song !== last);
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))]!;
}
const same = (a: Act, b: Act | null) => a.mood === b?.mood && (a.line ?? a.say) === (b.line ?? b.say);
/** Bốc một cái, trừ cái vừa làm. */
function pick<T extends Act>(from: readonly T[], last: Act | null, random: Random): T {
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
    return done({ ...speak(pick(HUFFS, before.last, random), random), ms: sulk.until - now }, { sulk });
  }
  if (asleep) return done(speak(pick(WAKE, before.last, random), random), { heat: 0, sulk: null });
  const heat = heatAt(before, now) + HEAT[spot];
  if (heat >= FED_UP) return done(speak(SULK, random), { heat: 0, sulk: { from: now, until: now + SULK_MS } });
  const rest = { heat, sulk: null };
  if (heat >= CROSS) return done(speak(pick(CROSS_ACTS, before.last, random), random), rest);
  if (spot !== "tail" && !same(TWIRL, before.last) && !before.last?.word && random() < 1 / RARE) {
    const word = words[Math.floor(random() * words.length)];
    return done(word && random() < 0.5 ? { mood: "pet", tone: "cozy", ms: READ_MS, say: word.text, meaning: word.meaning, word: true } : speak(TWIRL, random), rest);
  }
  return done(speak(pick(PLAY[spot], before.last, random), random), rest);
}

/** Vuốt một đoạn. Vuốt đúng chỗ thì nguội hẳn, và là cách làm lành khi Momo dỗi. */
export function stroked(before: Temper, { spot, now }: Touch, random: Random = Math.random): { temper: Temper; act: Act } {
  if (spot === "tail" && !sulking(before, now)) return touched(before, { spot, now }, random);
  const act = sulking(before, now) ? speak(FORGIVEN, random) : PURR;
  return { temper: { heat: 0, at: now, sulk: null, last: act }, act };
}

/** Phản ứng vừa hết giờ: có làm gì tiếp không. */
export function after(act: Act, random: Random = Math.random): Act | null {
  return act.mood === "sulk" ? speak(OVER, random) : null;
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
export function greeting(seen: string | null, today: string, hour: number, random: Random = Math.random): Act | null {
  if (seen === today) return null;
  if (seen === null) return { mood: "hop", ms: 2600, say: "Chào, Momo nè" };
  const away = (Date.parse(today) - Date.parse(seen)) / DAY_MS;
  const [say, de] = away >= 2 ? ["Nhớ bạn ghê!", DE.missed] : hour < 11 ? ["Chào buổi sáng", DE.morning] : hour < 18 ? ["Bạn tới rồi!", DE.there] : ["Tối rồi, học nhé", DE.evening];
  return speak({ mood: "hop", ms: 2600, say, de }, random);
}
