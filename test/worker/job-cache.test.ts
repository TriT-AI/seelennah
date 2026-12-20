import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import type { JobAd } from "../../src/jobs/ads";
import { CACHE, decide, markFailed, readCache, writeCache, type CacheRow } from "../../src/worker/jobCache";

// Mối đe dọa:
//  - Đệm dùng chung mà có dấu vết người dùng (cột user, IP, phiên, giờ tìm) thì thành sổ ghi ai tìm gì.
//  - Kẻ chiếm nguồn hay kẻ sửa D1 nhét tin độc (link `javascript:`) vào đệm: máy không được nhận lại.
//  - Đệm phình vô hạn làm đầy D1 500 MB (gói miễn phí), khi đó mọi lần ghi của mọi người đều hỏng.
//  - Nguồn sập thì cả bầy request dội vào nó mỗi lần có người bấm, hoặc đệm cũ bị xóa mất đúng lúc cần nhất.

const HOUR = 3_600_000;
const MIN = 60_000;
const DAY = 24 * HOUR;
const NOW = 1_800_000_000_000; // chia hết cho 10 phút
const BUCKET = 10 * MIN;
const q = (t: number) => Math.floor(t / BUCKET) * BUCKET; // mọi giờ trong đệm là bội của 10 phút, làm tròn xuống

const ad = (n: number, over: Partial<JobAd> = {}): JobAd => ({
  id: `arbeitnow:job-${n}`,
  source: "arbeitnow",
  title: `Entwickler ${n}`,
  company: "Haus GmbH",
  location: "Berlin",
  remote: false,
  url: `https://www.arbeitnow.com/jobs/companies/haus/job-${n}`,
  posted: "2025-01-01",
  tags: ["IT"],
  text: "Wir suchen",
  ...over,
});

const row = (over: Partial<CacheRow> = {}): CacheRow => ({ ads: [], fetchedAt: NOW - 10 * MIN, failedAt: null, ...over });

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM job_cache").run();
});

const count = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM job_cache").first<{ n: number }>())!.n;

test("không có người dùng: đúng bốn cột, không cột nào chỉ tới người", async () => {
  const { results } = await env.DB.prepare("PRAGMA table_info(job_cache)").all<{ name: string }>();
  expect(results.map((c) => c.name).sort()).toEqual(["cache_key", "failed_at", "fetched_at", "payload"]);
  const { results: fks } = await env.DB.prepare("PRAGMA foreign_key_list(job_cache)").all();
  expect(fks).toEqual([]);
});

test("ghi rồi đọc ra đúng tin", async () => {
  await writeCache(env.DB, "arbeitnow:p1", [ad(1), ad(2)], NOW);
  expect(await readCache(env.DB, "arbeitnow:p1")).toEqual({ ads: [ad(1), ad(2)], fetchedAt: NOW, failedAt: null });
  expect(await readCache(env.DB, "arbeitnow:p2")).toBeNull();
});

test("ghi đè khóa cũ, và xóa dấu failed_at", async () => {
  await writeCache(env.DB, "arbeitnow:p1", [ad(1)], NOW - HOUR);
  await markFailed(env.DB, "arbeitnow:p1", NOW - 1000);
  expect((await readCache(env.DB, "arbeitnow:p1"))!.failedAt).toBe(q(NOW - 1000));
  await writeCache(env.DB, "arbeitnow:p1", [ad(2)], NOW);
  expect(await readCache(env.DB, "arbeitnow:p1")).toEqual({ ads: [ad(2)], fetchedAt: NOW, failedAt: null });
  expect(await count()).toBe(1);
});

test("payload bị sửa tay: tin có link xấu hay sai khuôn bị bỏ khi đọc", async () => {
  const payload = JSON.stringify([ad(1), ad(2, { url: "javascript:alert(1)" }), ad(3, { url: "http://www.arbeitnow.com/x" }), { title: "thiếu hết" }, "chuỗi", null, ad(4)]);
  await env.DB.prepare("INSERT INTO job_cache VALUES (?,?,?,?)").bind("arbeitnow:p1", NOW, null, payload).run();
  const got = await readCache(env.DB, "arbeitnow:p1");
  expect(got!.ads.map((a) => a.id)).toEqual(["arbeitnow:job-1", "arbeitnow:job-4"]);
});

test("payload không phải JSON, hay không phải mảng: đọc ra rỗng, không ném lỗi", async () => {
  for (const payload of ["{không phải json", '{"a":1}', "null", '"x"']) {
    await env.DB.prepare("INSERT OR REPLACE INTO job_cache VALUES (?,?,?,?)").bind("arbeitnow:p1", NOW, null, payload).run();
    expect(await readCache(env.DB, "arbeitnow:p1")).toEqual({ ads: [], fetchedAt: NOW, failedAt: null });
  }
});

