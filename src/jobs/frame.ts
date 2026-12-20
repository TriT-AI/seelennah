// Các mẩu dùng chung của mọi lời nhắn gửi AI: khung dữ liệu, cắt chữ, tìm JSON trong câu trả lời, đo byte.
// Chuyển nguyên từ prompts.ts (không đổi hành vi) để adPrompts, writePrompts và drafting dùng lại.
// Thuần logic: không đụng DOM, mạng hay React (worker cũng import).

// MỌI dấu "<" trong chữ không đáng tin bị đổi thành "‹" (U+2039). Không cố nhận diện "thẻ cv" bằng regex:
// biến thể có ký tự rộng 0, "<\/cv>", chữ hoa, khoảng trắng... đều thành vô hại vì không còn "<" nào để tạo thẻ.
// Chỉ khung do chính ta dựng (<cv>, <profile>, <ads>, <job>, <company>, <answers>, <position>, <guesses>, <letter>) mới có "<" thật.
//
// Cả các ký tự NHÌN GIỐNG "<" và ">" cũng bị đổi ("＜/job＞", "﹤/job﹥", "〈/job〉", "‹/job›"): mô hình đọc chúng như thẻ
// đóng nếu để nguyên. Hai tập ký tự:
//  - dạng NFKC của chúng là "<" hay ">" (U+FF1C, U+FE64, U+FF1E, U+FE65; test quét toàn Unicode để chắc không sót);
//  - dạng NFKD của chúng chứa "<" hay ">": "≮" (U+226E) và "≯" (U+226F) NFKC giữ nguyên nhưng NFKD tách thành "<" + U+0338;
//  - dạng nhìn giống dù NFK* không gộp (〈 〉, 〈 〉, ‹ ›, ⟨ ⟩, ❮ ❯, ❰ ❱, ᐸ ᐳ, ˱ ˲, ⦑ ⦒, ⦓ ⦔, ⦕ ⦖...).
// Không chuẩn hóa NFKC cả chuỗi: NFKC làm chữ dài ra (một ký tự thành tới 18) nên phá trần độ dài, và sửa chữ của người dùng
// (ﬁ thành fi, ™ thành TM). Đổi riêng từng ký tự thì không đổi độ dài và không đụng chữ khác.
// Kết quả luôn là "‹" và "›" (không bao giờ "<" hay ">"), nên "</job>" giả chỉ có thể thành "‹/job›".
// MỘT hàm này cho mọi khung (tìm tin, đọc tin, viết thư, viết CV, chấm điểm): đừng viết bản thứ hai.
const LOOKS_LIKE_OPEN = /[<\uff1c\ufe64\u3008\u2329\u2039\u27e8\u27ea\u276e\u276c\u1438\u02c2\u29fc\u3016\u300a\u3010\u3014\u2985\u27e6\u2770\u2991\u2993\u2995\u02f1\u226e]/gu;
const LOOKS_LIKE_CLOSE = /[\uff1e\ufe65\u3009\u232a\u203a\u27e9\u27eb\u276f\u276d\u1433\u02c3\u29fd\u3017\u300b\u3011\u3015\u2986\u27e7\u2771\u2992\u2994\u2996\u02f2\u226f]/gu;
export const defang = (text: string) => text.replace(LOOKS_LIKE_OPEN, "\u2039").replace(LOOKS_LIKE_CLOSE, "\u203a");

// ---------- Làm sạch chữ trước khi kiểm và trước khi in ----------
//
// Bộ kiểm số liệu và văn phong phải chạy trên ĐÚNG chữ sẽ được in ra file. Nếu hai bên thấy hai thứ khác nhau thì bộ kiểm
// bị lừa: "1<rộng 0>2 %" được kiểm thành hai số 1 và 2 (đều "đã biết"), còn file in "12 %". Nên mọi chữ (của AI, của người
// dùng gõ, của tin dán) đi qua `cleanChars` ngay lúc vào, và `cleanText` của document.ts (chữ in) dùng đúng hàm này.
//
// Danh sách ĐEN không đủ (luôn sót một ký tự), nên bỏ theo LOẠI: điều khiển, định dạng (rộng 0, đổi hướng chữ, ký tự thẻ
// U+E0000...), nửa cặp thay thế lẻ, vùng riêng, dấu phân đoạn dòng/đoạn, và mọi ký tự "Default_Ignorable" (bộ chọn biến thể,
// bộ đệm Hangul U+115F, U+1160, U+3164, U+FFA0). Cộng ô braille trống U+2800 (không thuộc nhóm nào trên nhưng vô hình).
// MỘT định nghĩa cho cả bản soạn lẫn tin tìm được (ads.ts, scoring.ts import từ đây): hai bản sao từng lệch nhau ở U+2800.
export const HIDDEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu;
const ODD_SPACE = /[\p{Zs}]/gu;
// Chữ số không phải ASCII (toàn chiều rộng, Ả Rập, toán học...) và chỉ số trên/dưới: đổi sang 0-9 bằng NFKC từng ký tự.
const ODD_DIGIT = /[\p{Nd}\u00b2\u00b3\u00b9\u2070\u2074-\u2079\u2080-\u2089]/gu;
const IS_DIGIT = /^\p{Nd}$/u;

