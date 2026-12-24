import { AD_LIMITS, cleanLine, cleanText, parseJobAd, type JobAd } from "../../jobs/ads";
import { normalise, placeOf, type SearchQuery } from "../../jobs/search";
import { fetchSourceJson, MAX_URL } from "./fetch";
import type { Loaded, Source } from "./index";

// Adzuna (https://api.adzuna.com): nguồn phụ, TẮT mặc định (xem `enabledSources`). Khác Arbeitnow, Adzuna có tìm phía
// server, nên Adzuna THẤY chức danh và nơi (từ IP của server, không biết ai hỏi). Đó là lý do nguồn này phải do chủ dự án
// chủ động bật, và đệm phải theo truy vấn.
//
// Key (`app_id`, `app_key`) là của chủ dự án, nằm trong Worker secret, và Adzuna đặt chúng trong URL. Vì vậy URL và thân
// trả lời không bao giờ được chép vào kết quả, log hay D1: `fetchSourceJson` chỉ trả lỗi đã phân loại.
//
// TODO(owner): khi đã có key thật, gọi thử một lần và đối chiếu `redirect_url` với trả lời thật: Adzuna có thể gắn
// `utm_source` / `app_id` vào link (để tính lượt bấm cho đúng app). Kiểm xem `parseJobAd` (host cho phép, độ dài URL) có
// nhận link đó không, và `app_id` trong link có phải là app_id của ta (lộ vô hại, nhưng nên biết) hay của Adzuna. Chưa đổi gì.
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

// Chuỗi gửi đi và chuỗi băm là CÙNG MỘT chuỗi: `normalise` của chức danh và của nơi. Nhờ vậy nội dung đệm là hàm thuần của
// khóa. Nếu gửi chuỗi thô ("E̷n̷t̷w̷i̷c̷k̷l̷e̷r̷", "Ｅｎｔｗｉｃｋｌｅｒ") mà băm chuỗi chuẩn hóa ("entwickler"), một người có thể làm
// Adzuna trả 0 tin rồi ghi đệm rỗng vào khóa của người tìm "Entwickler" thật (đầu độc đệm dùng chung).
const normalised = (query: SearchQuery) => ({ what: normalise(query.title), where: placeOf(query.region) });

/**
 * Khóa đệm: 32 ký tự hex đầu của HMAC-SHA256, khóa HMAC là `app_key` của chủ dự án (đã là secret của Worker, không cần
 * thêm secret nào). KHÔNG phải "một chiều" theo nghĩa mạnh: SHA-256 không muối trên chức danh và thành phố thì đảo bằng
 * từ điển được (thử mọi chức danh x thành phố thường gặp). HMAC với secret khiến người chỉ đọc được D1 không thử đoán ngược
 * được. Giới hạn còn lại: payload trong đệm là các tin khớp truy vấn, nên người đọc D1 vẫn suy ra truy vấn từ chính tin.
 * Đổi `app_key` thì khóa đổi, đệm cũ thành mồ côi (hết hạn dần, chỉ mất một lượt tải lại).
 */
async function digest(secret: string, text: string): Promise<string> {
  const encoder = new TextEncoder();
  const hmacKey = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(`seelennah-adzuna-cache-v1\n${text}`)));
  return Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

const keyOf = async (secret: string, { what, where }: { what: string; where: string }) => `adzuna:${await digest(secret, `${what}\n${where}`)}`;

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

/** Nguồn Adzuna. `appId`, `appKey` chỉ dùng để dựng URL và khóa đệm; không bao giờ rời khỏi hàm này dưới dạng chữ. */
export function adzuna(appId: string, appKey: string): Source {
  return {
    name: "adzuna",
    metered: true,
    // Một khóa mỗi (chức danh, nơi) đã chuẩn hóa. `remoteOnly` không đổi khóa: lọc sau, ở `matchAds`.
    keys: async (query: SearchQuery) => [await keyOf(appKey, normalised(query))],
    load: async (key: string, query: SearchQuery | null, send?: typeof fetch): Promise<Loaded> => {
      if (!KEY.test(key)) return { error: "source_bad" };
      // Không có truy vấn (cron của PR 4 chỉ có khóa; băm không đảo được): chưa thể gọi, nhưng đó không phải lỗi của nguồn.
      if (query === null) return { skipped: "needs_query" };
      const wanted = normalised(query);
      // Khóa phải đúng là khóa của truy vấn này: người gọi không đưa được truy vấn A để ghi kết quả vào khóa của B.
      if ((await keyOf(appKey, wanted)) !== key) return { error: "source_bad" };
      // Chuẩn hóa ra rỗng (chỉ "(m/w/d)") thì Adzuna trả mọi thứ: vô nghĩa, và `matchAds` cũng sẽ không lọc được gì.
      if (wanted.what === "") return { skipped: "unusable_query" };
      // `URLSearchParams` mã hóa mọi giá trị: `&`, `#`, `/../` trong truy vấn không đổi được cấu trúc URL.
      const params = new URLSearchParams({ app_id: appId, app_key: appKey, what: wanted.what });
      if (wanted.where !== "") params.set("where", wanted.where);
      params.set("results_per_page", String(MAX_ADS));
      params.set("max_days_old", "30");
      const url = `https://api.adzuna.com/v1/api/jobs/de/search/1?${params}`;
      // Truy vấn tiếng Việt hay emoji mã hóa thành 9-12 ký tự mỗi chữ: có thể vượt trần URL. Đó là truy vấn xấu, không phải
      // nguồn hỏng, nên bỏ qua thay vì để `fetchSourceJson` báo `source_bad` (làm cả nguồn bị lùi 5 phút).
      if (url.length > MAX_URL) return { skipped: "unusable_query" };
      const result = await fetchSourceJson(url, { maxBytes: MAX_BYTES }, send);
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
