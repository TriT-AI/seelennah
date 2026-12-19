// Các mẩu dùng chung của mọi lời nhắn gửi AI: khung dữ liệu, cắt chữ, tìm JSON trong câu trả lời, đo byte.
// Chuyển nguyên từ prompts.ts (không đổi hành vi) để adPrompts, writePrompts và drafting dùng lại.
// Thuần logic: không đụng DOM, mạng hay React (worker cũng import).

// MỌI dấu "<" trong chữ không đáng tin bị đổi thành "‹" (U+2039). Không cố nhận diện "thẻ cv" bằng regex:
// biến thể có ký tự rộng 0, "<\/cv>", chữ hoa, khoảng trắng... đều thành vô hại vì không còn "<" nào để tạo thẻ.
// Chỉ khung do chính ta dựng (<cv>, <profile>, <job>) mới có "<" thật.
export const defang = (text: string) => text.replaceAll("<", "‹");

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
  if (typeof value === "string") return value.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, " ").trim();
  if (Array.isArray(value)) return value.map(calm);
  if (isPlainObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, calm(item)]));
  return value;
};
