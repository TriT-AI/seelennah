// Dựng PDF thư và CV TRÊN MÁY bằng pdf-lib. Không gọi mạng, không gửi gì lên server.
//
// Vì sao chữ không đáng tin (do AI viết, hoặc chép từ tin tuyển dụng) không "tiêm" được vào file: pdf-lib không ghép chữ vào
// cú pháp PDF. `drawText` đổi từng ký tự thành MÃ GLYPH của phông nhúng, rồi ghi mã đó vào luồng nội dung. Một đoạn như
// ") Tj /OpenAction << /S /JavaScript ... >>" chỉ thành các hình chữ trên giấy. Ngoài ra file không có link, form, file đính kèm
// hay JavaScript, và siêu dữ liệu chỉ có tiêu đề và tên (không `Producer`, không `Creator`, không ngày tạo).
// Phông thiếu chữ thì NÉM LỖI thay vì in ô vuông; thư quá 1 trang hay CV quá 2 trang cũng ném lỗi thay vì cắt chữ.
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { CvDoc, LetterDoc } from "../../jobs/document";
import { wrapText } from "../../jobs/wrap";
import type { FontBytes } from "./fonts";

const MM = 72 / 25.4;
const PAGE = { w: 595.28, h: 841.89 };
const mm = (v: number) => v * MM;
const INK = rgb(0.07, 0.07, 0.07);

type Fonts = { regular: PDFFont; bold: PDFFont };

/** Mọi chuỗi của tài liệu: dùng để kiểm phông có đủ chữ trước khi vẽ. */
export const textsOf = (doc: LetterDoc | CvDoc): string[] =>
  "recipient" in doc
    ? [...doc.sender, doc.returnLine, ...doc.recipient, doc.placeDate, doc.subject, doc.salutation, ...doc.paragraphs, doc.closing, doc.name, doc.title]
    : [doc.title, doc.name, ...doc.contact, doc.headline ?? "", doc.skillsHeading, ...doc.sections.flatMap((s) => [s.heading, ...s.rows.flatMap((r) => [r.dates, r.title, r.org, ...r.lines])]), ...doc.skills.flatMap((s) => [s.label, s.text])];

/** Các ký tự phông không có (không lặp lại). Xuống dòng và tab không tính. */
export async function missingChars(texts: string[], fonts: FontBytes): Promise<string[]> {
  const regular = fontkit.create(fonts.regular), bold = fontkit.create(fonts.bold);
  const out = new Set<string>();
  for (const text of texts) {
    for (const ch of text) {
      if (ch === "\n" || ch === "\t") continue;
      const cp = ch.codePointAt(0)!;
      if (!regular.hasGlyphForCodePoint(cp) || !bold.hasGlyphForCodePoint(cp)) out.add(ch);
    }
  }
  return [...out];
}

async function start(doc: LetterDoc | CvDoc, bytes: FontBytes): Promise<{ pdf: PDFDocument; fonts: Fonts }> {
  if ((await missingChars(textsOf(doc), bytes)).length > 0) throw new Error("missing_chars");
  const pdf = await PDFDocument.create({ updateMetadata: false }); // không tự ghi Producer, Creator, ngày
  pdf.registerFontkit(fontkit);
  pdf.setTitle(doc.title);
  pdf.setAuthor(doc.name);
  pdf.setLanguage(doc.langTag);
  const fonts = { regular: await pdf.embedFont(bytes.regular, { subset: true }), bold: await pdf.embedFont(bytes.bold, { subset: true }) };
  return { pdf, fonts };
}

/** Bút vẽ một trang: tọa độ tính bằng mm từ mép TRÊN (PDF tính từ mép dưới nên đổi ở đây một nơi). */
const pen = (page: PDFPage, fonts: Fonts) => ({
  text(text: string, x: number, baseline: number, size: number, bold = false) {
    if (text === "") return;
    page.drawText(text, { x: mm(x), y: PAGE.h - mm(baseline), size, font: bold ? fonts.bold : fonts.regular, color: INK });
  },
});

const measure = (font: PDFFont, size: number) => (s: string) => font.widthOfTextAtSize(s, size);
const lines = (text: string, font: PDFFont, size: number, widthMm: number) => wrapText(text, mm(widthMm), measure(font, size));

