// Bảng theo dõi tin: tin nào quan tâm, đã nộp, hay bỏ qua. Nằm trong ô mã hóa `tracker` (xem src/client/jobs.ts), nên
// server chỉ thấy một hộp kín. Thuần logic: không DOM, mạng hay React.
//
// Đọc lại từ server vẫn là dữ liệu KHÔNG đáng tin (máy khác, bản cũ, lỗi), nên `parseTracker` kiểm từng trường bằng đúng bộ
// kiểm của `parseJobAd` (ký tự ẩn, độ dài, link chỉ https đúng host nguồn). Ô sai CẤU TRÚC thì bị coi là không đọc được và
// KHÔNG bị ghi đè (mục hỏng riêng lẻ thì bị bỏ và đếm, xem `readTracker`); vì vậy `track` không bao giờ được tạo ra bảng mà `parseTracker` từ chối (nó ném lỗi trước khi ghi).
import { parseJobAd, type JobAd, type SourceName } from "./ads";

export type TrackStatus = "interested" | "applied" | "skipped";
export type TrackerItem = {
  id: string;
  source: SourceName;
  title: string;
  company: string;
  location: string;
  url: string;
  status: TrackStatus;
  at: string; // "YYYY-MM-DD"
};
export type Tracker = { items: TrackerItem[] };

export const MAX_TRACKED = 60;
/** Dưới trần 32.000 byte của ô (src/crypto/jobs.ts) để còn dư; 6 ô đều ở trần cũng dưới 400.000 ký tự mỗi người của server. */
export const MAX_TRACKER_BYTES = 30_000;

const STATUSES: readonly TrackStatus[] = ["interested", "applied", "skipped"];
const KEYS = ["id", "source", "title", "company", "location", "url", "status", "at"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/** Kiểm một mục. Chữ và link đi qua `parseJobAd` (cùng luật với tin), phần còn lại là của riêng mục. */
function parseItem(value: unknown): TrackerItem | null {
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== KEYS.length || keys.some((key) => !KEYS.includes(key))) return null;
  const { id, source, title, company, location, url, status, at } = value;
  if (!STATUSES.includes(status as TrackStatus) || !isDate(at)) return null;
  const ad = parseJobAd({ id, source, title, company, location, remote: null, url, posted: "", tags: [], text: "" });
  if (!ad) return null;
  return { id: ad.id, source: ad.source, title: ad.title, company: ad.company, location: ad.location, url: ad.url, status: status as TrackStatus, at };
}

const sizeOf = (tracker: Tracker): number => new TextEncoder().encode(JSON.stringify(tracker)).length;

/**
 * Đọc bảng từ dữ liệu không đáng tin, theo hai tầng:
 *  - CẤU TRÚC nghiêm: không phải `{items: [...]}`, khóa lạ, quá 60 mục, `id` trùng, hay quá 30.000 byte thì `null` (ô bị
 *    coi là không đọc được và không bị ghi đè: có thể là dữ liệu thật mà ta chỉ không hiểu);
 *  - TỪNG MỤC mềm: một mục hỏng (link sai khuôn, host nguồn không còn được phép, trường sai) thì bị BỎ và đếm vào `dropped`.
 *    Nếu không, đổi danh sách host (hay một bản app cũ ghi mục xấu) sẽ khóa cả ô vĩnh viễn, lối ra duy nhất là xóa hết.
 * Mục bị bỏ sẽ mất khi người dùng ghi ô lần sau: giao diện phải nói với họ (xem `dropped`). Không bao giờ nới luật mục:
 * mục còn lại đã qua đúng `parseItem` như trước.
 */
export function readTracker(value: unknown): { tracker: Tracker; dropped: number } | null {
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== "items") return null;
  const raw = value.items;
  if (!Array.isArray(raw) || raw.length > MAX_TRACKED) return null;
  const items: TrackerItem[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (let i = 0; i < raw.length; i++) {
    const item = parseItem(raw[i]);
    if (!item) {
      dropped++;
      continue;
    }
    if (seen.has(item.id)) return null; // id trùng là cấu trúc hỏng, không phải một mục hỏng
    seen.add(item.id);
    items.push(item);
  }
  const tracker = { items };
  return sizeOf(tracker) <= MAX_TRACKER_BYTES ? { tracker, dropped } : null;
}

