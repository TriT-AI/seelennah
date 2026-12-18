// Logic thuần của màn Tìm việc: chọn bước, đọc file CV, đếm chữ, làm sạch câu trả lời.
// Không import React hay gọi mạng, để test chạy được trong Node.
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
/** "Bỏ qua" vẫn ghi một lượt (có chữ, không rỗng) để AI biết đã hỏi và lượt hỏi không bị lặp. */
export const SKIPPED = "(bỏ qua)";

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

// ---------- Token ----------

/** Token đã lưu chỉ hiện đuôi 4 ký tự; token ngắn thì không hiện gì. */
export const maskToken = (token: string): string => `••••${token.length >= 8 ? token.slice(-4) : ""}`;
