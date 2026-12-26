// Một emoji: lá cờ, hoặc hình có thể kèm màu da, đuôi cờ vùng (Anh, Scotland) và vài hình nối nhau (gia đình, tim lửa).
// Mọi phần lặp đều có trần, và phải khớp cả tin: máy người kia có bị sửa cũng không chồng được 1.000 dấu lên một hình khổng lồ.
const ONE = String.raw`(?:\p{Emoji_Presentation}\p{Emoji_Modifier}?|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}))`;
const EMOJI = String.raw`(?:\p{RI}\p{RI}|${ONE}(?:[\u{E0020}-\u{E007E}]{1,6}\u{E007F}|(?:\u200D(?:${ONE}|\p{Extended_Pictographic})){1,4})?)`;
const ONLY = new RegExp(`^${EMOJI}(?: ?${EMOJI}){0,2}$`, "u");
const MAX = 64;

/** Tin chỉ gồm 1 đến 3 emoji: hiện to, không bong bóng. */
export const emojiOnly = (text: string): boolean => {
  const clean = text.trim();
  return clean.length <= MAX && ONLY.test(clean);
};