/** Cỡ chữ lớn nhất (từ `size` xuống `min`, bước 0,5) mà `text` vừa `widthMm`; không cỡ nào vừa thì null. */
function fitSize(text: string, font: PDFFont, size: number, min: number, widthMm: number): number | null {
  for (let s = size; s >= min; s -= 0.5) if (font.widthOfTextAtSize(text, s) <= mm(widthMm)) return s;
  return null;
}

/**
 * Thư theo DIN 5008 Form B (lề trái 25 mm, phải 20 mm). Người gửi ở khối bên phải (y 20), cửa sổ địa chỉ ở x 20, y 45,
 * ngày ở x 125, y 50, tiêu đề đậm ở y 100. Chữ 11 pt, dòng cao 1,25 lần. Không in dấu gấp giấy.
 */
export async function letterPdf(doc: LetterDoc, bytes: FontBytes): Promise<Uint8Array> {
  const { pdf, fonts } = await start(doc, bytes);
  const page = pdf.addPage([PAGE.w, PAGE.h]);
  const draw = pen(page, fonts);
  const SIZE = 11, STEP = (SIZE * 1.25) / MM; // bước dòng, mm
  const LEFT = 25, WIDTH = 165, BOTTOM = 297 - 20;

  // Mọi dòng phải nằm trong lề của nó: khối người gửi rộng 65 mm (x 125 tới 190), cửa sổ địa chỉ rộng 85 mm. Dòng dài thì ngắt
  // dòng; hết chỗ thì báo `line_too_long` chứ không in tràn ra ngoài mép giấy (bị cắt khi in mà không ai thấy) hay đè lên ngày.
  const sender = doc.sender.slice(0, 6).flatMap((line, i) => lines(line, i === 0 ? fonts.bold : fonts.regular, 10, 65).map((text) => ({ text, bold: i === 0 })));
  if (sender.length > 7) throw new Error("line_too_long");
  sender.forEach(({ text, bold }, i) => draw.text(text, 125, 22 + i * 4.6, 10, bold));
  const returnSize = fitSize(doc.returnLine, fonts.regular, 8, 6, 85);
  if (returnSize !== null) draw.text(doc.returnLine, 20, 49, returnSize); // dòng gửi trả chỉ là tiện: không vừa thì bỏ, địa chỉ đã có ở khối người gửi
  const recipient = doc.recipient.slice(0, 5).flatMap((line) => lines(line, fonts.regular, SIZE, 85));
  if (recipient.length > 6) throw new Error("line_too_long");
  recipient.forEach((line, i) => draw.text(line, 20, 66 + i * STEP, SIZE));
  const dateSize = fitSize(doc.placeDate, fonts.regular, SIZE, 8, 65);
  if (dateSize === null) throw new Error("line_too_long");
  draw.text(doc.placeDate, 125, 54, dateSize);

  let y = 104;
  for (const line of lines(doc.subject, fonts.bold, SIZE, WIDTH)) { draw.text(line, LEFT, y, SIZE, true); y += STEP; }
  y += STEP;
  const block = (text: string) => {
    for (const line of lines(text, fonts.regular, SIZE, WIDTH)) {
      if (y > BOTTOM) throw new Error("too_long"); // không cắt chữ, không sang trang 2: thư là MỘT trang
      draw.text(line, LEFT, y, SIZE);
      y += STEP;
    }
    y += STEP; // một dòng trống sau mỗi khối
  };
  block(doc.salutation);
  for (const paragraph of doc.paragraphs) block(paragraph);
  block(doc.closing);
  y += STEP * 2; // chỗ ký tay
  block(doc.name);
  return pdf.save();
}

/**
 * CV: tên 16 pt đậm, cột ngày ở x 25, nội dung ở x 70 (rộng 120). Mỗi câu thành tích có dấu "•" (ký tự có trong phông), chữ thụt vào 4 mm.
 * Đầu mục luôn cùng trang với mục đầu tiên của nó. Một mục vừa một trang thì không bị cắt đôi giữa hai trang. Quá 2 trang thì thử lại với chữ 10 pt,
 * vẫn quá thì ném `too_long`.
 */
export async function cvPdf(doc: CvDoc, bytes: FontBytes): Promise<Uint8Array> {
  try {
    return await drawCv(doc, bytes, 10.5);
  } catch (error) {
    if (!(error instanceof Error) || error.message !== "too_long") throw error;
    return drawCv(doc, bytes, 10);
  }
}

