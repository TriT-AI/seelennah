import type { JobAd, SourceName } from "../../jobs/ads";
import type { SearchQuery } from "../../jobs/search";
import type { Bindings } from "../types";
import { adzuna } from "./adzuna";
import { arbeitnow } from "./arbeitnow";
import type { SourceError } from "./fetch";

export type { SourceError } from "./fetch";

/** `keys` trả các khóa đệm cần cho một truy vấn; `load` tải một khóa. PR 4 gọi hai hàm này y như PR 3. */
export type Source = {
  name: SourceName;
  keys(query: SearchQuery): Promise<string[]>;
  load(key: string, send?: typeof fetch): Promise<JobAd[] | { error: SourceError }>;
};

/**
 * Nguồn đang bật: tên trong `env.JOBS_SOURCES` (cách nhau bằng dấu phẩy) giao với các nguồn đã biết; tên lạ bỏ qua.
 * Adzuna cần thêm CẢ HAI secret (khác rỗng): thiếu một thì không bao giờ bật, dù `JOBS_SOURCES` ghi gì.
 */
export function enabledSources(env: Bindings): Source[] {
  const wanted = new Set(String(env.JOBS_SOURCES ?? "").split(",").map((name) => name.trim()));
  const known: Source[] = [arbeitnow];
  const id = typeof env.ADZUNA_APP_ID === "string" ? env.ADZUNA_APP_ID.trim() : "";
  const key = typeof env.ADZUNA_APP_KEY === "string" ? env.ADZUNA_APP_KEY.trim() : "";
  if (id !== "" && key !== "") known.push(adzuna(id, key));
  return known.filter((source) => wanted.has(source.name));
}
