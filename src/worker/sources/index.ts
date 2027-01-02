import type { JobAd, SourceName } from "../../jobs/ads";
import type { SearchQuery } from "../../jobs/search";
import type { Bindings } from "../types";
import { adzuna } from "./adzuna";
import { arbeitnow } from "./arbeitnow";
import { company } from "./company";
import type { SourceError } from "./fetch";

export type { SourceError } from "./fetch";

/**
 * Kết quả `load`: tin, hay lỗi đã phân loại (nguồn hỏng: DO ghi dấu lỗi và lùi lại), hay `skipped` (nguồn KHÔNG được gọi
 * lần này vì lý do nằm ở phía ta, không phải lỗi của nguồn: DO bỏ nguồn, không ghi dấu lỗi, không ghi đệm).
 * - `needs_query`: nguồn cần chính truy vấn để gọi mà người gọi không có (cron của PR 4 chỉ có khóa);
 * - `unusable_query`: truy vấn không dùng được (rỗng sau chuẩn hóa, hay URL mã hóa quá dài).
 */
export type Loaded = JobAd[] | { error: SourceError } | { skipped: "needs_query" | "unusable_query" };

/**
 * `keys` trả các khóa đệm cần cho một truy vấn; `load` tải một khóa. PR 4 gọi hai hàm này y như PR 3, với `query = null`.
 *
 * `load` nhận cả khóa lẫn truy vấn: nguồn có tìm phía server (Adzuna) tự tính lại khóa từ truy vấn và từ chối nếu lệch,
 * rồi gửi đi ĐÚNG chuỗi đã băm, để nội dung đệm là hàm thuần của khóa. Nguồn không tìm phía server (Arbeitnow) bỏ qua truy vấn.
 * Truy vấn chỉ đi qua tham số, không nguồn nào được giữ nó sau khi `load` trả về.
 * `metered`: mỗi lần `load` thật sự gọi ra ngoài tốn hạn mức key của chủ dự án, nên DO giữ ngân sách (xem JobSourceDO).
 */
export type Source = {
  name: SourceName;
  metered?: boolean;
  /** Lượt tìm chỉ đọc đệm, không bao giờ gọi nguồn; cron và `JobSourceDO.refresh` lo việc tải. Cho nguồn có quá nhiều địa chỉ để bắt người dùng chờ. */
  background?: boolean;
  keys(query: SearchQuery): Promise<string[]>;
  /** `full`: nguồn có mô tả đầy đủ thì ghi vào đây theo `id` tin. */
  load(key: string, query: SearchQuery | null, send?: typeof fetch, full?: Map<string, string>): Promise<Loaded>;
};

/**
 * Nguồn đang bật: tên trong `env.JOBS_SOURCES` (cách nhau bằng dấu phẩy) giao với các nguồn đã biết; tên lạ bỏ qua.
 * Adzuna cần thêm CẢ HAI secret (khác rỗng): thiếu một thì không bao giờ bật, dù `JOBS_SOURCES` ghi gì.
 */
export function enabledSources(env: Bindings): Source[] {
  const wanted = new Set(String(env.JOBS_SOURCES ?? "").split(",").map((name) => name.trim()));
  const known: Source[] = [arbeitnow, company];
  const id = typeof env.ADZUNA_APP_ID === "string" ? env.ADZUNA_APP_ID.trim() : "";
  const key = typeof env.ADZUNA_APP_KEY === "string" ? env.ADZUNA_APP_KEY.trim() : "";
  if (id !== "" && key !== "") known.push(adzuna(id, key));
  return known.filter((source) => wanted.has(source.name));
}
