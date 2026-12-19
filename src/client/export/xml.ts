// Chữ không đáng tin đi vào XML (DOCX): mọi chữ phải qua `xmlText`, không có đường nào khác.
// Hai việc: (1) thoát & < > " ' để chữ không đóng thẻ rồi mở thẻ khác; (2) bỏ ký tự XML 1.0 CẤM (U+0000 đến U+0008, U+000B,
// U+000C, U+000E đến U+001F, U+FFFE, U+FFFF, nửa cặp thay thế lẻ). XML 1.0 không cho các ký tự này xuất hiện, kể cả dạng
// `&#1;`, nên không "thoát" được: chỉ có thể bỏ. Giữ lại thì Word báo file hỏng.

export const escapeXml = (text: string): string =>
  text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[ch]!);

const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export const xmlText = (text: string): string => escapeXml(text.replace(FORBIDDEN, ""));
