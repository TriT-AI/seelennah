// Phần thuần của màn Tìm việc và Theo dõi: lọc, cắt chữ, định dạng ngày, lời báo. Không React, không DOM, không mạng.
// Mọi chuỗi trả ra ở đây vẫn chỉ được vẽ bằng JSX thường (xem JobsAdCard): chữ của tin là dữ liệu.
import { isSafeAdUrl, type JobAd, type SourceName, draftSeed } from "../jobs/ads";
import { MAX_SCORED } from "../jobs/scoring";
import type { SourceStatus } from "../jobs/search";
import type { Tracker, TrackerItem, TrackStatus } from "../jobs/tracker";

export type ListedAd = JobAd & { status?: TrackStatus };

/** Ẩn tin đã `skipped`, gắn trạng thái cho tin đã theo dõi. `hidden` là số tin bị ẩn. */
export function visibleAds(ads: JobAd[], tracker: Tracker | undefined): { ads: ListedAd[]; hidden: number } {
  const status = new Map((tracker?.items ?? []).map((item) => [item.id, item.status] as const));
  const out: ListedAd[] = [];
  let hidden = 0;
  for (const ad of ads) {
    const s = status.get(ad.id);
    if (s === "skipped") hidden++;
    else out.push(s ? { ...ad, status: s } : { ...ad });
  }
  return { ads: out, hidden };
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_AGO = 30; // quá ngần này ngày thì hiện ngày cụ thể: "40 ngày trước" ít giúp được gì
const pad = (n: number) => String(n).padStart(2, "0");

/** Số ngày kể từ epoch của một ngày "YYYY-MM-DD" hợp lệ (kể cả đúng lịch: không có 30/02), hoặc null. */
const dayNumber = (value: string): number | null => {
  const m = DAY.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return Math.round(date.getTime() / 86_400_000);
};

/** "hôm nay", "hôm qua", "3 ngày trước", hoặc "dd/MM" (khi quá 30 ngày). Rỗng nếu ngày không có hay không hợp lệ. */
export function formatPosted(posted: string, today: string): string {
  const then = dayNumber(posted);
  const now = dayNumber(today);
  if (then === null || now === null) return "";
  const ago = now - then;
  if (ago <= 0) return "hôm nay"; // ngày ở tương lai (đồng hồ lệch) cũng là hôm nay
  if (ago === 1) return "hôm qua";
  if (ago <= MAX_AGO) return `${ago} ngày trước`;
  return `${posted.slice(8, 10)}/${posted.slice(5, 7)}`;
}

/** Ngày theo giờ của máy, "YYYY-MM-DD" (cùng khuôn với `at` của bảng theo dõi). */
export const localDay = (now: Date): string => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

const NAMES: Record<SourceName, string> = { arbeitnow: "Arbeitnow", adzuna: "Adzuna", company: "trang công ty" };

/**
 * Lời báo về một nguồn: `null` khi tin còn mới. Giờ tự định dạng (giờ của máy), không nhờ ICU. `fetchedAt` từ server đã
 * làm tròn 10 phút nên ở đây không cần làm tròn lại.
 */
export function sourceNote(status: SourceStatus): string | null {
  const name = NAMES[status.source];
  if (status.state === "fresh") return null;
  if (status.source === "company") return "Tin từ trang công ty chưa tải đủ. Thử tìm lại sau một phút.";
  if (status.state === "down") return `${name} đang lỗi.`;
  if (status.fetchedAt === null || !Number.isFinite(status.fetchedAt)) return `Tin từ ${name} có thể đã cũ vì nguồn đang lỗi.`;
  const at = new Date(status.fetchedAt);
  if (Number.isNaN(at.getTime())) return `Tin từ ${name} có thể đã cũ vì nguồn đang lỗi.`;
  return `Tin từ ${name} lấy lúc ${pad(at.getHours())}:${pad(at.getMinutes())} ${pad(at.getDate())}/${pad(at.getMonth() + 1)}, nguồn đang lỗi nên có thể đã cũ.`;
}

/** Link mở tin gốc: chỉ khi qua `isSafeAdUrl` ở MÁY (không tin server hay bảng đã lưu), nếu không thì `null` và không vẽ link. */
export const adLink = (ad: Pick<JobAd, "source" | "url">): string | null => (isSafeAdUrl(ad.source, ad.url) ? ad.url : null);

/**
 * Ghi công nguồn: chữ (không ảnh, không logo tải từ ngoài; CSP `img-src 'self' data:` giữ nguyên) và link về trang chủ nguồn.
 * Hằng số của app, không lấy từ tin. Arbeitnow đòi nêu nguồn kèm link (điều khoản mục 11); Adzuna đòi ghi công "Adzuna"
 * kèm link tới adzuna.de. Tin lấy thẳng từ công ty thì không có trang chung: link nằm ở "Mở tin gốc" của từng tin.
 */
export function sourceCredit(source: SourceName): { label: string; href?: string } {
  if (source === "company") return { label: "Trang tuyển dụng của công ty" };
  return source === "adzuna" ? { label: "Adzuna", href: "https://www.adzuna.de" } : { label: "Arbeitnow.com", href: "https://www.arbeitnow.com" };
}

/** Một mục của bảng theo dõi thành `JobAd` tối thiểu, để đổi trạng thái bằng `track` (chỉ các trường của mục được dùng). */
export const itemAd = (item: TrackerItem): JobAd => ({
  id: item.id, source: item.source, title: item.title, company: item.company, location: item.location,
  remote: null, url: item.url, posted: "", tags: [], text: "",
});

/** Chia bảng theo trạng thái, giữ thứ tự (mới thay đổi nằm trước). */
export function groupTracked(tracker: Tracker | undefined): Record<TrackStatus, TrackerItem[]> {
  const out: Record<TrackStatus, TrackerItem[]> = { interested: [], applied: [], skipped: [] };
  for (const item of tracker?.items ?? []) out[item.status].push(item);
  return out;
}

/** Mục bị bỏ khi đọc bảng (không còn hợp lệ) mất thật khi ghi lần sau: người dùng phải được biết. */
export const droppedNote = (count: number | undefined): string | null =>
  count !== undefined && count > 0 ? `${count} mục không đọc được đã bị bỏ.` : null;

export type AdOrder = "fit" | "new";
/** Xếp tin đã chấm lên đầu, điểm cao trước; tin chưa chấm theo sau và mọi chỗ hòa đều giữ thứ tự nguồn trả về. Không sửa mảng đầu vào. */
export function rankAds<T extends { id: string }>(ads: readonly T[], scores: ReadonlyMap<string, { score: number }>, order: AdOrder): T[] {
  if (order === "new") return [...ads];
  return [...ads].sort((a, b) => (scores.get(b.id)?.score ?? -1) - (scores.get(a.id)?.score ?? -1));
}

/** Cạnh nút "Xếp theo độ hợp": nói đúng số tin sẽ rời máy (tối đa `MAX_SCORED`). */
export const scoreNotice = (shown: number): string => `Hồ sơ gọn và ${Math.min(shown, MAX_SCORED)} tin này sẽ gửi tới AI của bạn.`;

/** Một tin trong hộp "Việc mới" sau khi gộp: `ids` là MỌI hộp của tin đó (xóa hết cùng lúc). */
export type InboxEntry = { ad: JobAd; score: number; reasons: string[]; createdAt: number; ids: string[]; full?: string };

/**
 * Gộp tin trùng `ad.id` giữa các hộp (sau khi xoay khóa KEK, một tin có thể được chấm lại và nằm trong hai hộp), giữ hộp có điểm cao nhất
 * (hòa thì hộp mới hơn), rồi xếp điểm giảm dần (hòa thì mới hơn trước). `ids` giữ cả các hộp bị gộp: bấm Quan tâm hay Bỏ qua phải xóa chúng
 * hết, nếu không hộp cũ ẩn đi vẫn nằm trên server tới 30 ngày và hiện lại lần sau.
 */
export function mergeInbox(jobs: readonly { id: string; ad: JobAd; score: number; reasons: string[]; createdAt: number; full?: string }[]): InboxEntry[] {
  const byAd = new Map<string, InboxEntry>();
  for (const job of jobs) {
    const have = byAd.get(job.ad.id);
    if (!have) {
      byAd.set(job.ad.id, { ad: job.ad, score: job.score, reasons: job.reasons, createdAt: job.createdAt, ids: [job.id], ...(job.full && { full: job.full }) });
      continue;
    }
    have.ids.push(job.id);
    if (job.full && (!have.full || job.score > have.score)) have.full = job.full;
    if (job.score > have.score || (job.score === have.score && job.createdAt > have.createdAt)) {
      Object.assign(have, { ad: job.ad, score: job.score, reasons: job.reasons, createdAt: job.createdAt });
    }
  }
  return [...byAd.values()].sort((a, b) => b.score - a.score || b.createdAt - a.createdAt);
}

/**
 * Tin đã chọn để soạn CV và thư: chữ điền sẵn vào màn dán tin, một câu nói rõ nó đủ tới đâu, và link tin gốc (đã kiểm).
 * `complete`: có đủ mô tả nên AI đọc luôn được. `job`: chính tin đó, để biết tin gốc của bản soạn (xem `originOf`): link nộp và "Đã nộp chưa?".
 */
export type Seed = { ad: string; note: string; link: string | null; complete: boolean; job: JobAd };

/** Chữ trong ô có còn là tin đã bấm Soạn không. Người dùng có thể đã dán tin khác vào: lúc đó đừng hỏi "Đã nộp?" cho tin cũ. */
export function isSeedAd(text: string, seed: Seed): boolean {
  const flat = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  return flat(text).includes(flat(seed.job.title));
}

export function seedFor(ad: JobAd, full?: string): Seed {
  const text = draftSeed(ad, full);
  const cut = text.endsWith("…") || full?.endsWith("…") === true;
  const note = full
    ? cut
      ? "Mô tả bị cắt cuối. Phần còn lại ở tin gốc."
      : "Đã điền mô tả. Xem lại rồi bấm Đọc tin."
    : ad.text
      ? "Đây là đoạn trích. Dán mô tả đầy đủ từ tin gốc để khớp hơn."
      : "Chưa có mô tả. Dán từ tin gốc vào dưới.";
  return { ad: text, note, link: adLink(ad), complete: full !== undefined && !cut, job: ad };
}
