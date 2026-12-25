import { PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfSandbox from "./pdfSandbox?worker";

/** Mỗi file một worker mới, xong là tắt hẳn: mã độc lọt vào từ file này không còn sống để đọc file sau. */
export function startPdfWorker(): { worker: PDFWorker; stop: () => void } {
  const port = new PdfSandbox();
  const worker = PDFWorker.create({ port });
  // `worker.destroy()` không tắt cổng do mình đưa vào, nên phải tự tắt.
  return { worker, stop: () => { worker.destroy(); port.terminate(); } };
}
