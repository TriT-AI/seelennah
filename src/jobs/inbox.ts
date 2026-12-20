// Nội dung một hộp "Việc mới" (khuôn trong docs/protocol.md, mục "Tự động"). Thuần: server dựng bằng `inboxPayload` rồi niêm phong;
// máy người dùng mở ra rồi PHẢI kiểm lại (parseJobAd cho các trường của tin, luật điểm và lý do) trước khi hiện, vì server và nguồn không đáng tin.
import { type JobAd, parseJobAd } from "./ads";
import { MAX_REASONS, reasonOf, type Score } from "./scoring";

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

const PAYLOAD_KEYS = ["v", "id", "source", "title", "company", "location", "url", "posted", "score", "reasons"];

/**
 * Máy người dùng kiểm lại nội dung hộp đã mở, KHÔNG tin server. Vì sao: server niêm phong được hộp cho khóa công khai của ta (nó có
 * khóa đó), nên "mở được" chỉ chứng tỏ hộp do ai đó biết khóa công khai tạo ra, không chứng tỏ nội dung đáng tin. Một server bị chiếm
 * (hay bản lỗi) có thể nhét tin giả: link `javascript:` hay trỏ host lạ, điểm 9999, lý do chứa ký tự ẩn để lừa mắt.
 *
 * Khuôn nghiêm, đúng khuôn `inboxPayload`: đủ và chỉ mười khóa, `v` = 1. Các trường của tin đi qua `parseJobAd` (link phải https và
 * đúng host của nguồn, ký tự ẩn bị từ chối); hộp không mang `remote`, `tags`, `text` nên điền giá trị rỗng để dùng chung một bộ
 * kiểm. Điểm là số nguyên 0 đến 100. Lý do qua đúng bộ kiểm của `parseScores` (`reasonOf`, tối đa 3) và phải ở sẵn dạng chuẩn
 * (đã cắt, NFC), vì hộp đúng khuôn do `inboxPayload` dựng từ kết quả `parseScores`; thêm luật `autoRun` đã áp: không `<` hay `>`.
 * Sai một chỗ thì trả `null` (bỏ cả hộp), không sửa.
 */
export function parseInboxPayload(value: unknown): { ad: JobAd; score: number; reasons: string[] } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const keys = Object.keys(value);
  if (keys.length !== PAYLOAD_KEYS.length || keys.some((key) => !PAYLOAD_KEYS.includes(key))) return null;
  const { v, id, source, title, company, location, url, posted, score, reasons } = value as Record<string, unknown>;
  if (v !== 1) return null;
  if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 100) return null;
  if (!Array.isArray(reasons) || reasons.length > MAX_REASONS) return null;
  const clean: string[] = [];
  for (const reason of reasons) {
    const text = reasonOf(reason);
    if (text === null || text !== reason || /[<>]/.test(text)) return null;
    clean.push(text);
  }
  const ad = parseJobAd({ id, source, title, company, location, remote: null, url, posted, tags: [], text: "" });
  return ad ? { ad, score, reasons: clean } : null;
}
