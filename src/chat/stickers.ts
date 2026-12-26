/**
 * Sticker động. Một tin chỉ gồm đúng một emoji trong bảng thì máy nhận tự vẽ thành hình động (docs/protocol.md, "Tin nhắn"): không
 * thêm trường nào, máy cũ thấy emoji thường, và server không phân biệt được với tin ngắn. Dò từ khóa chạy trên máy, không gửi đi đâu.
 */
export const STICKERS: Readonly<Record<string, string>> = {
  "😄": "Vui", "🥳": "Ăn mừng", "💃": "Nhảy", "😂": "Cười ra nước mắt", "🤣": "Cười lăn", "😢": "Buồn", "😭": "Khóc òa", "🥺": "Nhớ",
  "🥰": "Yêu", "❤️": "Trái tim", "😘": "Hôn", "🤗": "Ôm", "😡": "Giận", "😤": "Dỗi", "😴": "Ngủ", "🥱": "Ngáp", "😋": "Ngon", "😱": "Sốc",
  "😳": "Ngại", "😎": "Ngầu", "👍": "Ok", "🙏": "Cảm ơn", "👋": "Vẫy tay", "💪": "Cố lên", "🔥": "Cháy", "🎉": "Chúc mừng", "🎂": "Sinh nhật",
};

/** Emoji trong bảng, nếu cả tin chỉ có đúng nó. Tin do máy người kia gửi, nên không dựng tên file hay đường dẫn từ chữ này. */
export function stickerOf(text: string): string | null {
  if (text.length > 16) return null;
  const emoji = text.trim().replace(/^❤$/, "❤️");
  return Object.hasOwn(STICKERS, emoji) ? emoji : null;
}

/**
 * Không tự bỏ dấu khi so: "ngu" không phải "ngủ", "hơn" không phải "hôn", "nhỏ" không phải "nhớ". Dạng không dấu chỉ khớp khi có ghi ở
 * đây, và chỉ ghi từ ít nhầm. Bản gốc của bảng nằm trong thiết kế; test/unit/stickers.test.ts giữ hai bên khớp nhau.
 */
const TABLE: [words: string, stickers: string][] = [
  ["vui, vui vẻ, vui ve, happy, yay", "😄 🥳 💃 🤣"],
  ["haha, hihi, hehe, kkk, cười, cuoi, lol", "😂 🤣 😄"],
  ["buồn, buon, sad, hic, huhu", "😢 😭 🥺"],
  ["khóc, khoc, cry", "😭 😢"],
  ["nhớ, nho em, nho anh, miss", "🥺 🥰 😘"],
  ["yêu, yeu, iu, thương, love", "🥰 ❤️ 😘 🤗"],
  ["hôn, moa, kiss", "😘 ❤️"],
  ["ôm, hug", "🤗 🥰"],
  ["giận, dỗi, tức, bực, angry", "😡 😤"],
  ["ngủ, ngủ ngon, ngu ngon, buồn ngủ, buon ngu, g9, sleepy", "😴 🥱"],
  ["mệt, met, tired", "🥱 😴"],
  ["đói, ngon, hungry", "😋"],
  ["sốc, sợ, trời ơi, troi oi, omg", "😱"],
  ["ngại, ngượng, shy", "😳"],
  ["ok, oke, okie", "👍"],
  ["cảm ơn, cám ơn, cam on, thanks", "🙏 🥰"],
  ["xin lỗi, xin loi, sorry", "🙏 🥺"],
  ["chúc mừng, chuc mung, congrats", "🎉 🥳"],
  ["cố lên, co len, fighting", "💪 🔥"],
  ["sinh nhật, sinh nhat, birthday", "🎂 🎉 🥳"],
  ["chào, hello, hi, bye, tạm biệt, tam biet", "👋"],
  ["đỉnh, xịn, ngầu, cool", "😎 🔥"],
];
const WORDS = new Map(TABLE.flatMap(([words, stickers]) => words.split(", ").map((word) => [word, stickers.split(" ")] as const)));
const NOT = new Set("không khong ko k hông hong chẳng chang chả đừng dung chưa chua hết het not don't".split(" "));

const MAX_WORDS = 6; // chỉ xét chừng này từ cuối
const MAX_PHRASE = 2;
export const MAX_HINTS = 5;
const LOOK_BACK = 200;

/** Kéo dài cho vui thì vẫn là từ đó: "hahaha", "kkkkk", "vuiiii". */
const tidy = (word: string) => word.replace(/^(ha|hi|he|hu)\1+$/, "$1$1").replace(/^k{3,}$/, "kkk").replace(/([^k])\1{2,}/gu, "$1");

/** `whole`: cả ô chỉ có đúng một từ khóa, nên gửi sticker xong thì xóa chữ được. */
export function suggest(text: string): { list: string[]; whole: boolean } {
  const near = text.slice(-LOOK_BACK).normalize("NFC").toLowerCase().replaceAll("’", "'");
  const all = (near.match(/[\p{L}\p{N}']+/gu) ?? []).map(tidy);
  const words = all.slice(-MAX_WORDS);
  const found = new Set<string>();
  let hits = 0, used = 0;
  for (let end = words.length; end > 0;) {
    let size = Math.min(MAX_PHRASE, end); // cụm dài trước: "buồn ngủ" không phải "buồn"
    while (size > 0 && !WORDS.has(words.slice(end - size, end).join(" "))) size--;
    if (size > 0 && !NOT.has(words[end - size - 1] ?? "")) {
      for (const sticker of WORDS.get(words.slice(end - size, end).join(" "))!) found.add(sticker);
      hits++;
      used = size;
    }
    end -= Math.max(size, 1);
  }
  const whole = hits === 1 && used === all.length && text.length <= LOOK_BACK && !/\p{Extended_Pictographic}/u.test(text);
  return { list: [...found].slice(0, MAX_HINTS), whole };
}
