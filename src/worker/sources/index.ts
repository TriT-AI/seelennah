import type { JobAd, SourceName } from "../../jobs/ads";
import type { SearchQuery } from "../../jobs/search";
import type { Bindings } from "../types";
import { arbeitnow } from "./arbeitnow";
import type { SourceError } from "./fetch";

export type { SourceError } from "./fetch";

/** `keys` trả các khóa đệm cần cho một truy vấn; `load` tải một khóa. PR 4 gọi hai hàm này y như PR 3. */
export type Source = {
  name: SourceName;
  keys(query: SearchQuery): Promise<string[]>;
  load(key: string, send?: typeof fetch): Promise<JobAd[] | { error: SourceError }>;
};

// Mọi nguồn đã biết. Nguồn không có ở đây thì không bao giờ chạy, dù `JOBS_SOURCES` ghi gì.
const KNOWN: readonly Source[] = [arbeitnow];

/** Nguồn đang bật: tên trong `env.JOBS_SOURCES` (cách nhau bằng dấu phẩy) giao với các nguồn đã biết; tên lạ bỏ qua. */
export function enabledSources(env: Bindings): Source[] {
  const wanted = new Set(String(env.JOBS_SOURCES ?? "").split(",").map((name) => name.trim()));
  return KNOWN.filter((source) => wanted.has(source.name));
}
