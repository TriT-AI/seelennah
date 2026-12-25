// Phần thuần của việc đọc PDF, không đụng pdf.js.

export const MAX_PDF = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 10;

/** Đuôi và MIME ai cũng đặt được. Chuẩn PDF cho phép vài byte thừa ở đầu nên tìm trong 1 KB đầu, như các bộ đọc khác. */
export function isPdf(data: Uint8Array): boolean {
  return new TextDecoder("latin1").decode(data.subarray(0, 1024)).includes("%PDF-");
}

const LIGATURES: Record<string, string> = { "ﬀ": "ff", "ﬁ": "fi", "ﬂ": "fl", "ﬃ": "ffi", "ﬄ": "ffl", "ﬅ": "st", "ﬆ": "st" };

/**
 * Bỏ ký tự người dùng không nhìn thấy trong ô CV mà AI vẫn đọc: điều khiển, độ rộng 0, đảo chiều chữ, "tag" Unicode, vùng riêng của phông.
 * Không dùng NFKC: nó đổi cả "m²" thành "m2".
 */
export const tidy = (text: string): string =>
  text
    .replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c]!)
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[^\P{C}\n\t]/gu, "")
    .replace(/[\p{Zs}\t]+/gu, " ")
    .normalize("NFC")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