/** Bảng hợp lệ HOÀN TOÀN (bản sao mới) hoặc `null`: chỉ cần một mục hỏng là `null`. Dùng `readTracker` để đọc dữ liệu của server. */
export function parseTracker(value: unknown): Tracker | null {
  const read = readTracker(value);
  return read && read.dropped === 0 ? read.tracker : null;
}

// Thứ tự bỏ khi đầy: skipped trước (người dùng đã bảo không quan tâm), rồi interested, applied cuối (là hồ sơ thật đã nộp).
const DROP_ORDER: readonly TrackStatus[] = ["skipped", "interested", "applied"];

/** Chỉ số mục sẽ bị bỏ: trong nhóm trạng thái đầu tiên có mục, mục có `at` cũ nhất (hòa thì mục nằm sau). Không bao giờ là mục 0. */
function victim(items: TrackerItem[]): number {
  for (const status of DROP_ORDER) {
    let found = -1;
    for (let i = 1; i < items.length; i++) {
      if (items[i]!.status !== status) continue;
      if (found < 0 || items[i]!.at <= items[found]!.at) found = i;
    }
    if (found >= 0) return found;
  }
  return -1;
}

/**
 * Thêm hay đổi trạng thái một tin (theo `id`), đưa lên đầu, rồi bỏ mục cũ cho vừa 60 mục và 30.000 byte. Không bao giờ bỏ
 * chính mục vừa thêm. Ném lỗi nếu tin hay ngày không hợp lệ: ghi một mục mà `parseTracker` từ chối sẽ làm cả ô thành
 * "không đọc được".
 */
export function track(tracker: Tracker | undefined, ad: JobAd, status: TrackStatus, today: string): Tracker {
  const fresh = parseItem({ id: ad.id, source: ad.source, title: ad.title, company: ad.company, location: ad.location, url: ad.url, status, at: today });
  if (!fresh) throw new Error("bad_item");
  const items = [fresh, ...(tracker?.items ?? []).filter((item) => item.id !== fresh.id)];
  while (items.length > MAX_TRACKED || sizeOf({ items }) > MAX_TRACKER_BYTES) {
    const drop = victim(items);
    if (drop < 0) break; // chỉ còn mục mới; một mục tối đa chưa tới 5 KB nên không tới đây
    items.splice(drop, 1);
  }
  return { items };
}

export function untrack(tracker: Tracker, id: string): Tracker {
  return { items: tracker.items.filter((item) => item.id !== id) };
}

/** Mục `id` ở hai bảng có y như nhau không (kể cả cùng không có). */
export const sameItem = (a: Tracker | undefined, b: Tracker | undefined, id: string): boolean => {
  const of = (tracker: Tracker | undefined) => tracker?.items.find((item) => item.id === id);
  const x = of(a), y = of(b);
  return x === y || (x !== undefined && y !== undefined && x.status === y.status && x.at === y.at);
};

/**
 * Hoàn tác thao tác vừa rồi trên MỘT tin: đưa mục `id` về đúng như trong `before` (trạng thái, ngày, chỗ đứng), hoặc bỏ nó nếu lúc đó
 * chưa có. Các mục khác giữ theo bảng hiện tại, vì máy khác có thể vừa đổi chúng. `null` nếu bảng không còn chỗ: không bỏ mục khác để nhét vào.
 */
export function restoreItem(now: Tracker | undefined, before: Tracker | undefined, id: string): Tracker | null {
  const items = (now?.items ?? []).filter((item) => item.id !== id);
  const at = before?.items.findIndex((item) => item.id === id) ?? -1;
  if (at >= 0) items.splice(Math.min(at, items.length), 0, before!.items[at]!);
  return items.length <= MAX_TRACKED && sizeOf({ items }) <= MAX_TRACKER_BYTES ? { items } : null;
}
