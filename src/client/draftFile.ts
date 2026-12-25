// Tạo file từ bản soạn, kèm câu báo lỗi cho người dùng. Màn xem lại (xem thử) và màn xuất dùng chung, nên hai nơi luôn ra cùng một file.
import { cvDoc, fileName, letterDoc } from "../jobs/document";
import type { Contact, Draft } from "../jobs/draft";
import { WRITING } from "../jobs/writing";
import { userError } from "./errors";
import type { Format, Kind } from "./export";

const NO_CONTACT: Contact = { name: "", street: "", city: "", email: "", phone: "" };

/** `contact` thiếu thì đầu trang để trống: chỉ dùng cho xem thử. Màn xuất chặn trước khi gọi (exportBlockers). */
export async function draftFile(kind: Kind, format: Format, draft: Draft, contact: Contact = NO_CONTACT): Promise<File> {
  const doc = kind === "letter" ? letterDoc(draft, contact, new Date()) : cvDoc(draft, contact);
  const name = fileName(kind, WRITING[draft.lang], contact.name, draft.company, format);
  const lib = await import("./export");
  try {
    return await lib.buildFile(kind, format, doc, name);
  } catch (e) {
    const code = e instanceof Error ? e.message : "";
    if (code === "too_long") throw userError(kind === "letter" ? "Thư quá 1 trang A4. Rút gọn." : "CV quá 2 trang A4. Rút gọn.");
    if (code === "missing_chars") {
      const chars = (await lib.unprintable(doc)).join(" ");
      throw userError(`Phông không có các chữ: ${chars}. Sửa ở “Thông tin liên hệ” hay “Xem lại bản soạn”, hoặc xuất Word.`);
    }
    if (code === "line_too_long") throw userError("Địa chỉ hay tên công ty quá dài cho đầu thư. Rút gọn hoặc xuất Word.");
    if (code === "font_failed") throw userError("Chưa tải được phông. Thử lại.");
    throw userError("Không tạo được file. Thử lại nhé.");
  }
}
