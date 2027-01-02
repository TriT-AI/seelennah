import { parseJobAd, type JobAd } from "../jobs/ads";

// Đệm tin công khai trong D1 (bảng `job_cache`, xem migrations/0004_job_cache.sql). Chỉ có tin đã làm sạch, khóa theo
// nguồn và trang. Không hàm nào ở đây nhận người dùng, phiên, IP hay truy vấn: không có chỗ để rò.

export const CACHE = {
  freshMs: 3_600_000, // Arbeitnow cập nhật hằng giờ
  backgroundMs: 5 * 3_600_000, // nguồn `background`: cron 6 giờ một lần, nên 5 giờ là đã tới lượt tải lại
  backgroundFreshMs: 86_400_000, // và trong một ngày thì vẫn gọi là mới
  keepMs: 14 * 86_400_000, // giữ bản cũ để trả khi nguồn sập
  retryMs: 300_000, // nguồn vừa lỗi thì ít nhất 5 phút sau mới thử lại
  bucketMs: 600_000, // mọi giờ trong đệm và trong phản hồi làm tròn XUỐNG bội của 10 phút (xem `quantise`)
  maxRows: 1000,
  maxPayload: 1_000_000, // byte; một hàng D1 tối đa 2.000.000 byte, chừa dư cho phần bind (chưa thử trên D1 thật: Task 13)
};

/**
 * Làm tròn xuống bội của 10 phút. Lượt tìm của người này kích hoạt tải lại, nên giờ tải/lỗi chính xác chính là giờ họ bấm;
 * hàng đệm và `sources[].fetchedAt` là thứ người khác đọc được. Chỉ còn lộ "có ai đó tìm trong 10 phút này".
 */
export const quantise = (t: number): number => Math.floor(t / CACHE.bucketMs) * CACHE.bucketMs;

/**
 * Giờ lỗi bị làm tròn xuống nên lỗi thật có thể muộn hơn tới 10 phút: chờ `retryMs` + một bậc làm tròn để không bao
 * giờ thử lại sớm hơn `retryMs` sau lỗi thật (nhiều nhất `retryMs` + 10 phút).
 */
const BACKOFF_MS = CACHE.retryMs + CACHE.bucketMs;

export type CacheRow = { ads: JobAd[]; fetchedAt: number; failedAt: number | null };

// Khóa do ta dựng (tên nguồn + trang, hay băm của Adzuna), nhưng vẫn kiểm: hàm này có thể được gọi từ nơi khác.
const KEY = /^[\w:.-]{1,100}$/;
const encoder = new TextEncoder();

/**
 * Quyết định có cần tải lại không. Còn mới thì dùng luôn (kể cả khi vừa có lỗi: bản mới hơn `maxAgeMs` vẫn dùng được);
 * không thì nếu nguồn vừa lỗi trong `retryMs` thì chờ (`backoff`), dù có hay không có bản cũ, để không dội vào nguồn đang sập.
 */
export function decide(row: Pick<CacheRow, "fetchedAt" | "failedAt"> | null, now: number, maxAgeMs: number): "fresh" | "refresh" | "backoff" {
  if (!row) return "refresh";
  if (row.fetchedAt > 0 && now - row.fetchedAt < maxAgeMs) return "fresh";
  if (row.failedAt !== null && now - row.failedAt < BACKOFF_MS) return "backoff";
  return "refresh";
}

/** Bản cũ còn dùng được để trả khi nguồn lỗi: đã từng tải thành công và chưa quá `keepMs`. */
export const usable = (row: Pick<CacheRow, "fetchedAt"> | null, now: number): boolean =>
  row !== null && row.fetchedAt > 0 && now - row.fetchedAt <= CACHE.keepMs;

/**
 * Chỉ giờ, không đọc payload: để mỗi lượt tìm biết đệm còn mới không mà không phải đọc và phân tích lại ~1 MB JSON.
 */
export async function readMeta(db: D1Database, key: string): Promise<Pick<CacheRow, "fetchedAt" | "failedAt"> | null> {
  const row = await db
    .prepare("SELECT fetched_at, failed_at FROM job_cache WHERE cache_key = ?")
    .bind(key)
    .first<{ fetched_at: number; failed_at: number | null }>();
  return row ? { fetchedAt: row.fetched_at, failedAt: row.failed_at } : null;
}

