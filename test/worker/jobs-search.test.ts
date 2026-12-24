import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { JobAd } from "../../src/jobs/ads";
import type { SearchResult } from "../../src/jobs/search";
import { writeCache } from "../../src/worker/jobCache";
import { newUser, request, resetJobCache, type User } from "./helpers";

// Mối đe dọa:
//  - Người lạ (chưa đăng nhập) hay trang web khác mượn trình duyệt của người dùng để đốt hạn mức và gọi nguồn.
//  - Một tài khoản (đăng ký mở 50/ngày) bấm tìm liên tục, hay đổi truy vấn liên tục, để dội vào Arbeitnow: mỗi truy vấn
//    mới KHÔNG được thành một lần gọi nguồn mới. Cùng lúc nhiều người tìm cũng chỉ một lần gọi.
//  - Đệm dùng chung rò thông tin giữa người: ai tìm gì, ai là ai. Truy vấn (chức danh, nơi) rơi vào D1, storage của DO hay log.
//  - Nguồn sập, trả trang chặn bot hay đổi khuôn làm app sập hoặc xóa mất đệm cũ đang dùng được.
//  - Thân khổng lồ.

const SENTINEL = "Zauberkoch-Q7x";
const NOT_THERE = "Nichtda-Z9";
const HOUR = 3_600_000;
const JAN_2025 = 1_735_689_600;
const URLS = [1, 2, 3].map((n) => `https://www.arbeitnow.com/api/job-board-api?page=${n}`);
const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8" };

const rawAd = (n: number, over: Record<string, unknown> = {}) => ({
  slug: `job-${n}`,
  company_name: "Haus GmbH",
  title: `Softwareentwickler ${n} (m/w/d)`,
  description: "<p>Wir suchen Verstärkung</p>",
  remote: false,
  url: `https://www.arbeitnow.com/jobs/companies/haus/job-${n}`,
  tags: ["IT"],
  job_types: ["full time"],
  location: "Berlin",
  created_at: JAN_2025 + n,
  ...over,
});
const PAGE = { data: [rawAd(1, { title: `${SENTINEL} (m/w/d)` }), rawAd(2), rawAd(3, { remote: true, location: "Remote" })], links: { next: null }, meta: { per_page: 300 } };
const page = (body: unknown = PAGE, init: ResponseInit = { status: 200, headers: JSON_TYPE }) => new Response(JSON.stringify(body), init);

const QUERY = { title: SENTINEL, region: "", remoteOnly: false };
const search = (user: User | undefined, body: unknown = QUERY, opts: { env?: object; headers?: Record<string, string> } = {}) =>
  request("POST", "/api/jobs/search", { ...(user && { user }), body, ...opts });

let fetchSpy: ReturnType<typeof spyFetch>;
const spyFetch = (impl: (url: string) => Promise<Response> | Response = () => page()) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => impl(typeof input === "string" ? input : (input as Request).url));

/** Nguồn được gọi đúng một lần cho mỗi trang cố định, không hơn: đây là trần chống dội vào nguồn. */
const onePerPage = () => expect(fetchSpy.mock.calls.map(([u]) => (typeof u === "string" ? u : (u as Request).url)).sort()).toEqual(URLS);

beforeEach(async () => {
  await resetJobCache();
  fetchSpy = spyFetch();
});
afterEach(() => vi.restoreAllMocks());

/** Mọi hàng của mọi bảng D1 thành một chuỗi, để tìm xem có thứ không được phép nằm trong đó. */
async function dump(skip: string[] = []): Promise<string> {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>();
  let out = "";
  for (const { name } of results) {
    if (skip.includes(name)) continue;
    const rows = await env.DB.prepare(`SELECT * FROM ${name}`).all();
    out += `${name}:${JSON.stringify(rows.results)}\n`;
  }
  return out;
}

// ---------- Cổng vào ----------

