// Phông nhúng vào PDF: Arimo Regular và Bold (SIL Open Font License 1.1, giấy phép ở src/client/fonts/OFL.txt).
// Arimo cùng số đo với Arial và có đủ chữ latin, latin-ext, vietnamese, nên "Trương Thị Ánh" và ä ö ü ß in đúng.
//
// Nguồn (kho googlefonts/arimo, bản cố định theo commit, không theo nhánh):
//   https://raw.githubusercontent.com/googlefonts/arimo/22e482e2ce0ebb2e6f88ba49d029d60f558d5d67/fonts/ttf/Arimo-Regular.ttf
//   https://raw.githubusercontent.com/googlefonts/arimo/22e482e2ce0ebb2e6f88ba49d029d60f558d5d67/fonts/ttf/Arimo-Bold.ttf
//   https://raw.githubusercontent.com/googlefonts/arimo/22e482e2ce0ebb2e6f88ba49d029d60f558d5d67/OFL.txt
// Git blob của từng file khớp với GitHub API ở commit đó. SHA-256 (cũng được kiểm lại lúc chạy, xem `checkFont`):
//   Arimo-Regular.ttf  41b22bc8f0b51f932825d37bc55b5eb6ba67dfe599a626e4aff2b43b624f9f8c
//   Arimo-Bold.ttf     d7a8b187cf8444d4cfee102e8eae9e3043682fd5106d5d33ed677fe268a0e2ba
//   OFL.txt            c46fda6859efb80c0a3c1faa868908a3d2fcb26eb7fd9602d73bebeec21bca3a
//
// CSP của app không có `font-src`, nên phông web (@font-face) bị chặn. Ở đây phông chỉ được đọc thành BYTE bằng `fetch`
// cùng origin (connect-src 'self'), rồi pdf-lib nhúng vào file. Không CDN, không phông hệ thống (máy mỗi người mỗi khác).
import boldUrl from "../fonts/Arimo-Bold.ttf?url";
import regularUrl from "../fonts/Arimo-Regular.ttf?url";

export type FontBytes = { regular: Uint8Array; bold: Uint8Array };

export const FONT_SHA256 = {
  regular: "41b22bc8f0b51f932825d37bc55b5eb6ba67dfe599a626e4aff2b43b624f9f8c",
  bold: "d7a8b187cf8444d4cfee102e8eae9e3043682fd5106d5d33ed677fe268a0e2ba",
} as const;

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");

/** Phông tải về có đúng là file đã ghim không (cache hỏng, proxy đổi nội dung). Sai thì không dùng. */
export async function checkFont(bytes: Uint8Array, expected: string): Promise<boolean> {
  return hex(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>)) === expected;
}

async function load(url: string, expected: string): Promise<Uint8Array> {
  const response = await fetch(url, { credentials: "omit" });
  if (!response.ok) throw new Error("font_failed");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!(await checkFont(bytes, expected))) throw new Error("font_failed");
  return bytes;
}

export async function loadFonts(): Promise<FontBytes> {
  const [regular, bold] = await Promise.all([load(regularUrl, FONT_SHA256.regular), load(boldUrl, FONT_SHA256.bold)]);
  return { regular, bold };
}