async function drawCv(doc: CvDoc, bytes: FontBytes, SIZE: number): Promise<Uint8Array> {
  const { pdf, fonts } = await start(doc, bytes);
  const STEP = (SIZE * 1.3) / MM;
  const DATE_X = 25, TEXT_X = 70, TEXT_W = 120, BULLET = 4, ORG_GAP = 1.5, HEAD = 9, TOP = 20, BOTTOM = 297 - 18;
  let page: PDFPage, draw: ReturnType<typeof pen>, y = TOP, pages = 0;
  const newPage = () => {
    if (++pages > 2) throw new Error("too_long");
    page = pdf.addPage([PAGE.w, PAGE.h]);
    draw = pen(page, fonts);
    y = TOP;
  };
  newPage();
  const room = (height: number) => { if (y + height > BOTTOM) newPage(); };

  // Tên và dòng liên hệ cũng ngắt dòng trong lề (165 mm): email 120 ký tự không được chạy ra ngoài mép giấy.
  const nameLines = lines(doc.name, fonts.bold, 16, 165);
  nameLines.forEach((line, i) => draw!.text(line, DATE_X, y + 5 + i * 7, 16, true));
  y += 12 + (nameLines.length - 1) * 7;
  for (const line of doc.contact.flatMap((item) => lines(item, fonts.regular, 10, 165))) { room(4.6); draw!.text(line, DATE_X, y, 10); y += 4.6; }
  y += 3;
  if (doc.headline) {
    for (const line of lines(doc.headline, fonts.regular, SIZE, 165)) { room(STEP); draw!.text(line, DATE_X, y, SIZE); y += STEP; }
    y += 3;
  }

  for (const section of doc.sections) {
    section.rows.forEach((row, index) => {
      const title = lines(row.title, fonts.bold, SIZE, TEXT_W);
      const org = lines(row.org, fonts.regular, SIZE, TEXT_W);
      const body = row.lines.map((line) => lines(line, fonts.regular, SIZE, TEXT_W - BULLET));
      const height = (title.length + org.length + body.reduce((n, b) => n + b.length, 0)) * STEP + (body.length > 0 ? ORG_GAP + body.length * 1.5 : 0);
      const head = index === 0 ? HEAD : 0;
      // Vừa một trang thì dời cả mục sang trang mới; dài hơn một trang thì để chảy qua trang, từng dòng.
      if (head + height <= BOTTOM - TOP) room(head + height);
      else room(head + STEP * 3);
      if (index === 0) { draw!.text(section.heading, DATE_X, y + 2, 12, true); y += HEAD; }
      const dates = lines(row.dates, fonts.regular, SIZE, 42);
      room(STEP);
      const top = y;
      dates.forEach((line, i) => draw!.text(line, DATE_X, top + i * STEP, SIZE));
      for (const line of title) { room(STEP); draw!.text(line, TEXT_X, y, SIZE, true); y += STEP; }
      for (const line of org) { room(STEP); draw!.text(line, TEXT_X, y, SIZE); y += STEP; }
      if (body.length > 0) y += ORG_GAP;
      for (const paragraph of body) {
        paragraph.forEach((line, i) => {
          room(STEP);
          if (i === 0) draw!.text("•", TEXT_X, y, SIZE);
          draw!.text(line, TEXT_X + BULLET, y, SIZE);
          y += STEP;
        });
        y += 1.5;
      }
      y += 4;
    });
  }

  if (doc.skills.length > 0) {
    doc.skills.forEach((skill, index) => {
      const label = lines(skill.label, fonts.bold, SIZE, 42);
      const text = lines(skill.text, fonts.regular, SIZE, TEXT_W);
      room((index === 0 ? HEAD : 0) + Math.max(label.length, text.length) * STEP);
      if (index === 0) { draw!.text(doc.skillsHeading, DATE_X, y + 2, 12, true); y += HEAD; }
      const top = y;
      label.forEach((line, i) => draw!.text(line, DATE_X, top + i * STEP, SIZE, true));
      for (const line of text) { room(STEP); draw!.text(line, TEXT_X, y, SIZE); y += STEP; }
      y = Math.max(y, top + label.length * STEP) + 2;
    });
  }
  return pdf.save();
}