test("chưa đăng nhập: 401, không gọi nguồn, không chạm hạn mức", async () => {
  const limit = vi.fn(async () => ({ success: true }));
  const res = await search(undefined, QUERY, { env: { SEARCH_LIMIT: { limit } } });
  expect(res.status).toBe(401);
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(limit).not.toHaveBeenCalled(); // hạn mức theo người dùng nên phải sau requireUser
});

test("sai Origin: 403, không gọi nguồn", async () => {
  const user = await newUser();
  for (const origin of ["https://evil.test", "null", ""]) {
    const res = await search(user, QUERY, { headers: { Origin: origin } });
    expect(res.status).toBe(403);
  }
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("GET không phải đường tìm (truy vấn không bao giờ nằm trong URL)", async () => {
  const user = await newUser();
  const res = await request("GET", `/api/jobs/search?title=${SENTINEL}`, { user });
  expect(res.status).not.toBe(200);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test.each([
  ["khóa lạ skills", { ...QUERY, skills: ["java"] }],
  ["khóa lạ salaryMin", { ...QUERY, salaryMin: 5 }],
  ["thiếu remoteOnly", { title: "a", region: "" }],
  ["thiếu region", { title: "a", remoteOnly: false }],
  ["title 61 ký tự", { ...QUERY, title: "a".repeat(61) }],
  ["title rỗng", { ...QUERY, title: "  " }],
  ["region 61 ký tự", { ...QUERY, region: "b".repeat(61) }],
  ["remoteOnly là chuỗi", { ...QUERY, remoteOnly: "true" }],
  ["title là số", { ...QUERY, title: 5 }],
  ["title có ký tự điều khiển", { ...QUERY, title: "a\nb" }],
  ["mảng", [QUERY]],
  ["chuỗi", "title"],
  ["null", null],
])("thân sai khuôn (%s): 400, không gọi nguồn", async (_name, body) => {
  const user = await newUser();
  const res = await search(user, body);
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("thân không phải JSON: 400", async () => {
  const user = await newUser();
  const res = await request("POST", "/api/jobs/search", { user, headers: { "Content-Type": "text/plain" } });
  expect(res.status).toBe(400);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("trần thân: truy vấn hợp lệ thêm đệm trắng quá 2 KB thì 413, không gọi nguồn", async () => {
  const user = await newUser();
  const padded = `${JSON.stringify(QUERY)}${" ".repeat(3000)}`;
  const res = await app413(user, padded);
  expect(res.status).toBe(413);
  expect(await res.json()).toEqual({ error: "too_large" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("trần thân chung 64 KB cũng còn đó", async () => {
  const user = await newUser();
  const res = await app413(user, JSON.stringify({ ...QUERY, junk: "x".repeat(70_000) }));
  expect(res.status).toBe(413);
  expect(fetchSpy).not.toHaveBeenCalled();
});

// Gửi thân thô (không qua JSON.stringify của helper).
async function app413(user: User, raw: string) {
  const { app } = await import("../../src/worker/app");
  const { createExecutionContext } = await import("cloudflare:test");
  const unlimited = { limit: async () => ({ success: true }) };
  return app.request("https://app.test/api/jobs/search", {
    method: "POST",
    headers: { Origin: "https://app.test", "Content-Type": "application/json", Cookie: user.cookie },
    body: raw,
  }, { ...env, AUTH_LIMIT: unlimited, API_LIMIT: unlimited, AI_LIMIT: unlimited, SEARCH_LIMIT: unlimited, SEARCH_GLOBAL_LIMIT: unlimited } as never, createExecutionContext());
}

// ---------- Hạn mức ----------

test("hạn mức hết: 429 slow_down và KHÔNG gọi nguồn", async () => {
  const user = await newUser();
  const limit = vi.fn(async () => ({ success: false }));
  const res = await search(user, QUERY, { env: { SEARCH_LIMIT: { limit } } });
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: "slow_down" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("hạn mức tính theo NGƯỜI DÙNG, không theo IP: A hết lượt thì B vẫn tìm được", async () => {
  const [a, b] = [await newUser(), await newUser()];
  const used = new Map<string, number>();
  const limit = vi.fn(async ({ key }: { key: string }) => {
    used.set(key, (used.get(key) ?? 0) + 1);
    return { success: used.get(key)! <= 2 };
  });
  const opts = { env: { SEARCH_LIMIT: { limit } }, headers: { "CF-Connecting-IP": "203.0.113.7" } };
  expect([(await search(a, QUERY, opts)).status, (await search(a, QUERY, opts)).status, (await search(a, QUERY, opts)).status]).toEqual([200, 200, 429]);
  expect((await search(b, QUERY, opts)).status).toBe(200);
  expect([...used.keys()].sort()).toEqual([a.id, b.id].sort());
});

test("binding SEARCH_LIMIT có thật trong cấu hình (wrangler.jsonc), tách khỏi AI_LIMIT", () => {
  expect(typeof env.SEARCH_LIMIT.limit).toBe("function");
  expect(env.SEARCH_LIMIT).not.toBe(env.AI_LIMIT);
});

// ---------- Đệm dùng chung: không rò giữa người ----------

test("A và B tìm cùng truy vấn: mỗi trang một lần gọi nguồn, kết quả giống hệt, không dấu vết người nào trong đệm", async () => {
  const [a, b] = [await newUser(), await newUser()];
  const resA = await search(a);
  const textA = await resA.text();
  const resB = await search(b);
  const textB = await resB.text();
  expect(resA.status).toBe(200);
  expect(resB.status).toBe(200);
  onePerPage();
  expect(textA).toBe(textB);
  const body = JSON.parse(textA) as SearchResult;
  expect(body.ads.map((ad) => ad.title)).toEqual([`${SENTINEL} (m/w/d)`]);
  expect(textA).not.toContain(a.id);
  expect(textB).not.toContain(b.id);

  const cache = JSON.stringify((await env.DB.prepare("SELECT * FROM job_cache").all()).results);
  for (const secret of [a.id, b.id, a.cookie.split("=")[1]!, b.cookie.split("=")[1]!, "203.0.113"]) expect(cache).not.toContain(secret);
});

test("hai người tìm hai truy vấn khác nhau: cùng các hàng đệm (mỗi trang một hàng), không thêm lần gọi nguồn", async () => {
  const [a, b] = [await newUser(), await newUser()];
  await search(a, { title: SENTINEL, region: "Berlin", remoteOnly: false });
  await search(b, { title: "Softwareentwickler", region: "München", remoteOnly: true });
  onePerPage();
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM job_cache").first<{ n: number }>())!.n).toBe(URLS.length);
});

test("không khuếch đại: 20 truy vấn khác nhau của một người vẫn mỗi trang một lần gọi nguồn", async () => {
  const user = await newUser();
  for (let i = 0; i < 20; i++) await search(user, { title: `Beruf${i}x`, region: `Ort${i}`, remoteOnly: i % 2 === 0 });
  onePerPage();
});

test("nguồn được gọi đúng ba địa chỉ cố định, mỗi địa chỉ một lần", async () => {
  const user = await newUser();
  await search(user);
  onePerPage();
});

// ---------- Truy vấn không được lưu ----------

test("truy vấn không nằm ở đâu trong D1 ngoài chính tin công khai", async () => {
  const user = await newUser();
  expect((await search(user)).status).toBe(200);
  expect(await dump(["job_cache"])).not.toContain(SENTINEL);
  const row = await env.DB.prepare("SELECT cache_key, fetched_at, failed_at, payload FROM job_cache").first<Record<string, unknown>>();
  expect(row!.payload).toContain(SENTINEL); // vì nó nằm trong tin công khai của nguồn
  expect(`${row!.cache_key}${row!.fetched_at}${row!.failed_at}`).not.toContain(SENTINEL);
  expect(row!.cache_key).toBe("arbeitnow:p1");
});

test("truy vấn không có trong tin thì không có trong D1", async () => {
  const user = await newUser();
  expect((await search(user, { title: NOT_THERE, region: "Atlantis", remoteOnly: true })).status).toBe(200);
  const all = await dump();
  expect(all).not.toContain(NOT_THERE);
  expect(all).not.toContain("Atlantis");
});

test("truy vấn không nằm trong storage của Durable Object", async () => {
  const user = await newUser();
  await search(user, { title: NOT_THERE, region: "Atlantis", remoteOnly: false });
  const stub = env.JOB_SOURCES.getByName("v1");
  const stored = await runInDurableObject(stub, async (_instance, state) => {
    const kv = [...state.storage.kv.list()].map(([k, v]) => `${k}=${JSON.stringify(v)}`).join("|");
    const tables = [...state.storage.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '_cf_%'")].map((r) => r.name);
    return { kv, tables, alarm: await state.storage.getAlarm() };
  });
  expect(stored.kv).toBe("");
  expect(stored.tables).toEqual([]);
  expect(stored.alarm).toBeNull();
});

// ---------- Truy vấn không vào log, không vào lỗi ----------

const LOGS = ["log", "info", "warn", "error", "debug"] as const;
const spyLogs = () => LOGS.map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
const logged = (spies: ReturnType<typeof spyLogs>) => spies.flatMap((s) => s.mock.calls.map((call) => call.map(String).join(" "))).join("\n");

const LEAKY = { title: "Geheim-Titel-77", region: "Geheim-Ort-77", remoteOnly: false };
const failures: Array<[string, (url: string) => Promise<Response> | Response]> = [
  ["thành công", () => page()],
  ["nguồn 500", () => new Response("lỗi Geheim-Titel-77", { status: 500 })],
  ["JSON hỏng", () => new Response("{Geheim-Titel-77", { status: 200, headers: JSON_TYPE })],
  ["trang chặn bot", () => new Response("<html>Geheim-Ort-77</html>", { status: 200, headers: { "Content-Type": "text/html" } })],
  ["hết giờ", () => { throw Object.assign(new Error("Geheim-Titel-77"), { name: "TimeoutError" }); }],
  ["send ném lỗi chứa truy vấn", () => { throw new Error("không nối được Geheim-Titel-77 Geheim-Ort-77"); }],
];

test.each(failures)("không log, không lộ truy vấn khi %s", async (_name, impl) => {
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(impl);
  const spies = spyLogs();
  const user = await newUser();
  const res = await search(user, LEAKY);
  const body = await res.text();
  expect(logged(spies)).toBe("");
  for (const secret of ["Geheim-Titel-77", "Geheim-Ort-77"]) expect(body).not.toContain(secret);
  expect(await dump()).not.toContain("Geheim-");
});

// ---------- Một lần gọi nguồn cho nhiều người ----------

test("5 lượt tìm cùng lúc, đệm trống: mỗi trang đúng 1 lần gọi nguồn, ai cũng nhận tin", async () => {
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(async () => {
    await new Promise((r) => setTimeout(r, 50));
    return page();
  });
  const users = await Promise.all(Array.from({ length: 5 }, () => newUser()));
  const results = await Promise.all(users.map((u) => search(u)));
  onePerPage();
  for (const res of results) {
    expect(res.status).toBe(200);
    const body = (await res.json()) as SearchResult;
    expect(body.ads).toHaveLength(1);
    expect(body.sources[0]!.state).toBe("fresh");
  }
});

test("5 lượt tìm cùng lúc, đệm hết hạn: mỗi trang đúng 1 lần gọi nguồn", async () => {
  await writeCache(env.DB, "arbeitnow:p1", [], Date.now() - 2 * HOUR);
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(async () => {
    await new Promise((r) => setTimeout(r, 50));
    return page();
  });
  const users = await Promise.all(Array.from({ length: 5 }, () => newUser()));
  const results = await Promise.all(users.map((u) => search(u)));
  onePerPage();
  expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
});

test("5 lượt tìm cùng lúc, nguồn sập: vẫn 1 lần gọi mỗi trang, rồi 5 phút không dội lại", async () => {
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(async () => {
    await new Promise((r) => setTimeout(r, 30));
    return new Response("lỗi", { status: 503 });
  });
  const users = await Promise.all(Array.from({ length: 5 }, () => newUser()));
  const results = await Promise.all(users.map((u) => search(u)));
  expect(results.map((r) => r.status)).toEqual([502, 502, 502, 502, 502]);
  onePerPage();
  await search(users[0]);
  onePerPage();
});

// ---------- Giờ tìm của người này không được lộ cho người kia ----------

// Mối đe dọa: A xem `sources[].fetchedAt` hay hàng `job_cache`; nếu giờ chính xác tới mili giây thì đó là giờ B bấm tìm
// (lượt tìm của B kích hoạt tải lại). Giờ chỉ được là bội của 10 phút, làm tròn xuống.
const BUCKET = 600_000;
const bucketOf = (t: number) => Math.floor(t / BUCKET) * BUCKET;

test.each([
  ["lượt tải tốt", false],
  ["nguồn sập (dấu lỗi và tin cũ)", true],
])("hai người dùng, %s: giờ B kích hoạt tải lại không lộ cho A (phản hồi và hàng đệm)", async (_name, sourceDown) => {
  // Giờ B bấm: 3 phút 22,517 giây sau mốc 10 phút.
  const bTime = bucketOf(Date.now()) + 3 * 60_000 + 22_517;
  const a = await newUser(); // A chỉ đọc; B không cần tài khoản: lượt của B vào thẳng DO với giờ do test đặt
  const staleRaw = Date.now() - 2 * HOUR + 12_345; // giờ lẻ do ai đó ghi trực tiếp: phản hồi vẫn phải làm tròn
  if (sourceDown) {
    await env.DB.prepare("INSERT INTO job_cache VALUES (?,?,?,?)").bind("arbeitnow:p1", staleRaw, null, JSON.stringify([oldAd()])).run();
    fetchSpy.mockRestore();
    fetchSpy = spyFetch(() => new Response("boom", { status: 503 }));
  }
  const viaB = await env.JOB_SOURCES.getByName("v1").search(QUERY, bTime);
  expect(viaB.sources).toHaveLength(1);

  const resA = await search(a, QUERY);
  const textA = await resA.text();
  expect(resA.status).toBe(200);
  const { sources } = JSON.parse(textA) as SearchResult;
  for (const source of [...sources, ...viaB.sources]) {
    expect(source.fetchedAt! % BUCKET).toBe(0);
  }
  expect(sources[0]!.fetchedAt).toBe(sourceDown ? bucketOf(staleRaw) : bucketOf(bTime));
  expect(textA).not.toContain(String(bTime));

  const row = await env.DB.prepare("SELECT fetched_at, failed_at FROM job_cache").first<{ fetched_at: number; failed_at: number | null }>();
  if (sourceDown) {
    expect(row!.failed_at).toBe(bucketOf(bTime));
    expect(row!.fetched_at).toBe(staleRaw); // giờ lẻ do test ghi trực tiếp; markFailed không đụng tới cột này
  } else {
    expect(row!.fetched_at).toBe(bucketOf(bTime));
    expect(row!.failed_at).toBeNull();
  }
  expect(JSON.stringify(row)).not.toContain(String(bTime));
});

// ---------- D1 hỏng không được thành bão gọi nguồn ----------

// Mối đe dọa: kẻ (hay một sự cố) làm D1 từ chối ghi. Nếu mất dấu "vừa tải" / "vừa lỗi" thì mỗi lượt tìm lại gọi nguồn,
// và một tài khoản bấm liên tục biến thành bão vào Arbeitnow.
test("D1 từ chối ghi sau lần tải tốt: 5 lượt tìm liên tiếp chỉ 1 lần gọi mỗi trang, không lượt nào 500", async () => {
  const user = await newUser(); // newUser cũng ghi bằng batch: tạo trước khi D1 "hỏng"
  vi.spyOn(env.DB, "batch").mockRejectedValue(new Error("D1_ERROR: Geheim-Titel-77"));
  const spies = spyLogs();
  for (let i = 0; i < 5; i++) {
    const res = await search(user);
    expect(res.status).toBe(200);
    const body = (await res.json()) as SearchResult;
    expect(body.ads.map((a) => a.title)).toEqual([`${SENTINEL} (m/w/d)`]);
    expect(body.sources[0]!.state).toBe("fresh");
  }
  onePerPage();
  expect(logged(spies)).not.toContain("Geheim-Titel-77"); // chỉ được log err.name, không log thông báo lỗi
});

test("nguồn sập và D1 từ chối ghi dấu lỗi: 5 lượt tìm chỉ 1 lần gọi mỗi trang (backoff nằm trong bộ nhớ)", async () => {
  const user = await newUser();
  vi.spyOn(env.DB, "batch").mockRejectedValue(new Error("D1_ERROR"));
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(() => new Response("boom", { status: 503 }));
  const statuses: number[] = [];
  for (let i = 0; i < 5; i++) statuses.push((await search(user)).status);
  expect(statuses).toEqual([502, 502, 502, 502, 502]);
  onePerPage();
});

test("nguồn sập, D1 không ghi được dấu lỗi, có tin cũ: vẫn trả tin cũ (stale) và chỉ gọi mỗi trang 1 lần", async () => {
  const then = Date.now() - 2 * HOUR;
  await writeCache(env.DB, "arbeitnow:p1", [oldAd()], then);
  const user = await newUser();
  vi.spyOn(env.DB, "batch").mockRejectedValue(new Error("D1_ERROR"));
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(() => new Response("boom", { status: 500 }));
  for (let i = 0; i < 5; i++) {
    const res = await search(user);
    expect(res.status).toBe(200);
    const body = (await res.json()) as SearchResult;
    expect(body.ads.map((a) => a.id)).toEqual(["arbeitnow:cu-1"]);
    expect(body.sources[0]!.state).toBe("stale");
  }
  onePerPage();
});

test("đệm còn mới: nhiều lượt tìm không đọc lại và phân tích lại payload từ D1 (nhớ tin trong bộ nhớ)", async () => {
  const user = await newUser();
  await search(user); // gọi nguồn, ghi đệm
  const prepare = vi.spyOn(env.DB, "prepare");
  for (let i = 0; i < 3; i++) expect((await search(user)).status).toBe(200);
  const sqls = prepare.mock.calls.map(([sql]) => String(sql));
  expect(sqls.filter((sql) => sql.includes("payload") && sql.startsWith("SELECT"))).toEqual([]);
  onePerPage();
});

// ---------- Nguồn sập: giữ đệm cũ ----------

const oldAd = (): JobAd => ({
  id: "arbeitnow:cu-1", source: "arbeitnow", title: `${SENTINEL} cũ`, company: "Alt GmbH", location: "Berlin", remote: false,
  url: "https://www.arbeitnow.com/jobs/companies/alt/cu-1", posted: "2024-12-01", tags: [], text: "",
});

test("đệm 2 giờ tuổi, nguồn 500: 200 với tin cũ, state stale; lượt kế không gọi lại (backoff)", async () => {
  const then = Date.now() - 2 * HOUR;
  await writeCache(env.DB, "arbeitnow:p1", [oldAd()], then);
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(() => new Response("boom", { status: 500 }));
  const user = await newUser();
  const res = await search(user);
  expect(res.status).toBe(200);
  const body = (await res.json()) as SearchResult;
  expect(body.ads.map((a) => a.id)).toEqual(["arbeitnow:cu-1"]);
  expect(body.sources).toEqual([{ source: "arbeitnow", state: "stale", fetchedAt: bucketOf(then) }]);
  onePerPage();

  const again = await search(user);
  expect(again.status).toBe(200);
  expect(((await again.json()) as SearchResult).sources[0]!.state).toBe("stale");
  onePerPage(); // chưa tới 5 phút: không dội vào nguồn đang sập

  // Tin cũ vẫn nằm đó, không bị ghi đè bằng rỗng.
  const kept = await env.DB.prepare("SELECT fetched_at, failed_at, payload FROM job_cache").first<{ fetched_at: number; failed_at: number; payload: string }>();
  expect(kept!.fetched_at).toBe(bucketOf(then));
  expect(kept!.failed_at).toBeGreaterThan(bucketOf(then));
  expect(kept!.payload).toContain("arbeitnow:cu-1");
});

test("qua 15 phút (5 phút + 10 phút làm tròn) thì thử nguồn lại, và hồi phục thì fresh", async () => {
  const now = Date.now();
  await env.DB.prepare("INSERT INTO job_cache VALUES (?,?,?,?)").bind("arbeitnow:p1", now - 2 * HOUR, now - 16 * 60_000, JSON.stringify([oldAd()])).run();
  const user = await newUser();
  const res = await search(user);
  onePerPage();
  const body = (await res.json()) as SearchResult;
  expect(body.sources[0]!.state).toBe("fresh");
  expect(body.ads.map((a) => a.title)).toEqual([`${SENTINEL} (m/w/d)`]);
  expect((await env.DB.prepare("SELECT failed_at FROM job_cache").first<{ failed_at: number | null }>())!.failed_at).toBeNull();
});

test("đệm quá 14 ngày và nguồn sập: không trả tin quá cũ, 502", async () => {
  await env.DB.prepare("INSERT INTO job_cache VALUES (?,?,?,?)").bind("arbeitnow:p1", Date.now() - 15 * 24 * HOUR, null, JSON.stringify([oldAd()])).run();
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(() => new Response("boom", { status: 500 }));
  const res = await search(await newUser());
  expect(res.status).toBe(502);
});

test("không đệm, nguồn sập: 502 source_down", async () => {
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(() => new Response("boom", { status: 500 }));
  const res = await search(await newUser());
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ error: "source_down" });
});

test.each([
  ["trang HTML chặn bot", () => new Response("<html>Just a moment...</html>", { status: 200, headers: { "Content-Type": "text/html" } })],
  ["đổi khuôn: remote là chuỗi", () => page({ data: [rawAd(1, { remote: "true" })], links: {}, meta: {} })],
  ["data mất", () => page({ jobs: [] })],
  ["JSON hỏng", () => new Response("{", { status: 200, headers: JSON_TYPE })],
  ["chuyển hướng", () => new Response(null, { status: 302, headers: { Location: "https://169.254.169.254/" } })],
  ["thân khổng lồ", () => new Response("x".repeat(7 * 1024 * 1024), { status: 200, headers: JSON_TYPE })],
] as Array<[string, () => Response]>)("nguồn %s: như sập, đệm cũ vẫn được giữ", async (_name, impl) => {
  const then = Date.now() - 3 * HOUR;
  await writeCache(env.DB, "arbeitnow:p1", [oldAd()], then);
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(impl);
  const res = await search(await newUser());
  expect(res.status).toBe(200);
  const body = (await res.json()) as SearchResult;
  expect(body.sources[0]).toEqual({ source: "arbeitnow", state: "stale", fetchedAt: bucketOf(then) });
  expect(body.ads).toHaveLength(1);
  const kept = await env.DB.prepare("SELECT fetched_at, payload FROM job_cache").first<{ fetched_at: number; payload: string }>();
  expect(kept).toEqual({ fetched_at: bucketOf(then), payload: expect.stringContaining("arbeitnow:cu-1") });
});

test("một trang hỏng: tin của hai trang kia vẫn trả, state stale để người dùng biết là thiếu", async () => {
  fetchSpy.mockRestore();
  fetchSpy = spyFetch((url) => (url.endsWith("page=3") ? new Response("boom", { status: 500 }) : page({ data: [rawAd(Number(url.at(-1)))], links: {}, meta: {} })));
  const res = await search(await newUser(), { title: "Softwareentwickler", region: "Germany", remoteOnly: false });
  expect(res.status).toBe(200);
  const body = (await res.json()) as SearchResult;
  expect(body.ads.map((ad) => ad.id).sort()).toEqual(["arbeitnow:job-1", "arbeitnow:job-2"]);
  expect(body.sources[0]!.state).toBe("stale");
});

test("truy vấn không khớp tin nào: 200 với danh sách rỗng, state fresh (không phải lỗi)", async () => {
  const res = await search(await newUser(), { title: NOT_THERE, region: "", remoteOnly: false });
  expect(res.status).toBe(200);
  const body = (await res.json()) as SearchResult;
  expect(body.ads).toEqual([]);
  expect(body.sources[0]!.state).toBe("fresh");
});

test("cờ từ xa và nơi lọc đúng", async () => {
  const user = await newUser();
  const remote = (await (await search(user, { title: "Softwareentwickler", region: "", remoteOnly: true })).json()) as SearchResult;
  expect(remote.ads.map((a) => a.id)).toEqual(["arbeitnow:job-3"]);
  const munich = (await (await search(user, { title: "Softwareentwickler", region: "München", remoteOnly: false })).json()) as SearchResult;
  expect(munich.ads.map((a) => a.id)).toEqual(["arbeitnow:job-3"]); // tin từ xa không bị lọc theo nơi
});

test("trả lời chỉ gồm ads, sources và chữ đầy đủ của chính các tin đó, tối đa 30 tin, không dấu vết người dùng", async () => {
  fetchSpy.mockRestore();
  fetchSpy = spyFetch(() => page({ data: Array.from({ length: 100 }, (_, i) => rawAd(i + 1)), links: {}, meta: {} }));
  const user = await newUser();
  const res = await search(user, { title: "Softwareentwickler", region: "", remoteOnly: false });
  const body = (await res.json()) as SearchResult;
  expect(Object.keys(body).sort()).toEqual(["ads", "full", "sources"]);
  const ids = new Set(body.ads.map((ad) => ad.id));
  for (const id of Object.keys(body.full!)) expect(ids.has(id)).toBe(true);
  expect(body.ads).toHaveLength(30);
  expect(JSON.stringify(body)).not.toContain(user.id);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
});

// ---------- Cấu hình nguồn ----------

test('JOBS_SOURCES = "none": 503 no_source, không gọi nguồn', async () => {
  const res = await search(await newUser(), QUERY, { env: { JOBS_SOURCES: "none" } });
  expect(res.status).toBe(503);
  expect(await res.json()).toEqual({ error: "no_source" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

// ---------- Durable Object, dùng trực tiếp (PR 4 dùng lại) ----------

test("adsFor với maxAgeMs 20 giờ dùng đệm 19 giờ tuổi mà không gọi nguồn", async () => {
  const then = Date.now() - 19 * HOUR;
  await writeCache(env.DB, "arbeitnow:p1", [oldAd()], then);
  const stub = env.JOB_SOURCES.getByName(crypto.randomUUID());
  const got = await stub.adsFor("arbeitnow", "arbeitnow:p1", 20 * HOUR, Date.now());
  expect(got).toEqual({ ads: [oldAd()], status: { source: "arbeitnow", state: "fresh", fetchedAt: bucketOf(then) } });
  expect(fetchSpy).not.toHaveBeenCalled();
  // Cũng đệm đó, với 1 giờ thì phải tải lại.
  const again = await stub.adsFor("arbeitnow", "arbeitnow:p1", HOUR, Date.now());
  expect(again.status.state).toBe("fresh");
  expect(fetchSpy).toHaveBeenCalledTimes(1);
});

test("adsFor với khóa lạ hay nguồn không bật: down, không gọi nguồn, không ghi đệm", async () => {
  const stub = env.JOB_SOURCES.getByName(crypto.randomUUID());
  for (const key of ["arbeitnow:p9", "arbeitnow:p1/../x", "../etc", ""]) {
    const got = await stub.adsFor("arbeitnow", key, HOUR, Date.now());
    expect(got.status.state).toBe("down");
    expect(got.ads).toEqual([]);
  }
  const adzuna = await stub.adsFor("adzuna", "adzuna:x", HOUR, Date.now());
  expect(adzuna.status.state).toBe("down");
  expect(fetchSpy).not.toHaveBeenCalled();
});
