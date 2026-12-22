// Nội dung một hộp "Việc mới" (khuôn trong docs/protocol.md, mục "Tự động"). Thuần: server dựng bằng `inboxPayload` rồi niêm phong;
// máy người dùng mở ra rồi PHẢI kiểm lại (parseJobAd cho các trường của tin, luật điểm và lý do) trước khi hiện, vì server và nguồn không đáng tin.
import { type JobAd, parseJobAd } from "./ads";
import { MAX_REASONS, reasonOf, type Score } from "./scoring";

export type InboxPayload = {
  v: 1 | 2; id: string; source: JobAd["source"]; title: string; company: string; location: string; url: string; posted: string;
  score: number; reasons: string[];
  /** Chỉ ở v2: mô tả đầy đủ đã nén (`deflateText`). */
  z?: string;
};

/** Trần của `z`. 9.000 byte chữ thường nén còn khoảng một nửa; chữ không nén được thì gửi hộp v1. */
export const MAX_PACKED = 8000;
const PACKED = /^[\w-]+$/;

/** Thứ tự khóa cố định (test so khuôn). Chỉ các trường này đi vào hộp: không `text`, không `tags`, không `remote`. */
export function inboxPayload(ad: JobAd, result: Score, z?: string): InboxPayload {
  return {
    v: z ? 2 : 1, id: ad.id, source: ad.source, title: ad.title, company: ad.company, location: ad.location, url: ad.url, posted: ad.posted,
    score: result.score, reasons: result.reasons, ...(z && { z }),
  };
}

const PAYLOAD_KEYS = ["v", "id", "source", "title", "company", "location", "url", "posted", "score", "reasons"];

/**
 * Máy người dùng kiểm lại nội dung hộp đã mở, KHÔNG tin server. Vì sao: server niêm phong được hộp cho khóa công khai của ta (nó có
 * khóa đó), nên "mở được" chỉ chứng tỏ hộp do ai đó biết khóa công khai tạo ra, không chứng tỏ nội dung đáng tin. Một server bị chiếm
 * (hay bản lỗi) có thể nhét tin giả: link `javascript:` hay trỏ host lạ, điểm 9999, lý do chứa ký tự ẩn để lừa mắt.
 *
 * Khuôn nghiêm, đúng khuôn `inboxPayload`: đủ và chỉ mười khóa với `v` = 1, hay thêm đúng `z` với `v` = 2. `z` ở đây chỉ kiểm hình
 * dạng; giải nén (có trần) và kiểm chữ là việc của người gọi (`inflateText`). Các trường của tin đi qua `parseJobAd` (link phải https và
 * đúng host của nguồn, ký tự ẩn bị từ chối); hộp không mang `remote`, `tags`, `text` nên điền giá trị rỗng để dùng chung một bộ
 * kiểm. Điểm là số nguyên 0 đến 100. Lý do qua đúng bộ kiểm của `parseScores` (`reasonOf`, tối đa 3) và phải ở sẵn dạng chuẩn
 * (đã cắt, NFC), vì hộp đúng khuôn do `inboxPayload` dựng từ kết quả `parseScores`; thêm luật `autoRun` đã áp: không `<` hay `>`.
 * Sai một chỗ thì trả `null` (bỏ cả hộp), không sửa.
 */
export function parseInboxPayload(value: unknown): { ad: JobAd; score: number; reasons: string[]; z?: string } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return null;
  const keys = Object.keys(value);
  const { v, id, source, title, company, location, url, posted, score, reasons, z } = value as Record<string, unknown>;
  if (v !== 1 && v !== 2) return null;
  const expected = v === 2 ? [...PAYLOAD_KEYS, "z"] : PAYLOAD_KEYS;
  if (keys.length !== expected.length || keys.some((key) => !expected.includes(key))) return null;
  if (v === 2 && (typeof z !== "string" || z.length > MAX_PACKED || !PACKED.test(z))) return null;
  if (typeof score !== "number" || !Number.isInteger(score) || score < 0 || score > 100) return null;
  if (!Array.isArray(reasons) || reasons.length > MAX_REASONS) return null;
  const clean: string[] = [];
  for (const reason of reasons) {
    const text = reasonOf(reason);
    if (text === null || text !== reason || /[<>]/.test(text)) return null;
    clean.push(text);
  }
  const ad = parseJobAd({ id, source, title, company, location, remote: null, url, posted, tags: [], text: "" });
  return ad ? { ad, score, reasons: clean, ...(v === 2 && { z: z as string }) } : null;
}
