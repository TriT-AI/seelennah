import { NEARBY } from "./distance";

/** Các câu nhớ chọn sẵn. Thông báo chỉ hiện những câu này hoặc một câu chung, không bao giờ hiện chữ tự do. */
export const MISS = { em: "Anh nhớ em quá", anh: "Em nhớ anh quá", ban: "Nhớ bạn quá" } as const;
/** Câu tự viết. Chữ của nó nằm trong tin nhắn như mọi tin khác; trường `miss` chỉ ghi "rieng". */
export const CUSTOM = "rieng";
export type Miss = keyof typeof MISS | typeof CUSTOM;

export const isMiss = (value: unknown): value is Miss => typeof value === "string" && (value === CUSTOM || Object.hasOwn(MISS, value));

const MAX_PHRASE = 60;
/** Một dòng, không quá dài. Cắt theo ký tự để không xẻ đôi emoji. */
export const cleanPhrase = (text: string): string => [...text.replace(/\s+/g, " ").trim()].slice(0, MAX_PHRASE).join("").trim();

/** `far` đến từ máy người kia, nên chỉ nhận đúng các dạng mà `distanceText` tạo ra. */
function farText(far: unknown): string {
  if (far === NEARBY) return " Đang ngay cạnh nhau";
  return typeof far === "string" && /^[\d.,]{1,9} k?m$/.test(far) ? ` Đang cách nhau ${far}` : "";
}

/** `custom`: chữ dùng cho câu tự viết. Màn hình khóa không truyền, nên chỉ hiện câu chung. */
export const missText = (miss: Miss, far?: unknown, custom = "Đang nhớ bạn"): string =>
  `${miss === CUSTOM ? custom : MISS[miss]} 💗${farText(far)}`;

/** Câu đang chọn, để cho thấy trước khi gửi. */
export const missLine = (miss: Miss, phrase: string): string => (miss === CUSTOM ? phrase : MISS[miss]);

const SAVED = "miss";
export function savedMiss(phrase: string): Miss | null {
  const value = localStorage.getItem(SAVED);
  if (value === CUSTOM && !phrase) return null;
  return isMiss(value) ? value : null;
}
export const saveMiss = (miss: Miss) => localStorage.setItem(SAVED, miss);
