// Nội dung một hộp "Việc mới" (khuôn trong docs/protocol.md, mục "Tự động"). Thuần: server dựng bằng `inboxPayload` rồi niêm phong;
// máy người dùng mở ra rồi PHẢI kiểm lại (parseJobAd cho các trường của tin, luật điểm và lý do) trước khi hiện, vì server và nguồn không đáng tin.
import type { JobAd } from "./ads";
import type { Score } from "./scoring";

export type InboxPayload = {
  v: 1; id: string; source: JobAd["source"]; title: string; company: string; location: string; url: string; posted: string;
  score: number; reasons: string[];
};

/** Thứ tự khóa cố định (test so khuôn). Chỉ các trường này đi vào hộp: không `text`, không `tags`, không `remote`. */
export function inboxPayload(ad: JobAd, result: Score): InboxPayload {
  return {
    v: 1, id: ad.id, source: ad.source, title: ad.title, company: ad.company, location: ad.location, url: ad.url, posted: ad.posted,
    score: result.score, reasons: result.reasons,
  };
}
