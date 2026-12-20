// Logic thuần của màn Tìm việc: chọn bước, đọc file CV, đếm chữ, làm sạch câu trả lời.
// Không import React hay gọi mạng, để test chạy được trong Node.
import { MAX_JSON_BYTES } from "../crypto/jobs";
import { MAX_CV, MAX_QUESTIONS, type Qa } from "../jobs/prompts";
import { userError } from "./errors";
import type { JobData } from "./jobs";

export type Step = "ai" | "cv" | "analyze" | "ask" | "done";

/** Bước kế tiếp theo dữ liệu đang có. Thiếu ô trước thì dừng ở đó, dù ô sau đã có. */
export function stepOf(data: JobData): Step {
  if (!data.ai) return "ai";
  if (data.cv === undefined || data.cv.trim() === "") return "cv";
  if (!data.profile) return "analyze";
  if (data.answers?.done !== true) return "ask";
  return "done";
}

/**
 * Ô không đọc được nào thì khóa cả màn Tìm việc. `contact`, `drafts` (mục lục) và `tracker` thì không: chúng chỉ phục vụ Soạn hồ sơ
 * hay Đang theo dõi, có lối ra riêng ở đó (discardUnreadable), nên CV, hồ sơ và AI vẫn dùng được.
 */
export const lockedBy = (unreadable: readonly string[]): boolean => unreadable.some((name) => name !== "contact" && name !== "drafts" && name !== "tracker");

/** Câu hỏi lại trước khi xóa hết: phải liệt kê đủ, vì xóa là mất luôn. */
export const WIPE_TEXT = "AI, token, CV, hồ sơ, các câu trả lời, bảng theo dõi, mọi bản soạn và thông tin liên hệ bị xóa khỏi server và khỏi máy này. Không khôi phục được.";
// Máy không đọc được dữ liệu: người dùng xóa mà không xem lại được. Nói thẳng, vì xóa là mất luôn bản trên máy cũ.
export const WIPE_BLIND = "Máy này không đọc được dữ liệu Tìm việc nên không cho bạn xem lại trước khi xóa. AI, token, CV, hồ sơ, các câu trả lời, bảng theo dõi, mọi bản soạn và thông tin liên hệ bị xóa khỏi server, kể cả bản mà máy cũ còn đọc được. Không khôi phục được.";

// ---------- File CV ----------

export const MAX_FILE = 200 * 1024;
const PDF_WORD = "Chưa đọc được PDF và Word. Dán chữ vào ô nhé.";
const DOCUMENT = /\.(pdf|docx?|odt|rtf)$/i;
const DOCUMENT_TYPE = /pdf|msword|officedocument|opendocument|rtf/i;
const TEXT_NAME = /\.(txt|md)$/i;
const TEXT_TYPES = ["text/plain", "text/markdown"];

/**
 * Đọc file CV thành chữ. Chỉ nhận .txt và .md (hoặc MIME text/plain, text/markdown), tối đa 200 KB.
 * Không tin riêng đuôi hay MIME: ruột file phải là UTF-8 hợp lệ và không có byte 0, nên file nhị phân
 * đổi đuôi thành .txt cũng không lọt vào ô CV.
 */
export async function readCvFile(file: File): Promise<string> {
  if (DOCUMENT.test(file.name) || DOCUMENT_TYPE.test(file.type)) throw userError(PDF_WORD);
  if (!TEXT_NAME.test(file.name) && !TEXT_TYPES.includes(file.type)) throw userError("Chỉ đọc được file .txt hoặc .md. Dán chữ vào ô nhé.");
  if (file.size > MAX_FILE) throw userError("File lớn quá, tối đa 200 KB. Dán phần chính vào ô nhé.");
  if (file.size === 0) throw userError("File rỗng.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); // BOM đầu file tự bị bỏ
  } catch {
    throw userError("Không đọc được file này như chữ. Lưu lại dạng UTF-8 hoặc dán chữ vào ô nhé.");
  }
  if (text.includes("\u0000")) throw userError("Không đọc được file này như chữ. Dán chữ vào ô nhé.");
  if (text.trim() === "") throw userError("File rỗng.");
  return text;
}

// ---------- Ô CV ----------

/** 20000 -> "20.000". Cố định dấu chấm, không nhờ ICU của máy. */
export const formatCount = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function cvState(text: string) {
  const count = text.length; // cùng đơn vị với MAX_CV trong prompts (UTF-16)
  const blank = text.trim() === "";
  const tooLong = count > MAX_CV;
  return {
    count,
    blank,
    tooLong,
    canSave: !blank && !tooLong,
    problem: tooLong ? `CV dài quá ${formatCount(MAX_CV)} chữ` : null,
  };
}