/** Giá trị 0-9 của một chữ số Unicode: mỗi bộ chữ số (Ả Rập, Devanagari, toán học...) là các dãy 10 ký tự liền nhau, bắt đầu từ số 0. */
const digitOf = (ch: string): string => {
  const ascii = ch.normalize("NFKC");
  if (/^[0-9]$/.test(ascii)) return ascii; // toàn chiều rộng, chỉ số trên/dưới, chữ số toán học (NFKC đã gộp)
  let start = ch.codePointAt(0)!;
  while (start > 0 && IS_DIGIT.test(String.fromCodePoint(start - 1))) start--;
  return String((ch.codePointAt(0)! - start) % 10);
};

/**
 * NFC, khoảng trắng lạ (NBSP...) thành khoảng trắng thường, bỏ chữ vô hình (giữ `\n`), đổi chữ số lạ sang 0-9.
 * Chỉ đổi từng ký tự một: không chuẩn hóa NFKC cả chuỗi (làm ﬁ thành fi, ™ thành TM, và làm chữ dài ra).
 */
export const cleanChars = (text: string): string =>
  text
    .normalize("NFC")
    .replace(ODD_SPACE, " ")
    .replace(HIDDEN, (ch) => (ch === "\n" ? "\n" : ""))
    // Dấu kết hợp (gạch dưới, khung, dấu Hebrew...) ngay sau chữ số: "1<gạch dưới>2" in ra như 12 nhưng bộ kiểm thấy "1" rồi "2".
    .replace(/(\p{Nd})\p{M}+/gu, "$1")
    // Số khoanh tròn, phân số, chỉ số (nhóm No): ⑫ in ra như 12 mà không có chữ số nào để bộ kiểm thấy. NFKC từng ký tự gập chúng về dạng thường.
    .replace(/\p{No}/gu, (ch) => ch.normalize("NFKC"))
    .replace(ODD_DIGIT, digitOf);

// Cắt theo đơn vị UTF-16 nhưng không để lại nửa ký tự (cặp thay thế bị cắt đôi).
export const clip = (text: string, max: number) => {
  const cut = text.slice(0, max);
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
};

const MAX_REPLY = 100_000; // trả lời dài hơn thế chắc chắn không phải JSON ta cần
const MAX_STARTS = 50; // chặn chuỗi toàn "{" bắt ta quét O(n²)

// Trả vị trí dấu } đóng khối bắt đầu ở `start`, hoặc -1. Biết chuỗi "…" và dấu \ thoát, nên { } trong chuỗi không đếm.
const closing = (text: string, start: number): number => {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
  }
  return -1;
};

// Thử từng khối {…} cân đối ở cấp ngoài theo thứ tự, nhận khối đầu tiên qua được `check`.
// Chịu được chữ dẫn, hàng rào ```json, và cả chữ có dấu { lẻ. Chỉ dùng JSON.parse, không eval.
export const firstValid = <T>(text: string, check: (value: unknown) => T | null): T | null => {
  if (text.length > MAX_REPLY) return null;
  let from = 0;
  for (let tried = 0; tried < MAX_STARTS; tried++) {
    const start = text.indexOf("{", from);
    if (start < 0) return null;
    const end = closing(text, start);
    if (end < 0) {
      from = start + 1;
      continue;
    }
    try {
      const result = check(JSON.parse(text.slice(start, end + 1)));
      if (result) return result;
    } catch {
      // không phải JSON hợp lệ: thử khối kế
    }
    from = end + 1;
  }
  return null;
};

export const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** Chuỗi 1..max ký tự Unicode sau khi cắt khoảng trắng hai đầu, hoặc null. */
export const boundedText = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const size = Array.from(trimmed).length;
  return size >= 1 && size <= max ? trimmed : null;
};

/** Cỡ của giá trị khi thành JSON, tính bằng byte UTF-8 (cũng là cỡ trước khi mã hóa vào một ô). */
export const jsonBytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

/**
 * Làm gọn mọi chuỗi trong một giá trị JSON do AI trả: ký tự điều khiển (xuống dòng, tab, \u0000...) thành một khoảng trắng,
 * rồi cắt hai đầu. Chỉ dùng cho câu trả lời của AI, để một dấu xuống dòng thừa không làm hỏng cả bản viết.
 * Khóa của đối tượng không bị đụng tới (trường lạ vẫn bị từ chối ở bước kiểm khuôn).
 */
export const calm = (value: unknown): unknown => {
  if (typeof value === "string") return cleanChars(value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ")).trim();
  if (Array.isArray(value)) return value.map(calm);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, calm(item)]));
  return value;
};
