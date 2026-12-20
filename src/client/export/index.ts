// Cổng vào duy nhất của phần xuất file. Chỉ màn xuất gọi, qua `import("../export")`, nên pdf-lib, fontkit, fflate và hai
// file phông nằm trong chunk riêng và chỉ tải khi người dùng mở màn xuất (chunk chính không có chúng).
import type { CvDoc, LetterDoc } from "../../jobs/document";
import { cvDocx, letterDocx } from "./docx";
import { type FontBytes, loadFonts } from "./fonts";
import { cvPdf, letterPdf, missingChars, textsOf } from "./pdf";
import { asFile } from "./save";

export type Kind = "letter" | "cv";
export type Format = "pdf" | "docx";

const MIME = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } as const;
const isLetter = (doc: LetterDoc | CvDoc): doc is LetterDoc => "recipient" in doc;

/**
 * Tạo file ngay trên máy. Không có request nào: phông đọc bằng fetch cùng origin tới file tĩnh (không mang dữ liệu người
 * dùng), còn chữ của tài liệu không bao giờ rời hàm này. Ném `too_long`, `missing_chars`, `font_failed`, `bad_document`.
 */
export async function buildFile(kind: Kind, format: Format, doc: LetterDoc | CvDoc, name: string, fonts: () => Promise<FontBytes> = loadFonts): Promise<File> {
  if (isLetter(doc) !== (kind === "letter")) throw new Error("bad_document");
  let bytes: Uint8Array;
  if (format === "docx") bytes = isLetter(doc) ? letterDocx(doc) : cvDocx(doc as CvDoc);
  else bytes = isLetter(doc) ? await letterPdf(doc, await fonts()) : await cvPdf(doc as CvDoc, await fonts());
  return asFile(bytes, name, MIME[format]);
}

/** Các ký tự phông PDF không có trong tài liệu (để nói cho người dùng biết chữ nào cần sửa). */
export async function unprintable(doc: LetterDoc | CvDoc, fonts: () => Promise<FontBytes> = loadFonts): Promise<string[]> {
  return missingChars(textsOf(doc), await fonts());
}

export { shareOrDownload } from "./save";