// ---------- Câu trả lời ----------

/** Ô trả lời giới hạn chừng này; dài hơn thì bị cắt (khớp với giới hạn trong lời nhắn gửi AI). */
export const MAX_ANSWER_UI = 2000;
export { SKIPPED } from "../jobs/prompts";

/** Câu trả lời đã gọn, hoặc null nếu rỗng (không bao giờ lưu câu trả lời rỗng). */
export function cleanAnswer(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const cut = trimmed.slice(0, MAX_ANSWER_UI);
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** Thêm một lượt hỏi đáp. Đủ MAX_QUESTIONS thì xong; đã đủ rồi thì không thêm nữa. `done` đã bật thì giữ. */
export function withAnswer(answers: { qa: Qa[]; done: boolean } | undefined, q: string, a: string): { qa: Qa[]; done: boolean } {
  const qa = answers?.qa ?? [];
  if (qa.length >= MAX_QUESTIONS) return { qa, done: true };
  const next = [...qa, { q, a }];
  return { qa: next, done: (answers?.done ?? false) || next.length >= MAX_QUESTIONS };
}

// ---------- Ngân sách byte của ô answers ----------
// Ô lưu tối đa MAX_JSON_BYTES byte JSON. 8 câu x 2.000 chữ có dấu (3 byte/chữ) có thể vượt, mà câu cũ không sửa được,
// nên "quá lớn" là ngõ cụt. Vì vậy ô trả lời bị cắt theo chỗ còn lại ngay khi gõ.

const jsonBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
const recorded = (answers: { qa: Qa[] } | undefined, q: string, a: string) => ({ qa: [...(answers?.qa ?? []), { q, a }], done: true });
const noHalfPair = (text: string) => (/[\ud800-\udbff]$/.test(text) ? text.slice(0, -1) : text);
/** Chữ có dấu tiếng Việt tốn 3 byte: dùng làm mức tính chỗ còn lại (cận dưới, chữ không dấu còn nhiều chỗ hơn). */
const WORST_BYTES_PER_CHAR = 3;
const MAX_QUESTION_CHARS = 300; // khớp MAX_QUESTION trong prompts
/** Còn ít hơn chừng này chữ thì không hỏi thêm nữa. */
export const MIN_ROOM_CHARS = 50;

/** Cắt chữ vừa gõ cho vừa cả ô answers (đã thêm lượt này), tối đa MAX_ANSWER_UI chữ. Đo đúng như lúc lưu. */
export function clipToBudget(answers: { qa: Qa[] } | undefined, question: string, text: string): string {
  const start = noHalfPair(text.slice(0, MAX_ANSWER_UI));
  const fits = (n: number) => jsonBytes(recorded(answers, question, start.slice(0, n))) <= MAX_JSON_BYTES;
  if (fits(start.length)) return start;
  let low = 0; // luôn vừa (hoặc là chuỗi rỗng)
  let high = start.length; // luôn không vừa
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return noHalfPair(start.slice(0, low));
}

/** Còn chỗ cho ít nhất chừng này chữ nữa (sau chữ đã gõ). */
export function roomLeft(answers: { qa: Qa[] } | undefined, question: string, text: string): number {
  const left = MAX_JSON_BYTES - jsonBytes(recorded(answers, question, text));
  return Math.max(0, Math.min(MAX_ANSWER_UI - text.length, Math.floor(left / WORST_BYTES_PER_CHAR)));
}

/** Còn đủ chỗ để hỏi tiếp một câu (tính câu hỏi dài nhất và dư chỗ cho JSON) không? */
export const hasRoom = (answers: { qa: Qa[] } | undefined): boolean => roomLeft(answers, "ệ".repeat(MAX_QUESTION_CHARS), "") >= MIN_ROOM_CHARS;

/** Câu báo "quá lớn" của lớp lưu (jobs.ts). */
export const isTooBig = (message: string | null): boolean => message?.startsWith("Ô này quá lớn") ?? false;

/** Hiện sau khi máy khác vừa ghi đè phần đang sửa: nói rõ màn hình đã đổi sang bản của máy kia. */
export const STALE_NOTE = "Máy khác vừa đổi phần này. Màn hình đang hiện bản mới nhất từ máy đó. Xem lại, sửa trên bản này rồi bấm lưu.";

// ---------- Token ----------

/** Token đã lưu chỉ hiện đuôi 4 ký tự; token ngắn thì không hiện gì. */
export const maskToken = (token: string): string => `••••${token.length >= 8 ? token.slice(-4) : ""}`;
