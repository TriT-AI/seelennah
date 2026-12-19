import { readCapped } from "../capped";

// Gọi nguồn tin bên ngoài, theo khuôn của `callAi` (src/worker/ai.ts) nhưng chặt hơn: URL không do người dùng nhập mà do
// CHÚNG TA dựng, nên danh sách là danh sách ĐƯỢC PHÉP (khớp chính xác), không phải danh sách chặn.

export type SourceError = "source_down" | "source_bad" | "source_too_big" | "source_timeout";

const TIMEOUT_MS = 10_000;
export const MAX_URL = 1000;

// Arbeitnow: đúng một đường dẫn, đúng một tham số `page` từ 1 tới 3, không gì khác.
const ARBEITNOW = /^https:\/\/www\.arbeitnow\.com\/api\/job-board-api\?page=[1-3]$/;

// Adzuna: chỉ origin, đường dẫn và tên tham số này (giá trị tham số do ta dựng và mã hóa).
const ADZUNA_ORIGIN = "https://api.adzuna.com";
const ADZUNA_PATH = "/v1/api/jobs/de/search/1";
const ADZUNA_PARAMS = new Set(["app_id", "app_key", "what", "where", "results_per_page", "max_days_old", "content-type"]);

function isAllowedAdzuna(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  if (parsed.origin !== ADZUNA_ORIGIN || parsed.pathname !== ADZUNA_PATH) return false;
  if (parsed.username !== "" || parsed.password !== "" || parsed.hash !== "") return false;
  // Đường dẫn phải đúng từng ký tự như ta viết: `new URL` có thể đã sửa `..`, `//`, `\`.
  if (!url.startsWith(`${ADZUNA_ORIGIN}${ADZUNA_PATH}?`)) return false;
  const seen = new Set<string>();
  for (const key of parsed.searchParams.keys()) {
    if (!ADZUNA_PARAMS.has(key) || seen.has(key)) return false; // tham số lạ hay lặp (`&app_id=a&app_id=b`)
    seen.add(key);
  }
  return true;
}

/**
 * Kiểm chuỗi THÔ trước khi `new URL`: trình phân tích tự sửa `\` thành `/`, xóa tab và xuống dòng, gộp `..`; nếu chỉ
 * nhìn kết quả đã phân tích thì không thấy người dựng URL đã cố lách. Chỉ nhận ký tự ASCII nhìn thấy được.
 * Không dùng `redirect: follow` nên chuyển hướng cũng không đưa được tới nơi khác (xem `fetchSourceJson`).
 */
export function isAllowedSourceUrl(url: string): boolean {
  if (typeof url !== "string" || url.length > MAX_URL) return false;
  if (/[^\x21-\x7E]|\\|#/.test(url)) return false;
  return ARBEITNOW.test(url) || isAllowedAdzuna(url);
}

const isJson = (res: Response): boolean =>
  (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() === "application/json";

/**
 * Tải một trang JSON từ nguồn. Không ghi, không log, không lưu gì. Lỗi chỉ được PHÂN LOẠI: thân trả lời và URL có thể
 * chứa key (Adzuna đặt key trong URL), nên không bao giờ chép chúng vào kết quả hay `console`.
 *
 * Chặn:
 *  - URL ngoài danh sách (SSRF): trả `source_bad`, không gọi gì;
 *  - chuyển hướng: `redirect: "manual"`, nên 3xx là lỗi chứ không được đi theo (URL đã kiểm vẫn có thể chuyển tiếp tới
 *    169.254.169.254); `links.next` hay URL nào trong trả lời cũng không bao giờ được gọi, vì ta chỉ gọi URL do ta dựng;
 *  - treo: hết giờ sau 10 giây;
 *  - thân khổng lồ: dừng đọc ngay khi vượt `maxBytes`, kể cả khi `Content-Length` nói dối hay không có;
 *  - trang chắn bot (HTTP 200 nhưng HTML): phải có `Content-Type: application/json`.
 */
export async function fetchSourceJson(
  url: string,
  opts: { maxBytes: number; headers?: Record<string, string> },
  send: typeof fetch = fetch,
): Promise<{ json: unknown } | { error: SourceError }> {
  if (!isAllowedSourceUrl(url)) return { error: "source_bad" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = await send(url, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { ...opts.headers, Accept: "application/json", "User-Agent": "seelennah-jobs" },
    });
    if (!res.ok) {
      // Bỏ thân lỗi, không đọc. 3xx cũng rơi vào đây, vì `ok` chỉ đúng với 2xx.
      await res.body?.cancel().catch(() => {});
      return { error: "source_down" };
    }
    if (!isJson(res) || !res.body) {
      await res.body?.cancel().catch(() => {});
      return { error: "source_bad" };
    }
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > opts.maxBytes) {
      await res.body.cancel().catch(() => {});
      return { error: "source_too_big" };
    }
    const raw = await readCapped(res.body, opts.maxBytes, signal);
    if (raw === "too_big") return { error: "source_too_big" };
    try {
      return { json: JSON.parse(raw) as unknown };
    } catch {
      return { error: "source_bad" };
    }
  } catch (error) {
    // Không log `error`: thông báo lỗi có thể chứa địa chỉ hay một phần thân trả lời.
    if (signal.aborted || (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError"))) {
      return { error: "source_timeout" };
    }
    return { error: "source_down" };
  }
}
