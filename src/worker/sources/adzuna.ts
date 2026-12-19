import { AD_LIMITS, cleanLine, cleanText, parseJobAd, type JobAd } from "../../jobs/ads";
import { normalise, type SearchQuery } from "../../jobs/search";
import { fetchSourceJson, type SourceError } from "./fetch";
import type { Source } from "./index";

// Adzuna (https://api.adzuna.com): nguồn phụ, TẮT mặc định (xem `enabledSources`). Khác Arbeitnow, Adzuna có tìm phía
// server, nên Adzuna THẤY chức danh và nơi (từ IP của server, không biết ai hỏi). Đó là lý do nguồn này phải do chủ dự án
// chủ động bật, và đệm phải theo truy vấn.
//
// Key (`app_id`, `app_key`) là của chủ dự án, nằm trong Worker secret, và Adzuna đặt chúng trong URL. Vì vậy URL và thân
// trả lời không bao giờ được chép vào kết quả, log hay D1: `fetchSourceJson` chỉ trả lỗi đã phân loại.
//
// Điều khoản Adzuna (đọc kỹ trước khi bật): gói miễn phí để thử; dùng quá 14 ngày cần giấy phép; mỗi tin phải gắn chữ hay
// logo "Adzuna" (>= 116x23 px) có link về adzuna.de (giao diện lo, Task 10); ngừng dùng thì phải xóa dữ liệu lấy từ Adzuna.

const MAX_BYTES = 512 * 1024;
const MAX_ADS = 50; // bằng results_per_page
const KEY = /^adzuna:[0-9a-f]{32}$/;
const ID = /^[A-Za-z0-9][\w.-]{0,119}$/;
const MIN_TIME = Date.UTC(2000, 0, 1);
const FUTURE_SLACK = 3_600_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// ---------- Khóa đệm ----------

/** 32 ký tự hex đầu của SHA-256. Một chiều: đọc khóa trong D1 không suy ra được truy vấn. */
async function digest(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

// `load(key)` chỉ nhận khóa (băm), nhưng Adzuna cần chính truy vấn để gọi. Truy vấn nằm tạm ở ĐÂY, trong bộ nhớ của Durable
// Object, giữa lúc `keys` (đăng ký) và `load` (dùng) của cùng một lượt tìm. Không ghi đâu, không log. Chặn phình: tối đa
// 64 mục, mục quá 2 phút thì bỏ (một lượt tìm xong trong vài giây).
const PENDING_MAX = 64;
const PENDING_MS = 120_000;
const pending = new Map<string, { what: string; where: string; at: number }>();

function remember(key: string, what: string, where: string): void {
  const now = Date.now();
  pending.delete(key); // đưa xuống cuối (mới nhất)
  for (const [k, v] of pending) if (now - v.at > PENDING_MS) pending.delete(k);
  while (pending.size >= PENDING_MAX) pending.delete(pending.keys().next().value as string);
  pending.set(key, { what, where, at: now });
}

// ---------- Tin ----------

/** `created` là chuỗi ISO. Sai khuôn, quá xa hay ở tương lai thì không tin: để trống thay vì đoán. */
function posted(value: unknown): string {
  if (typeof value !== "string" || value.length > 40) return "";
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time < MIN_TIME || time > Date.now() + FUTURE_SLACK) return "";
  return new Date(time).toISOString().slice(0, 10);
}

const label = (value: unknown): string | null =>
  isObject(value) && typeof value.display_name === "string" ? value.display_name : null;

/** Một tin thô thành `JobAd`, hoặc `null` nếu sai khuôn. Mọi chữ qua `cleanLine`/`cleanText`, rồi qua `parseJobAd`. */
function toAd(value: unknown): JobAd | null {
  if (!isObject(value)) return null;
  const { id, title, description, redirect_url, created } = value;
  const slug = typeof id === "number" && Number.isSafeInteger(id) && id >= 0 ? String(id) : id;
  if (typeof slug !== "string" || !ID.test(slug)) return null;
  const company = label(value.company);
  const location = label(value.location);
  if (typeof title !== "string" || company === null || location === null) return null;
  if (typeof description !== "string" && description !== undefined) return null;
  if (typeof redirect_url !== "string") return null;
  return parseJobAd({
    id: `adzuna:${slug}`,
    source: "adzuna",
    title: cleanLine(title, AD_LIMITS.title),
    company: cleanLine(company, AD_LIMITS.company),
    location: cleanLine(location, AD_LIMITS.location),
    remote: null, // Adzuna không có cờ từ xa: không đoán
    url: redirect_url,
    posted: posted(created),
    tags: [],
    text: cleanText((description ?? "").slice(0, AD_LIMITS.raw), AD_LIMITS.text),
  });
}

// ---------- Nguồn ----------

/** Nguồn Adzuna. `appId`, `appKey` chỉ dùng để dựng URL; không bao giờ rời khỏi hàm này dưới dạng chữ. */
export function adzuna(appId: string, appKey: string): Source {
  return {
    name: "adzuna",
    // Một khóa mỗi (chức danh, nơi) đã chuẩn hóa. `remoteOnly` không đổi khóa: lọc sau, ở `matchAds`.
    keys: async (query: SearchQuery) => {
      const key = `adzuna:${await digest(`${normalise(query.title)}\n${normalise(query.region)}`)}`;
      remember(key, query.title, query.region);
      return [key];
    },
    load: async (key: string, send?: typeof fetch): Promise<JobAd[] | { error: SourceError }> => {
      const wanted = KEY.test(key) ? pending.get(key) : undefined;
      if (!wanted) return { error: "source_bad" };
      // `URLSearchParams` mã hóa mọi giá trị: `&`, `#`, `/../` trong truy vấn không đổi được cấu trúc URL.
      const params = new URLSearchParams({ app_id: appId, app_key: appKey, what: wanted.what });
      if (wanted.where !== "") params.set("where", wanted.where);
      params.set("results_per_page", String(MAX_ADS));
      params.set("max_days_old", "30");
      const result = await fetchSourceJson(`https://api.adzuna.com/v1/api/jobs/de/search/1?${params}`, { maxBytes: MAX_BYTES }, send);
      if ("error" in result) return result;
      const results = isObject(result.json) ? result.json.results : undefined;
      if (!Array.isArray(results)) return { error: "source_bad" };
      const ads: JobAd[] = [];
      const seen = new Set<string>();
      for (const raw of results.slice(0, MAX_ADS)) {
        const ad = toAd(raw);
        if (ad && !seen.has(ad.id)) {
          seen.add(ad.id);
          ads.push(ad);
        }
      }
      // Có tin nhưng không tin nào dùng được: nguồn đã đổi khuôn. Báo lỗi để giữ đệm cũ.
      if (ads.length === 0 && results.length > 0) return { error: "source_bad" };
      return ads;
    },
  };
}
