// Đọc CHỮ từ một PDF người dùng chọn (CV). Chỉ tải khi cần (import động).
//
// PDF là file lạ, kể cả khi người dùng tự chọn: "mẫu CV" có thể do người khác gửi. Vì vậy:
//  - Phân tích trong worker đã bị tước quyền (lockdown.ts), giới hạn cỡ, số trang, số chữ và thời gian; quá hạn thì tắt worker.
//  - Chỉ lấy chữ. Không vẽ trang, không chạy JavaScript, form hay link trong file, không tải gì từ địa chỉ trong file.
//  - Chữ trong PDF có thể vô hình (trắng trên trắng, cỡ 0) để chèn lệnh cho AI. Chữ lấy ra hiện nguyên trong ô CV
//    cho người dùng đọc và sửa; app không tự lưu, không tự gửi đi.
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { MAX_CV } from "../../jobs/prompts";
import { userError } from "../errors";
import { startPdfWorker } from "./worker";
import { MAX_PDF_PAGES, isPdf, tidy } from "./text";

export const PDF_TIMEOUT_MS = 20_000;
/** Dài hơn hạn mức CV một chút là đủ để báo "CV dài quá"; lấy thêm chỉ tốn bộ nhớ. */
const MAX_TEXT = MAX_CV * 2;

export async function readPdfText(file: File): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(data)) throw userError("File này không phải PDF. Hãy dán chữ.");
  const { worker, stop } = startPdfWorker();
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(userError("PDF này đọc quá lâu. Hãy dán chữ.")), PDF_TIMEOUT_MS); });
  try {
    return await Promise.race([extract(data, worker), late]);
  } catch (error) {
    if (error instanceof Error && error.name === "UserError") throw error;
    // Không chép lỗi của pdf.js ra ngoài: câu lỗi có thể chứa chữ trong file.
    throw userError(error instanceof Error && error.name === "PasswordException" ? "PDF có mật khẩu. Lưu bản không khóa rồi chọn lại." : "Không đọc được PDF này. Hãy dán chữ.");
  } finally {
    clearTimeout(timer!);
    stop();
  }
}

async function extract(data: Uint8Array, worker: ReturnType<typeof startPdfWorker>["worker"]): Promise<string> {
  const task = getDocument({
    data, worker, useWorkerFetch: false, useWasm: false, enableXfa: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0,
  });
  const pdf = await task.promise;
  if (pdf.numPages > MAX_PDF_PAGES) throw userError(`PDF quá ${MAX_PDF_PAGES} trang. Dán phần chính.`);
  let text = "";
  for (let n = 1; n <= pdf.numPages && text.length < MAX_TEXT; n++) {
    // Đọc từng mẻ để dừng được giữa trang: một trang nén nhỏ có thể bung ra hàng triệu chữ.
    const reader = (await pdf.getPage(n)).streamTextContent().getReader();
    while (text.length < MAX_TEXT) {
      const { value, done } = await reader.read();
      if (done) break;
      for (const item of value.items) if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
    }
    text += "\n\n";
  }
  const clean = tidy(text);
  if (clean === "") throw userError("PDF này không có chữ (có thể là ảnh chụp). Hãy dán chữ.");
  return clean;
}
