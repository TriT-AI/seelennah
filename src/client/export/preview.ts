// Vẽ file PDF vừa tạo lên canvas để người dùng xem TRƯỚC khi lưu hay gửi. Chỉ tải khi cần (import động): pdf.js nặng khoảng 2 MB.
//
// Mối đe dọa và cách chặn:
//  - Xem một đằng, gửi một nẻo: hàm này nhận đúng `File` sẽ được chia sẻ và đọc lại byte của nó, không dựng lại từ bản soạn.
//  - Nhúng PDF bằng iframe hay object phải nới CSP (`frame-src blob:`), và trình xem của hệ thống chạy được link, form, JavaScript trong file.
//    Canvas chỉ có điểm ảnh: chữ của AI hay của tin tuyển dụng không thành HTML, link hay lệnh.
//  - Bộ đọc PDF là mã phức tạp, từng có lỗ hổng khi mở PDF lạ. Ở đây nó CHỈ được mở file do chính app vừa tạo. Đừng dùng nó cho file người khác gửi.
//  - Rò nội dung: mọi thứ chạy trên máy, worker là file tĩnh cùng origin, không tải phông hay bảng mã từ nơi khác.
import { getDocument, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import PdfWorker from "pdfjs-dist/legacy/build/pdf.worker.mjs?worker";

/** Khoảng 200 dpi cho A4: phóng to gấp đôi trên iPhone vẫn nét, mà mỗi trang dưới 4 triệu điểm ảnh (iOS giới hạn bộ nhớ canvas). */
const WIDTH = 1654;
/** Thư 1 trang, CV tối đa 2 trang (pdf.ts). Nhiều hơn là có gì đó sai. */
const MAX_PAGES = 2;

export type PreviewPage = { canvas: HTMLCanvasElement; /** Chữ đọc lại TỪ FILE, cho trình đọc màn hình. */ text: string };

export async function renderPdf(file: File): Promise<PreviewPage[]> {
  const worker = PDFWorker.create({ port: new PdfWorker() });
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    worker,
    disableFontFace: true, // vẽ nét chữ từ phông nhúng trong file; không tạo @font-face (CSP không có font-src)
    useSystemFonts: false,
    useWasm: false,
    enableXfa: false,
    stopAtErrors: true,
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) throw new Error("too_many_pages");
    const pages: PreviewPage[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: WIDTH / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const { items } = await page.getTextContent();
      pages.push({ canvas, text: items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : "")).join("") });
    }
    return pages;
  } finally {
    await task.destroy().catch(() => {});
    worker.destroy();
  }
}