test("trần payload là 1.000.000 byte (chừa dư dưới 2.000.000 của một hàng D1)", () => {
  expect(CACHE.maxPayload).toBe(1_000_000);
});

test("2.000 tin x 1.000 chữ ệ: payload không vượt 1.000.000 byte, giữ các tin đầu", async () => {
  const big = Array.from({ length: 2000 }, (_, i) => ad(i, { text: "ệ".repeat(1000) }));
  await writeCache(env.DB, "arbeitnow:p1", big, NOW);
  const stored = await env.DB.prepare("SELECT payload FROM job_cache").first<{ payload: string }>();
  expect(new TextEncoder().encode(stored!.payload).length).toBeLessThanOrEqual(CACHE.maxPayload);
  const got = (await readCache(env.DB, "arbeitnow:p1"))!.ads;
  expect(got.length).toBeGreaterThan(100);
  expect(got.length).toBeLessThan(2000);
  expect(got.map((a) => a.id)).toEqual(big.slice(0, got.length).map((a) => a.id));
});

test("khóa lạ bị từ chối, không thành hàng", async () => {
  for (const key of ["", "x".repeat(101), "a b", "arbeitnow:p1'; DROP TABLE job_cache;--", "ệ"]) {
    await expect(writeCache(env.DB, key, [ad(1)], NOW)).rejects.toThrow();
    await expect(markFailed(env.DB, key, NOW)).rejects.toThrow();
  }
  expect(await count()).toBe(0);
});

test("decide", () => {
  expect(decide(null, NOW, CACHE.freshMs)).toBe("refresh");
  expect(decide(row({ fetchedAt: NOW - 59 * MIN }), NOW, CACHE.freshMs)).toBe("fresh");
  expect(decide(row({ fetchedAt: NOW - 61 * MIN }), NOW, CACHE.freshMs)).toBe("refresh");
  // Giờ lỗi được làm tròn xuống tới 10 phút, nên thật ra lỗi có thể xảy ra tới 10 phút SAU giờ ghi. Chờ 5 phút + 10 phút
  // làm tròn: không bao giờ thử lại sớm hơn 5 phút sau lỗi thật, dù có hay không có bản cũ.
  expect(decide(row({ fetchedAt: NOW - 2 * HOUR, failedAt: NOW - 14 * MIN }), NOW, CACHE.freshMs)).toBe("backoff");
  expect(decide(row({ fetchedAt: 0, failedAt: NOW - 14 * MIN }), NOW, CACHE.freshMs)).toBe("backoff");
  expect(decide(row({ fetchedAt: NOW - 2 * HOUR, failedAt: NOW - 16 * MIN }), NOW, CACHE.freshMs)).toBe("refresh");
  // PR 4 chạy hằng ngày: 20 giờ.
  expect(decide(row({ fetchedAt: NOW - 19 * HOUR }), NOW, 20 * HOUR)).toBe("fresh");
  expect(decide(row({ fetchedAt: NOW - 21 * HOUR }), NOW, 20 * HOUR)).toBe("refresh");
  // Hàng chỉ có dấu lỗi (fetchedAt = 0) không bao giờ là "fresh".
  expect(decide(row({ fetchedAt: 0 }), NOW, CACHE.freshMs)).toBe("refresh");
});

test("dọn: hàng quá 14 ngày bị xóa ở lần ghi kế tiếp, hàng 13 ngày còn", async () => {
  await writeCache(env.DB, "arbeitnow:p2", [ad(1)], NOW - 15 * DAY);
  await writeCache(env.DB, "arbeitnow:p3", [ad(2)], NOW - 13 * DAY);
  // Lần ghi p3 (13 ngày trước) chưa dọn được p2 vì lúc đó p2 mới 2 ngày tuổi. Giờ ghi p1 ở NOW.
  await writeCache(env.DB, "arbeitnow:p1", [ad(3)], NOW);
  expect(await readCache(env.DB, "arbeitnow:p2")).toBeNull();
  expect(await readCache(env.DB, "arbeitnow:p3")).not.toBeNull();
  expect(await readCache(env.DB, "arbeitnow:p1")).not.toBeNull();
});

test("dọn: 1.001 hàng thành 1.000, hàng cũ nhất mất", async () => {
  const insert = env.DB.prepare("INSERT INTO job_cache VALUES (?,?,?,?)");
  const rows = Array.from({ length: CACHE.maxRows }, (_, i) => insert.bind(`k${i}`, NOW - 1000 - i * 1000, null, "[]"));
  for (let i = 0; i < rows.length; i += 100) await env.DB.batch(rows.slice(i, i + 100));
  expect(await count()).toBe(1000);
  await writeCache(env.DB, "arbeitnow:p1", [ad(1)], NOW);
  expect(await count()).toBe(1000);
  expect(await readCache(env.DB, "arbeitnow:p1")).not.toBeNull();
  expect(await readCache(env.DB, "k0")).not.toBeNull();
  expect(await readCache(env.DB, `k${CACHE.maxRows - 1}`)).toBeNull(); // cũ nhất
});

