import { NEARBY } from "./distance";

/** Các câu nhớ chọn sẵn. Thông báo chỉ hiện những câu này, không bao giờ hiện tin nhắn thường. */
export const MISS = { em: "Anh nhớ em quá", anh: "Em nhớ anh quá", ban: "Nhớ bạn quá" } as const;
export type Miss = keyof typeof MISS;

export const isMiss = (value: unknown): value is Miss => typeof value === "string" && Object.hasOwn(MISS, value);

/** `far` đến từ máy người kia, nên chỉ nhận đúng các dạng mà `distanceText` tạo ra. */
function farText(far: unknown): string {
  if (far === NEARBY) return " Đang ngay cạnh nhau";
  return typeof far === "string" && /^[\d.,]{1,9} k?m$/.test(far) ? ` Đang cách nhau ${far}` : "";
}

export const missText = (miss: Miss, far?: unknown): string => `${MISS[miss]} 💗${farText(far)}`;

const SAVED = "miss";
export function savedMiss(): Miss | null {
  const value = localStorage.getItem(SAVED);
  return isMiss(value) ? value : null;
}
export const saveMiss = (miss: Miss) => localStorage.setItem(SAVED, miss);
