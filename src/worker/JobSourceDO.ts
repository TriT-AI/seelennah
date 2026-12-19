import { DurableObject } from "cloudflare:workers";
import type { JobAd, SourceName } from "../jobs/ads";
import { matchAds, type SearchQuery, type SearchResult, type SourceState, type SourceStatus } from "../jobs/search";
import { CACHE, decide, isCacheKey, markFailed, quantise, readCache, readMeta, usable, writeCache, type CacheRow } from "./jobCache";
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
type Known = { fetchedAt: number; failedAt: number | null; ads: JobAd[] };
const MAX_KNOWN = 16; // Arbeitnow 3 trang x ~1,5 MB + các khóa Adzuna nhỏ: tối đa khoảng 25 MB trong 128 MB của DO

/** Bản mới hơn trong hai bản biết về cùng một khóa; hòa thì bản trong bộ nhớ (DO là bên ghi duy nhất). */
function newer(stored: Pick<CacheRow, "fetchedAt" | "failedAt"> | null, mem: Known | undefined): Pick<CacheRow, "fetchedAt" | "failedAt"> | null {
  if (!stored) return mem ?? null;
  if (!mem) return stored;
  const at = (r: Pick<CacheRow, "fetchedAt" | "failedAt">) => Math.max(r.fetchedAt, r.failedAt ?? 0);
  return at(mem) >= at(stored) ? mem : stored;
}

export class JobSourceDO extends DurableObject<Bindings> {
  // Mỗi khóa đệm một "hàng chờ": đọc đệm, quyết định, gọi nguồn, ghi đệm là MỘT lượt, không xen nhau. Lượt sau thấy đệm
  // mới của lượt trước và không gọi nguồn nữa (single-flight). Giữ trong bộ nhớ, tự xóa khi hết người chờ.
  private queues = new Map<string, Promise<void>>();
  // Lần cuối biết về từng khóa đệm (giờ tải, giờ lỗi, tin đã phân tích), theo bộ nhớ DO. Có ba việc: D1 ghi hỏng thì vẫn
  // nhớ để không gọi nguồn lại; không đọc và phân tích lại ~1,5 MB payload mỗi lượt tìm; và không mang truy vấn (chỉ có khóa).
  private known = new Map<string, Known>();

  /** Tin đã lọc theo truy vấn. `now` chỉ để test điều khiển đồng hồ; chạy thật thì `load` tự lấy giờ. */
  async search(query: SearchQuery, now?: number): Promise<SearchResult> {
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
  async adsFor(source: SourceName, key: string, maxAgeMs: number, now?: number): Promise<{ ads: JobAd[]; status: SourceStatus }> {
    const found = enabledSources(this.env).find((s) => s.name === source);
    // Khóa sai khuôn thì không đụng tới D1 hay nguồn (D1 sẽ từ chối ghi, và không có gì đáng đệm).
    if (!found || !isCacheKey(key)) return { ads: [], status: { source, state: "down", fetchedAt: null } };
    return this.exclusive(`${source}|${key}`, () => this.load(found, key, maxAgeMs, now));
  }

  private async fromSource(source: Source, query: SearchQuery, now: number | undefined): Promise<{ list: JobAd[]; status: SourceStatus }> {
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

  private async load(source: Source, key: string, maxAgeMs: number, now: number | undefined): Promise<{ ads: JobAd[]; status: SourceStatus }> {
    // Giờ lấy ở đây, lúc lượt này thật sự chạy (sau khi đã chờ trong hàng), không phải lúc request tới. `now` chỉ để test.
    const t = now ?? Date.now();
    // Giờ trả cho người dùng luôn làm tròn xuống 10 phút, kể cả giờ lẻ đọc từ D1: xem `quantise`.
    const status = (state: SourceState, fetchedAt: number | null): SourceStatus => ({ source: source.name, state, fetchedAt: fetchedAt === null ? null : quantise(fetchedAt) });
    const at = quantise(t); // mọi giờ ta ghi, trong bộ nhớ hay D1, là giờ đã làm tròn
    // Hai nguồn sự thật: D1 (qua các lần khởi động lại) và bộ nhớ DO (nhớ cả khi D1 từ chối ghi). Lấy cái mới hơn.
    const stored = await this.guarded("read", () => readMeta(this.env.DB, key), null);
    const row = newer(stored, this.known.get(key));
    const verdict = decide(row, t, maxAgeMs);
    if (verdict === "fresh") return { ads: await this.adsOf(key, row!), status: status("fresh", row!.fetchedAt) };
    // Cũ nhưng còn dùng được (chưa quá 14 ngày) thì trả, đánh dấu "stale"; không thì không có gì để trả.
    const fallback = async (): Promise<{ ads: JobAd[]; status: SourceStatus }> =>
      usable(row, t) ? { ads: await this.adsOf(key, row!), status: status("stale", row!.fetchedAt) } : { ads: [], status: status("down", null) };
    if (verdict === "backoff") return fallback();

    // Đây là lệnh gọi ra ngoài duy nhất của mọi lượt tìm. Không truyền `send`: `fetch` toàn cục được tra lúc chạy.
    const result = await source.load(key);
    if (!Array.isArray(result)) {
      // Lỗi chỉ được phân loại (đã thế ở `fetchSourceJson`), không chép lỗi nào vào đâu. Giữ nguyên tin cũ.
      const kept = row && row.fetchedAt > 0 ? await this.adsOf(key, row) : [];
      // Dù D1 ghi được hay không, bộ nhớ nhớ dấu lỗi: D1 hỏng không được thành bão gọi nguồn.
      this.remember(key, { fetchedAt: row?.fetchedAt ?? 0, failedAt: at, ads: kept });
      await this.guarded("markFailed", () => markFailed(this.env.DB, key, t), undefined);
      return fallback();
    }
    this.remember(key, { fetchedAt: at, failedAt: null, ads: result });
    await this.guarded("write", () => writeCache(this.env.DB, key, result, t), undefined);
    return { ads: result, status: status("fresh", at) };
  }

  /** Tin của đúng bản `row.fetchedAt`: từ bộ nhớ nếu có, không thì đọc D1 một lần rồi nhớ. */
  private async adsOf(key: string, row: Pick<CacheRow, "fetchedAt">): Promise<JobAd[]> {
    const mem = this.known.get(key);
    if (mem && mem.fetchedAt === row.fetchedAt) return mem.ads;
    const full = await this.guarded("read", () => readCache(this.env.DB, key), null);
    if (!full || full.fetchedAt !== row.fetchedAt) return [];
    this.remember(key, { fetchedAt: full.fetchedAt, failedAt: full.failedAt, ads: full.ads });
    return full.ads;
  }

  /** Nhớ có trần: quá `MAX_KNOWN` khóa thì bỏ khóa cũ nhất (Map giữ thứ tự thêm vào). */
  private remember(key: string, entry: Known): void {
    this.known.delete(key);
    this.known.set(key, entry);
    while (this.known.size > MAX_KNOWN) this.known.delete(this.known.keys().next().value!);
  }

  /** Lỗi D1 không làm hỏng lượt tìm. Chỉ ghi `err.name`: thông báo lỗi có thể chứa câu SQL hay dữ liệu. */
  private async guarded<T>(op: string, work: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await work();
    } catch (err) {
      console.warn("job_cache", op, err instanceof Error ? err.name : "Error");
      return fallback;
    }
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