test("markFailed cũng bị chặn số hàng (khóa mới không làm đệm phình)", async () => {
  const insert = env.DB.prepare("INSERT INTO job_cache VALUES (?,?,?,?)");
  const rows = Array.from({ length: CACHE.maxRows }, (_, i) => insert.bind(`k${i}`, NOW - 1000 - i, null, "[]"));
  for (let i = 0; i < rows.length; i += 100) await env.DB.batch(rows.slice(i, i + 100));
  await markFailed(env.DB, "arbeitnow:p1", NOW);
  expect(await count()).toBe(1000);
});

test("markFailed không xóa tin cũ của hàng đã có", async () => {
  await writeCache(env.DB, "arbeitnow:p1", [ad(1)], NOW - 2 * HOUR);
  await markFailed(env.DB, "arbeitnow:p1", NOW);
  expect(await readCache(env.DB, "arbeitnow:p1")).toEqual({ ads: [ad(1)], fetchedAt: NOW - 2 * HOUR, failedAt: NOW });
});

test("markFailed trên khóa chưa có: thêm hàng fetched_at = 0, payload []", async () => {
  await markFailed(env.DB, "arbeitnow:p1", NOW);
  const r = await env.DB.prepare("SELECT * FROM job_cache").first();
  expect(r).toEqual({ cache_key: "arbeitnow:p1", fetched_at: 0, failed_at: NOW, payload: "[]" });
});

test("dấu lỗi (fetched_at = 0) còn trong lúc chờ thử lại dù dọn đệm chạy ở khóa khác", async () => {
  await markFailed(env.DB, "arbeitnow:p2", NOW - MIN);
  await writeCache(env.DB, "arbeitnow:p1", [ad(1)], NOW);
  expect((await readCache(env.DB, "arbeitnow:p2"))!.failedAt).toBe(q(NOW - MIN));
});

test("nguồn sập quá 14 ngày: bỏ tin quá hạn nhưng dấu lỗi vẫn còn để không dội vào nguồn", async () => {
  await writeCache(env.DB, "arbeitnow:p1", [ad(1)], NOW - 15 * DAY);
  await markFailed(env.DB, "arbeitnow:p1", NOW);
  expect(await readCache(env.DB, "arbeitnow:p1")).toEqual({ ads: [], fetchedAt: 0, failedAt: NOW });
});

// ---------- Giờ làm tròn xuống 10 phút: không ai suy ra giờ tìm chính xác của người khác ----------

test("writeCache và markFailed chỉ ghi giờ là bội của 10 phút, làm tròn xuống", async () => {
  const exact = NOW + 3 * MIN + 22_517; // 3 phút 22,517 giây sau mốc
  await writeCache(env.DB, "arbeitnow:p1", [ad(1)], exact);
  await markFailed(env.DB, "arbeitnow:p2", exact);
  await markFailed(env.DB, "arbeitnow:p1", exact + 7 * MIN);
  const rows = (await env.DB.prepare("SELECT cache_key, fetched_at, failed_at FROM job_cache ORDER BY cache_key").all<{ cache_key: string; fetched_at: number; failed_at: number | null }>()).results;
  expect(rows).toEqual([
    { cache_key: "arbeitnow:p1", fetched_at: NOW, failed_at: NOW + BUCKET },
    { cache_key: "arbeitnow:p2", fetched_at: 0, failed_at: NOW },
  ]);
  for (const r of rows) {
    expect(r.fetched_at % BUCKET).toBe(0);
    expect((r.failed_at ?? 0) % BUCKET).toBe(0);
  }
});

test("làm tròn 10 phút không làm hỏng độ mới: tải lúc nào cũng còn mới ít nhất 50 phút, và hết hạn trong 60 phút", async () => {
  for (const offset of [0, 1, 5 * MIN, 9 * MIN + 59_999]) {
    const fetched = q(NOW + offset);
    expect(decide(row({ fetchedAt: fetched }), NOW + offset + 50 * MIN, CACHE.freshMs)).toBe("fresh");
    expect(decide(row({ fetchedAt: fetched }), NOW + offset + 60 * MIN, CACHE.freshMs)).toBe("refresh");
  }
});

test("dấu lỗi làm tròn xuống vẫn chờ đủ 5 phút sau lỗi thật, nhiều nhất 15 phút", () => {
  for (const offset of [0, 1, 5 * MIN, 9 * MIN + 59_999]) {
    const failedAt = q(NOW + offset);
    const stale = NOW - 2 * HOUR;
    expect(decide(row({ fetchedAt: stale, failedAt }), NOW + offset + 5 * MIN - 1, CACHE.freshMs)).toBe("backoff");
    expect(decide(row({ fetchedAt: stale, failedAt }), failedAt + 15 * MIN, CACHE.freshMs)).toBe("refresh");
  }
});