/**
 * Tin trong D1 không được tin: ai sửa được hàng (hay một lỗi cũ) có thể để lại link `javascript:`. Mỗi tin qua
 * `parseJobAd` lúc đọc; tin sai khuôn bị bỏ, payload hỏng thì coi như rỗng.
 */
export async function readCache(db: D1Database, key: string): Promise<CacheRow | null> {
  const row = await db
    .prepare("SELECT fetched_at, failed_at, payload FROM job_cache WHERE cache_key = ?")
    .bind(key)
    .first<{ fetched_at: number; failed_at: number | null; payload: string }>();
  if (!row) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.payload);
  } catch {
    parsed = null;
  }
  const ads = Array.isArray(parsed) ? parsed.map(parseJobAd).filter((ad): ad is JobAd => ad !== null) : [];
  return { ads, fetchedAt: row.fetched_at, failedAt: row.failed_at };
}

/** Bỏ tin ở cuối cho tới khi mảng JSON vừa `maxPayload` byte (không đếm theo chữ: `ệ` là 3 byte). */
function fit(ads: JobAd[]): string {
  const parts: string[] = [];
  let bytes = 2; // "[" và "]"
  for (const ad of ads) {
    const part = JSON.stringify(ad);
    const next = bytes + encoder.encode(part).length + (parts.length > 0 ? 1 : 0);
    if (next > CACHE.maxPayload) break;
    bytes = next;
    parts.push(part);
  }
  return `[${parts.join(",")}]`;
}

/**
 * Hai lệnh dọn (`expire`, `evict`), chạy chung một `db.batch` với lệnh ghi (một giao dịch):
 *  1. xóa hàng cũ hơn `keepMs` (trừ dấu lỗi còn trong thời gian chờ thử lại: nó có `fetched_at` = 0 nhưng chưa hết tác dụng);
 *  2. còn quá `maxRows` thì xóa hàng cũ nhất. "Cũ" tính theo lần cuối có chuyện (tải hay lỗi), nên dấu lỗi vừa ghi không tự bị xóa.
 * Không cần cron: đệm không bao giờ phình quá cỡ này, vì mỗi lần ghi đều dọn.
 */
const expire = (db: D1Database, now: number): D1PreparedStatement =>
  db
    .prepare("DELETE FROM job_cache WHERE fetched_at < ?1 AND NOT (fetched_at = 0 AND COALESCE(failed_at, 0) >= ?2)")
    .bind(now - CACHE.keepMs, now - BACKOFF_MS);
const evict = (db: D1Database): D1PreparedStatement =>
  db
    .prepare(
      "DELETE FROM job_cache WHERE cache_key IN (SELECT cache_key FROM job_cache ORDER BY MAX(fetched_at, COALESCE(failed_at, 0)) DESC, cache_key LIMIT -1 OFFSET ?1)",
    )
    .bind(CACHE.maxRows);

export const isCacheKey = (key: string): boolean => KEY.test(key);

const checkKey = (key: string) => {
  if (!isCacheKey(key)) throw new Error("bad_cache_key"); // không chép khóa vào thông báo
};

export async function writeCache(db: D1Database, key: string, ads: JobAd[], now: number): Promise<void> {
  checkKey(key);
  const at = quantise(now);
  await db.batch([
    expire(db, now),
    db
      .prepare(
        "INSERT INTO job_cache (cache_key, fetched_at, failed_at, payload) VALUES (?1, ?2, NULL, ?3) ON CONFLICT(cache_key) DO UPDATE SET fetched_at = excluded.fetched_at, failed_at = NULL, payload = excluded.payload",
      )
      .bind(key, at, fit(ads)),
    evict(db),
  ]);
}

/** Ghi dấu lỗi, giữ nguyên tin cũ của hàng. Khóa chưa có thì thêm hàng rỗng (`fetched_at` = 0) chỉ để nhớ dấu lỗi. */
export async function markFailed(db: D1Database, key: string, now: number): Promise<void> {
  checkKey(key);
  const at = quantise(now);
  // `expire` chạy TRƯỚC lệnh ghi: hàng của chính khóa này đã quá cũ thì bỏ tin cũ rồi mới ghi dấu lỗi, để dấu lỗi không bị dọn mất.
  await db.batch([
    expire(db, now),
    db
      .prepare(
        "INSERT INTO job_cache (cache_key, fetched_at, failed_at, payload) VALUES (?1, 0, ?2, '[]') ON CONFLICT(cache_key) DO UPDATE SET failed_at = excluded.failed_at",
      )
      .bind(key, at),
    evict(db),
  ]);
}
