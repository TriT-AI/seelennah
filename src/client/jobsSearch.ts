import { type JobAd, parseFullText, parseJobAd, SOURCE_NAMES } from "../jobs/ads";
import { MAX_RESULTS, type SearchQuery, type SearchResult, type SourceStatus } from "../jobs/search";
import { api } from "./api";
import { ApiError, errorText, userError } from "./errors";

/** Mã lỗi của server -> câu tiếng Việt. Câu cố định: không ghép truy vấn hay thân lỗi vào. */
const TEXT: Record<string, string> = {
  invalid: "Chức danh cần 1–60 chữ, nơi tối đa 60 chữ.",
  slow_down: "Bạn tìm hơi nhanh. Chờ một chút.",
  source_down: "Nguồn tin đang lỗi. Thử lại sau.",
  no_source: "Chưa có nguồn tin nào được bật.",
};
const FALLBACK = "Không tìm được. Kiểm tra mạng rồi thử lại.";

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const STATES = ["fresh", "stale", "down"];

const parseStatus = (value: unknown): SourceStatus | null => {
  if (!isPlainObject(value) || Object.keys(value).length !== 3) return null;
  const { source, state, fetchedAt } = value;
  if (typeof source !== "string" || !(SOURCE_NAMES as readonly string[]).includes(source) || typeof state !== "string" || !STATES.includes(state)) return null;
  if (fetchedAt !== null && !(typeof fetchedAt === "number" && Number.isFinite(fetchedAt))) return null;
  return { source: source as SourceStatus["source"], state: state as SourceStatus["state"], fetchedAt };
};

/**
 * Tìm tin qua server. Chỉ ba trường của truy vấn đi (chức danh, nơi, cờ từ xa), trong THÂN chứ không trong URL.
 * Trả lời của server là dữ liệu không đáng tin: từng tin phải qua `parseJobAd` (tin xấu bị bỏ), quá 30 tin thì cắt,
 * `sources` sai khuôn thì thành rỗng. Lỗi nào cũng thành câu cố định, không đính kèm lỗi gốc.
 */
export async function searchJobs(query: SearchQuery): Promise<SearchResult> {
  let reply: unknown;
  try {
    // Dựng lại đối tượng với đúng ba khóa: một trường thừa trên `query` (kiểu hay chạy lệch) cũng không đi được.
    reply = await api("POST", "/jobs/search", { title: query.title, region: query.region, remoteOnly: query.remoteOnly });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === "unauthorized") throw userError(errorText(error));
      throw userError(Object.hasOwn(TEXT, error.code) ? TEXT[error.code]! : FALLBACK);
    }
    throw userError(FALLBACK);
  }
  if (!isPlainObject(reply)) return { ads: [], sources: [] };
  const ads: JobAd[] = [];
  const seen = new Set<string>(); // id trùng làm hai thẻ chung khóa và chung điểm
  if (Array.isArray(reply.ads)) {
    for (const raw of reply.ads) {
      const ad = parseJobAd(raw);
      if (ad && !seen.has(ad.id)) {
        seen.add(ad.id);
        ads.push(ad);
      }
      if (ads.length >= MAX_RESULTS) break;
    }
  }
  const sources: SourceStatus[] = [];
  if (Array.isArray(reply.sources)) {
    for (const raw of reply.sources) {
      const status = parseStatus(raw);
      if (!status) {
        sources.length = 0; // một mục sai khuôn: coi cả `sources` là sai khuôn
        break;
      }
      sources.push(status);
    }
  }
  // Mô tả đầy đủ: chỉ cho tin đã nhận ở trên, và phải qua cùng bộ kiểm chữ. Không qua thì tin vẫn hiện, chỉ không có chữ đầy đủ.
  const full: Record<string, string> = {};
  if (isPlainObject(reply.full)) {
    for (const ad of ads) {
      const text = Object.hasOwn(reply.full, ad.id) ? parseFullText(reply.full[ad.id]) : null;
      if (text !== null) full[ad.id] = text;
    }
  }
  return { ads, sources, ...(Object.keys(full).length > 0 && { full }) };
}
