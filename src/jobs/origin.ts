// Tin gốc của từng bản soạn, để mở lại bản soạn hôm khác vẫn tới được chỗ nộp. Nằm trong ô mã hóa `settings` (src/client/jobs.ts).
// Vì sao không nằm trong bản soạn: `parseDraft` từ chối trường lạ, nên máy còn chạy bản app cũ sẽ báo "không đọc được". Ô `settings`
// thì bản cũ đọc được dù có gì bên trong, và chưa bao giờ ghi.
//
// Đọc từ ô vẫn là dữ liệu KHÔNG đáng tin: từng mục đi qua `parseJobAd` (link chỉ https, đúng host của nguồn). Mục hỏng bị bỏ riêng,
// không bao giờ làm cả ô thành "không đọc được": đây chỉ là đường tắt, không đáng để khóa cả Tìm việc.
import { parseJobAd, type JobAd, type SourceName } from "./ads";
import { DRAFT_ID, MAX_DRAFTS } from "./draft";
import { isPlainObject, jsonBytes } from "./frame";

export type Origin = { draft: string; id: string; source: SourceName; title: string; company: string; location: string; url: string };

/** Chừa chỗ dưới trần 32.000 byte của một ô. */
export const MAX_ORIGINS_BYTES = 30_000;
const KEYS = 7;

const asAd = ({ id, source, title, company, location, url }: Record<string, unknown>): JobAd | null =>
  parseJobAd({ id, source, title, company, location, remote: null, url, posted: "", tags: [], text: "" });

function parseOrigin(raw: unknown): Origin | null {
  if (!isPlainObject(raw) || Object.keys(raw).length !== KEYS || typeof raw.draft !== "string" || !DRAFT_ID.test(raw.draft)) return null;
  const ad = asAd(raw);
  return ad && { draft: raw.draft, id: ad.id, source: ad.source, title: ad.title, company: ad.company, location: ad.location, url: ad.url };
}

export function parseOrigins(value: unknown): Origin[] {
  if (!Array.isArray(value)) return [];
  const out = new Map<string, Origin>();
  for (const raw of value.slice(0, MAX_DRAFTS)) {
    const origin = parseOrigin(raw);
    if (origin && !out.has(origin.draft)) out.set(origin.draft, origin);
  }
  return [...out.values()];
}

/** Ghi tin gốc của bản `draft`, bỏ mục của những bản soạn không còn (`alive`). Tin không hợp lệ thì trả danh sách như cũ. */
export function addOrigin(origins: Origin[], draft: string, ad: JobAd, alive: string[]): Origin[] {
  const { id, source, title, company, location, url } = ad;
  const fresh = parseOrigin({ draft, id, source, title, company, location, url });
  if (!fresh) return origins;
  let next = [fresh, ...origins.filter((o) => o.draft !== draft && alive.includes(o.draft))].slice(0, MAX_DRAFTS);
  while (jsonBytes(next) > MAX_ORIGINS_BYTES) next = next.slice(0, -1);
  return next;
}

/** Tin gốc của bản soạn, dạng `JobAd` tối thiểu (không mô tả), hay `null` khi tin do người dùng tự dán. */
export function originOf(origins: Origin[] | undefined, draft: string): JobAd | null {
  const found = origins?.find((o) => o.draft === draft);
  return found ? asAd(found) : null;
}

export const withoutOrigin = (origins: Origin[], draft: string): Origin[] => origins.filter((o) => o.draft !== draft);
