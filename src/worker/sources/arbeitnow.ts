import { AD_LIMITS, cleanFull, cleanLine, cleanText, parseJobAd, type JobAd } from "../../jobs/ads";
import type { SearchQuery } from "../../jobs/search";
import { fetchSourceJson } from "./fetch";
import type { Loaded, Source } from "./index";

// Arbeitnow (https://www.arbeitnow.com/api/job-board-api): API công khai, không key. KHÔNG có tìm phía server: ta tải cả
// trang (300 tin, 2 đến 4 MB) rồi tự lọc, nên Arbeitnow không bao giờ thấy truy vấn của ai.
// Điều khoản mục 11 bắt buộc có link về Arbeitnow.com: giao diện lo phần đó.

/**
 * Số trang Arbeitnow mỗi lần đệm. Một trang có 300 tin: khoảng 100 ở Đức, 50 ở Pháp, 50 ở Hà Lan (phần còn lại bị `AD_HOSTS` loại),
 * chưa tới một ngày đăng. 3 trang là trần của `isAllowedSourceUrl`; mỗi trang thêm là thêm 2 đến 4 MB, một subrequest và khoảng 8 câu D1 (trần 50 mỗi lượt).
 */
export const ARBEITNOW_PAGES = 3;

const MAX_BYTES = 6 * 1024 * 1024; // đo 24/12/2026: trang 3 nặng 3,8 MB
const MAX_ADS = 500;
const KEY = /^arbeitnow:p([1-3])$/;
const SLUG = /^[A-Za-z0-9][\w.-]{0,119}$/;
const MIN_TIME = 946_684_800; // 2000-01-01: trước mốc này thì là giá trị rác (0, 1970...)
const FUTURE_SLACK = 3600; // lệch đồng hồ tối đa 1 giờ

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** `created_at` là giây Unix. Chuỗi, số rác hay ngày ở tương lai thì không tin: để trống thay vì đoán. */
function posted(value: unknown): string {
  if (typeof value !== "number" || !Number.isInteger(value)) return "";
  if (value < MIN_TIME || value > Date.now() / 1000 + FUTURE_SLACK) return "";
  return new Date(value * 1000).toISOString().slice(0, 10);
}

/** Một tin thô thành `JobAd`, hoặc `null` nếu sai khuôn. Mọi chữ đều qua `cleanLine`/`cleanText`, rồi qua `parseJobAd`. */
function toAd(value: unknown): JobAd | null {
  if (!isObject(value)) return null;
  const { slug, title, company_name, description, remote, url, tags, job_types, location, created_at } = value;
  if (typeof slug !== "string" || !SLUG.test(slug)) return null;
  if (typeof title !== "string" || typeof company_name !== "string" || typeof location !== "string") return null;
  if (typeof description !== "string" && description !== undefined) return null;
  if (typeof remote !== "boolean") return null; // "true" (chuỗi) nghĩa là nguồn đã đổi khuôn: bỏ tin
  if (typeof url !== "string") return null;
  if (!isStrings(tags ?? []) || !isStrings(job_types ?? [])) return null;
  const labels = [...new Set([...((tags ?? []) as string[]).slice(0, 20), ...((job_types ?? []) as string[]).slice(0, 20)].map((t) => cleanLine(t, AD_LIMITS.tag)).filter(Boolean))];
  return parseJobAd({
    id: `arbeitnow:${slug}`,
    source: "arbeitnow",
    title: cleanLine(title, AD_LIMITS.title),
    company: cleanLine(company_name, AD_LIMITS.company),
    location: cleanLine(location, AD_LIMITS.location),
    remote,
    url,
    posted: posted(created_at),
    tags: labels.slice(0, AD_LIMITS.tags),
    text: cleanText(description ?? "", AD_LIMITS.text),
  });
}

// `query` bị bỏ qua: Arbeitnow không có tìm phía server, mọi truy vấn dùng chung một trang đệm.
async function load(key: string, _query: SearchQuery | null, send?: typeof fetch, full?: Map<string, string>): Promise<Loaded> {
  const match = KEY.exec(key);
  if (!match) return { error: "source_bad" };
  const result = await fetchSourceJson(`https://www.arbeitnow.com/api/job-board-api?page=${match[1]}`, { maxBytes: MAX_BYTES }, send);
  if ("error" in result) return result;
  const data = isObject(result.json) ? result.json.data : undefined;
  if (!Array.isArray(data)) return { error: "source_bad" };
  const ads: JobAd[] = [];
  const seen = new Set<string>();
  for (const raw of data.slice(0, MAX_ADS)) {
    const ad = toAd(raw);
    if (ad && !seen.has(ad.id)) {
      seen.add(ad.id);
      ads.push(ad);
      const { description } = raw as { description?: string };
      const text = cleanFull(description ?? "");
      if (full && text) full.set(ad.id, text);
    }
  }
  // Có tin nhưng không tin nào dùng được: gần như chắc chắn nguồn đã đổi khuôn. Báo lỗi để giữ đệm cũ thay vì ghi đè bằng rỗng.
  if (ads.length === 0 && data.length > 0) return { error: "source_bad" };
  return ads;
}

export const arbeitnow: Source = {
  name: "arbeitnow",
  // Không phụ thuộc truy vấn: mọi lượt tìm dùng chung một trang đệm.
  keys: async () => Array.from({ length: ARBEITNOW_PAGES }, (_, i) => `arbeitnow:p${i + 1}`),
  load,
};
