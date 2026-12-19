import { DurableObject } from "cloudflare:workers";
import type { JobAd, SourceName } from "../jobs/ads";
import { matchAds, type SearchQuery, type SearchResult, type SourceState, type SourceStatus } from "../jobs/search";
import { CACHE, decide, isCacheKey, markFailed, readCache, usable, writeCache } from "./jobCache";
import { enabledSources, type Source } from "./sources";
import type { Bindings } from "./types";

/**
 * Gọi nguồn tin, đệm và lọc. Một instance duy nhất (tên "v1"), không dùng `ctx.storage`: không có gì để rò.
 *
 * Vì sao là Durable Object mà không phải Worker: một trang Arbeitnow ~2,2 MB JSON, Worker gói miễn phí chỉ có 10 ms CPU
 * còn DO có 30 giây; và một instance cho mọi người nên mỗi khóa đệm có đúng một lần gọi nguồn dù N người tìm cùng lúc.
 *
 * Truy vấn chỉ sống trong biến cục bộ của `search` lúc lọc. Nó không bao giờ vào `adsFor`, D1, `console` hay thông báo lỗi.
 */
export class JobSourceDO extends DurableObject<Bindings> {
  // Mỗi khóa đệm một "hàng chờ": đọc đệm, quyết định, gọi nguồn, ghi đệm là MỘT lượt, không xen nhau. Lượt sau thấy đệm
  // mới của lượt trước và không gọi nguồn nữa (single-flight). Giữ trong bộ nhớ, tự xóa khi hết người chờ.
  private queues = new Map<string, Promise<void>>();

  /** Tin đã lọc theo truy vấn. `now` do Worker đặt, để test điều khiển được đồng hồ. */
  async search(query: SearchQuery, now: number): Promise<SearchResult> {
    const sources = enabledSources(this.env);
    const loaded = await Promise.all(sources.map((source) => this.fromSource(source, query, now)));
    const seen = new Set<string>();
    const ads: JobAd[] = [];
    for (const { list } of loaded) {
      for (const ad of list) {
        if (!seen.has(ad.id)) {
          seen.add(ad.id);
          ads.push(ad);
        }
      }
    }
    return { ads: matchAds(ads, query), sources: loaded.map(({ status }) => status) };
  }

  /** Tin của một khóa đệm. Công khai để PR 4 gọi với `maxAgeMs` = 20 giờ. Không nhận truy vấn. */
  async adsFor(source: SourceName, key: string, maxAgeMs: number, now: number): Promise<{ ads: JobAd[]; status: SourceStatus }> {
    const found = enabledSources(this.env).find((s) => s.name === source);
    // Khóa sai khuôn thì không đụng tới D1 hay nguồn (D1 sẽ từ chối ghi, và không có gì đáng đệm).
    if (!found || !isCacheKey(key)) return { ads: [], status: { source, state: "down", fetchedAt: null } };
    return this.exclusive(`${source}|${key}`, () => this.load(found, key, maxAgeMs, now));
  }

  private async fromSource(source: Source, query: SearchQuery, now: number): Promise<{ list: JobAd[]; status: SourceStatus }> {
    const keys = await source.keys(query);
    const parts = await Promise.all(keys.map((key) => this.adsFor(source.name, key, CACHE.freshMs, now)));
    const states = parts.map((part) => part.status.state);
    // "down" chỉ khi mọi khóa đều "down"; còn một phần có tin mà không phải tất cả mới thì là "stale".
    const state: SourceState = states.every((s) => s === "fresh") ? "fresh" : states.every((s) => s === "down") ? "down" : "stale";
    const times = parts.map((part) => part.status.fetchedAt).filter((t): t is number => t !== null);
    return {
      list: parts.flatMap((part) => part.ads),
      status: { source: source.name, state, fetchedAt: times.length > 0 ? Math.min(...times) : null },
    };
  }

  private async load(source: Source, key: string, maxAgeMs: number, now: number): Promise<{ ads: JobAd[]; status: SourceStatus }> {
    const status = (state: SourceState, fetchedAt: number | null): SourceStatus => ({ source: source.name, state, fetchedAt });
    const row = await readCache(this.env.DB, key);
    const verdict = decide(row, now, maxAgeMs);
    if (verdict === "fresh") return { ads: row!.ads, status: status("fresh", row!.fetchedAt) };
    // Cũ nhưng còn dùng được (chưa quá 14 ngày) thì trả, đánh dấu "stale"; không thì không có gì để trả.
    const fallback = (): { ads: JobAd[]; status: SourceStatus } =>
      usable(row, now) ? { ads: row.ads, status: status("stale", row.fetchedAt) } : { ads: [], status: status("down", null) };
    if (verdict === "backoff") return fallback();

    // Đây là lệnh gọi ra ngoài duy nhất của mọi lượt tìm. Không truyền `send`: `fetch` toàn cục được tra lúc chạy.
    const result = await source.load(key);
    if (!Array.isArray(result)) {
      // Lỗi chỉ được phân loại (đã thế ở `fetchSourceJson`), không chép lỗi nào vào đâu. Giữ nguyên tin cũ.
      await markFailed(this.env.DB, key, now);
      return fallback();
    }
    await writeCache(this.env.DB, key, result, now);
    return { ads: result, status: status("fresh", now) };
  }

  private async exclusive<T>(key: string, work: () => Promise<T>): Promise<T> {
    const before = this.queues.get(key) ?? Promise.resolve();
    const run = before.then(work);
    const tail = run.then(() => {}, () => {});
    this.queues.set(key, tail);
    try {
      return await run;
    } finally {
      if (this.queues.get(key) === tail) this.queues.delete(key);
    }
  }
}
