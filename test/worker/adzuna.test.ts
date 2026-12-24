import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SearchResult } from "../../src/jobs/search";
import { adzuna } from "../../src/worker/sources/adzuna";
import { isAllowedSourceUrl } from "../../src/worker/sources/fetch";
import { enabledSources } from "../../src/worker/sources/index";
import type { Bindings } from "../../src/worker/types";
import { newUser, request, resetJobCache } from "./helpers";

// Mối đe dọa:
//  - Key của chủ dự án (Adzuna đặt key trong URL) lọt vào kết quả, thân trả lời của route, log hay D1 qua một thông báo lỗi.
//  - Truy vấn của người dùng chèn tham số (`&app_key=steal`, `#`, `/../`) để đổi URL ta gọi.
//  - Khóa đệm (nằm trong D1) để lộ chữ của truy vấn: ai tìm gì.
//  - Tin độc: `redirect_url` sang host lạ, mô tả có HTML.
//  - Bật nhầm Adzuna khi thiếu key hay khi `JOBS_SOURCES` không ghi.

const APP_ID = "adz-id-987";
const APP_KEY = "adz-secret-123";
const SENTINEL = "Zauberkoch-Q7x";
const Q = (title: string, region = "", remoteOnly = false) => ({ title, region, remoteOnly });
const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8" };
const json = (body: unknown, init: ResponseInit = { status: 200, headers: JSON_TYPE }) => new Response(JSON.stringify(body), init);

const rawAd = (over: Record<string, unknown> = {}) => ({
  id: "4812345678",
  title: `Koch <strong>${SENTINEL}</strong> (m/w/d)`,
  company: { display_name: "Haus GmbH" },
  location: { display_name: "Berlin", area: ["Deutschland", "Berlin"] },
  description: "<p>Wir suchen</p><script>alert(1)</script> Verstärkung &amp; Hilfe",
  redirect_url: "https://www.adzuna.de/land/ad/4812345678?se=abc",
  created: "2025-01-02T10:00:00Z",
  ...over,
});
const reply = (...ads: unknown[]) => ({ count: ads.length, results: ads });

type Send = (url: string) => Promise<Response> | Response;
const sender = (impl: Send) => vi.fn(async (input: unknown) => impl(String(input))) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const calls = (send: unknown) => (send as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));

const source = () => adzuna(APP_ID, APP_KEY);
async function loadAds(query = Q(SENTINEL), send: Send = () => json(reply(rawAd()))) {
  const src = source();
  const [key] = await src.keys(query);
  const fetcher = sender(send);
  return { key: key!, fetcher, result: await src.load(key!, query, fetcher) };
}

afterEach(() => vi.restoreAllMocks());

// ---------- Khóa đệm ----------

test("khóa đệm: adzuna: + 32 hex, không chứa chữ nào của truy vấn, hoa thường và dấu không đổi khóa, remoteOnly không đổi khóa", async () => {
  const src = source();
  const [key] = await src.keys(Q("Köln Straße Koch", "München"));
  expect(key).toMatch(/^adzuna:[0-9a-f]{32}$/);
  for (const word of ["koln", "köln", "strasse", "straße", "koch", "munchen", "münchen"]) expect(key!.toLowerCase()).not.toContain(word);
  expect(await src.keys(Q("KOELN straße KOCH", "Muenchen", true))).toEqual([key]);
  expect(await src.keys(Q("Köln Straße Koch", "München", true))).toEqual([key]);
  expect(await src.keys(Q("Köln Straße Koch", "Hamburg"))).not.toEqual([key]);
  expect(await src.keys(Q("Bäcker", "München"))).not.toEqual([key]);
  // "a|b" + "" và "a" + "|b" không được cùng khóa: có ký tự phân cách.
  expect(await src.keys(Q("ab", "cd"))).not.toEqual(await src.keys(Q("abc", "d")));
});

test("khóa đệm không bao giờ chứa key hay app_id", async () => {
  const [key] = await source().keys(Q(SENTINEL));
  expect(key).not.toContain(APP_KEY);
  expect(key).not.toContain(APP_ID);
});

// ---------- URL gọi đi ----------

test("URL: đúng tham số, qua isAllowedSourceUrl, truy vấn chèn tham số bị mã hóa", async () => {
  const evil = "x&app_key=steal#/../";
  const { fetcher } = await loadAds(Q(evil, "y&app_id=evil&where=z"));
  const [url] = calls(fetcher);
  expect(isAllowedSourceUrl(url!)).toBe(true);
  const parsed = new URL(url!);
  expect(parsed.origin).toBe("https://api.adzuna.com");
  expect(parsed.pathname).toBe("/v1/api/jobs/de/search/1");
  expect(parsed.searchParams.getAll("app_key")).toEqual([APP_KEY]);
  expect(parsed.searchParams.getAll("app_id")).toEqual([APP_ID]);
  expect(parsed.searchParams.get("what")).toBe(evil);
  expect(parsed.searchParams.get("where")).toBe("y&app_id=evil&where=z");
  expect(parsed.searchParams.get("results_per_page")).toBe("50");
  expect(parsed.searchParams.get("max_days_old")).toBe("30");
  expect([...parsed.searchParams.keys()].sort()).toEqual(["app_id", "app_key", "max_days_old", "results_per_page", "what", "where"]);
});

test("không có nơi thì không gửi where; không gọi lại URL nào trong trả lời; không theo chuyển hướng", async () => {
  const { fetcher } = await loadAds(Q(SENTINEL, ""), () => json({ ...reply(rawAd()), next: "https://evil.test/", __next: "https://169.254.169.254/" }));
  expect(calls(fetcher)).toHaveLength(1);
  expect(new URL(calls(fetcher)[0]!).searchParams.has("where")).toBe(false);
  const redirect = await loadAds(Q(SENTINEL), () => new Response(null, { status: 302, headers: { Location: "https://evil.test/" } }));
  expect(redirect.result).toEqual({ error: "source_down" });
});

test("nơi là cả nước Đức: không gửi where và dùng chung khóa với nơi rỗng", async () => {
  expect(await source().keys(Q("Koch", "Germany"))).toEqual(await source().keys(Q("Koch", "")));
  const { fetcher } = await loadAds(Q(SENTINEL, "German"), () => json(reply(rawAd())));
  expect(new URL(calls(fetcher)[0]!).searchParams.has("where")).toBe(false);
});

test("load: khóa không khớp truy vấn, khóa lạ, hay khóa nguồn khác thì source_bad, không gọi mạng", async () => {
  const fetcher = sender(() => json(reply(rawAd())));
  const [key] = await source().keys(Q("Koch", "Berlin"));
  expect(await source().load(key!, Q("Bäcker", "Berlin"), fetcher)).toEqual({ error: "source_bad" }); // truy vấn B, khóa của A
  expect(await source().load(key!, Q("Koch", "Hamburg"), fetcher)).toEqual({ error: "source_bad" });
  expect(await source().load("adzuna:" + "0".repeat(32), Q("Koch", "Berlin"), fetcher)).toEqual({ error: "source_bad" });
  expect(await source().load("arbeitnow:p1", Q("Koch", "Berlin"), fetcher)).toEqual({ error: "source_bad" });
  expect(await adzuna(APP_ID, "khac-key").load(key!, Q("Koch", "Berlin"), fetcher)).toEqual({ error: "source_bad" }); // HMAC theo app_key
  expect(fetcher).not.toHaveBeenCalled();
});

test("load với truy vấn null: skipped needs_query, không gọi mạng (khóa hợp lệ hay không)", async () => {
  const fetcher = sender(() => json(reply(rawAd())));
  const [key] = await source().keys(Q("Koch", "Berlin"));
  expect(await source().load(key!, null, fetcher)).toEqual({ skipped: "needs_query" });
  expect(fetcher).not.toHaveBeenCalled();
});

test("truy vấn chuẩn hóa ra rỗng hay URL quá dài: skipped unusable_query, không gọi mạng", async () => {
  const fetcher = sender(() => json(reply(rawAd())));
  for (const query of [Q("(m/w/d)", ""), Q("😀".repeat(60), "😀".repeat(60))]) {
    const [key] = await source().keys(query);
    expect(await source().load(key!, query, fetcher)).toEqual({ skipped: "unusable_query" });
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test("gửi đi đúng chuỗi đã chuẩn hóa (cũng là chuỗi đã băm)", async () => {
  const { fetcher } = await loadAds(Q("Ｅｎｔｗｉｃｋｌｅｒ (m/w/d)", "  MÜNCHEN "));
  const url = new URL(calls(fetcher)[0]!);
  expect(url.searchParams.get("what")).toBe("entwickler");
  expect(url.searchParams.get("where")).toBe("munchen");
});

// ---------- Key không lộ ----------

const FAILURES: [string, Send][] = [
  ["401 thân chứa key", () => new Response(`{"error":"bad app_key=${APP_KEY}"}`, { status: 401, headers: JSON_TYPE })],
  ["500 thân chứa key", () => new Response(`oops ${APP_KEY}`, { status: 500 })],
  ["JSON hỏng chứa key", () => new Response(`{"results": [ ${APP_KEY}`, { status: 200, headers: JSON_TYPE })],
  ["HTML chặn bot chứa key", () => new Response(`<html>${APP_KEY}</html>`, { status: 200, headers: { "Content-Type": "text/html" } })],
  ["send ném lỗi có URL đầy đủ", (url) => { throw new Error(`fetch failed: ${url}`); }],
  ["send ném TypeError có key", () => { throw new TypeError(`bad ${APP_KEY}`); }],
];

test.each(FAILURES)("lỗi nguồn (%s): kết quả chỉ là phân loại, không chứa key", async (_name, impl) => {
  const { result } = await loadAds(Q(SENTINEL), impl);
  expect(Object.keys(result)).toEqual(["error"]);
  expect(JSON.stringify(result)).not.toContain(APP_KEY);
  expect(JSON.stringify(result)).not.toContain(APP_ID);
});

test("thân trả lời quá 512 KB: source_too_big", async () => {
  const big = new Response("x".repeat(512 * 1024 + 1), { status: 200, headers: JSON_TYPE });
  expect((await loadAds(Q(SENTINEL), () => big)).result).toEqual({ error: "source_too_big" });
});

// ---------- Tin ----------

test("tin hợp lệ: sạch HTML, đúng khuôn, link về adzuna.de, remote không biết", async () => {
  const { result } = await loadAds();
  expect(result).toEqual([
    {
      id: "adzuna:4812345678",
      source: "adzuna",
      title: `Koch ${SENTINEL} (m/w/d)`,
      company: "Haus GmbH",
      location: "Berlin",
      remote: null,
      url: "https://www.adzuna.de/land/ad/4812345678?se=abc",
      posted: "2025-01-02",
      tags: [],
      text: expect.stringContaining("Wir suchen"),
    },
  ]);
  const text = (result as { text: string }[])[0]!.text;
  expect(text).not.toContain("<");
  expect(text).not.toContain("alert");
  expect(text).toContain("Verstärkung & Hilfe");
});

test.each([
  ["redirect_url host lạ", { redirect_url: "https://evil.test/land/ad/1" }],
  ["redirect_url giống host", { redirect_url: "https://www.adzuna.de.evil.test/x" }],
  ["redirect_url http", { redirect_url: "http://www.adzuna.de/x" }],
  ["redirect_url javascript", { redirect_url: "javascript:alert(1)" }],
  ["redirect_url thiếu", { redirect_url: undefined }],
  ["id có ký tự lạ", { id: "../x" }],
  ["id là đối tượng", { id: { a: 1 } }],
  ["title không phải chuỗi", { title: 5 }],
  ["company không có display_name", { company: {} }],
  ["tiêu đề toàn khoảng trắng", { title: " ​ " }],
])("tin sai (%s): bị bỏ, tin tốt còn lại", async (_name, over) => {
  const { result } = await loadAds(Q(SENTINEL), () => json(reply(rawAd(over), rawAd({ id: "9" }))));
  expect((result as { id: string }[]).map((ad) => ad.id)).toEqual(["adzuna:9"]);
});

test("id là số được chấp nhận; trùng id chỉ giữ một; ngày xấu để trống", async () => {
  const { result } = await loadAds(Q(SENTINEL), () => json(reply(rawAd({ id: 77 }), rawAd({ id: "77" }), rawAd({ id: 78, created: "hôm qua" }))));
  const ads = result as { id: string; posted: string }[];
  expect(ads.map((ad) => ad.id)).toEqual(["adzuna:77", "adzuna:78"]);
  expect(ads[1]!.posted).toBe("");
});

test("khuôn đổi: results không phải mảng hay toàn tin hỏng thì source_bad (giữ đệm cũ)", async () => {
  expect((await loadAds(Q(SENTINEL), () => json({ results: "x" }))).result).toEqual({ error: "source_bad" });
  expect((await loadAds(Q(SENTINEL), () => json([]))).result).toEqual({ error: "source_bad" });
  expect((await loadAds(Q(SENTINEL), () => json(reply(rawAd({ redirect_url: "https://evil.test/" }))))).result).toEqual({ error: "source_bad" });
  expect((await loadAds(Q(SENTINEL), () => json(reply()))).result).toEqual([]); // không có tin là hợp lệ
});

// ---------- Bật / tắt ----------

const withEnv = (over: Record<string, unknown>) => ({ ...over }) as unknown as Bindings;

test.each([
  [{ JOBS_SOURCES: "arbeitnow,adzuna" }, ["arbeitnow"]],
  [{ JOBS_SOURCES: "arbeitnow,adzuna", ADZUNA_APP_ID: APP_ID }, ["arbeitnow"]],
  [{ JOBS_SOURCES: "arbeitnow,adzuna", ADZUNA_APP_KEY: APP_KEY }, ["arbeitnow"]],
  [{ JOBS_SOURCES: "arbeitnow,adzuna", ADZUNA_APP_ID: "", ADZUNA_APP_KEY: APP_KEY }, ["arbeitnow"]],
  [{ JOBS_SOURCES: "arbeitnow,adzuna", ADZUNA_APP_ID: APP_ID, ADZUNA_APP_KEY: "  " }, ["arbeitnow"]],
  [{ JOBS_SOURCES: "arbeitnow", ADZUNA_APP_ID: APP_ID, ADZUNA_APP_KEY: APP_KEY }, ["arbeitnow"]], // có key nhưng không ghi trong JOBS_SOURCES
  [{ ADZUNA_APP_ID: APP_ID, ADZUNA_APP_KEY: APP_KEY }, []],
  [{ JOBS_SOURCES: "arbeitnow,adzuna", ADZUNA_APP_ID: APP_ID, ADZUNA_APP_KEY: APP_KEY }, ["arbeitnow", "adzuna"]],
  [{ JOBS_SOURCES: "adzuna", ADZUNA_APP_ID: APP_ID, ADZUNA_APP_KEY: APP_KEY }, ["adzuna"]],
])("enabledSources(%j)", (over, names) => {
  expect(enabledSources(withEnv(over)).map((s) => s.name)).toEqual(names);
});

// ---------- Qua route và Durable Object: không rò vào thân trả lời, log, D1 ----------

const ORIGINAL = { JOBS_SOURCES: env.JOBS_SOURCES };
beforeEach(async () => {
  await resetJobCache();
  Object.assign(env, { JOBS_SOURCES: "adzuna", ADZUNA_APP_ID: APP_ID, ADZUNA_APP_KEY: APP_KEY });
});
afterEach(() => {
  Object.assign(env, ORIGINAL);
  delete (env as unknown as Record<string, unknown>).ADZUNA_APP_ID;
  delete (env as unknown as Record<string, unknown>).ADZUNA_APP_KEY;
});

const spies = () => (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
const logged = (all: ReturnType<typeof spies>) => JSON.stringify(all.map((s) => s.mock.calls));

async function dump(): Promise<string> {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>();
  let out = "";
  for (const { name } of results) out += JSON.stringify((await env.DB.prepare(`SELECT * FROM ${name}`).all()).results);
  return out;
}

test.each(FAILURES)("route, nguồn lỗi (%s): thân trả lời, log không chứa key", async (_name, impl) => {
  const all = spies();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => impl(typeof input === "string" ? input : (input as Request).url));
  const res = await request("POST", "/api/jobs/search", { user: await newUser(), body: Q(SENTINEL) });
  expect(res.status).toBe(502);
  const body = await res.text();
  expect(body).not.toContain(APP_KEY);
  expect(body).not.toContain(APP_ID);
  expect(logged(all)).not.toContain(APP_KEY);
  expect(await dump()).not.toContain(APP_KEY);
});

test("route, nguồn tốt: trả tin Adzuna; D1 chỉ có khóa băm, không có truy vấn hay key", async () => {
  const all = spies();
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(reply(rawAd())));
  const user = await newUser();
  const res = await request("POST", "/api/jobs/search", { user, body: Q(SENTINEL, "Berlin") });
  expect(res.status).toBe(200);
  const body = (await res.json()) as SearchResult;
  expect(body.ads.map((ad) => ad.id)).toEqual(["adzuna:4812345678"]);
  expect(body.sources).toEqual([{ source: "adzuna", state: "fresh", fetchedAt: expect.any(Number) }]);
  expect(JSON.stringify(body)).not.toContain(APP_KEY);
  // Lượt thứ hai cùng truy vấn (kể cả viết khác) dùng đệm, không gọi nguồn lần nữa.
  const again = await request("POST", "/api/jobs/search", { user, body: Q(SENTINEL.toUpperCase(), "BERLIN", false) });
  expect(again.status).toBe(200);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  const rows = await env.DB.prepare("SELECT cache_key FROM job_cache").all<{ cache_key: string }>();
  expect(rows.results.map((r) => r.cache_key)).toEqual([expect.stringMatching(/^adzuna:[0-9a-f]{32}$/)]);
  // Bảng đệm: chỉ có khóa băm và tin công khai; không user, không key, không truy vấn trong khóa.
  const stored = JSON.stringify((await env.DB.prepare("SELECT * FROM job_cache").all()).results);
  expect(stored).not.toContain(APP_KEY);
  expect(stored).not.toContain(APP_ID);
  expect(stored).not.toContain(user.id);
  expect(rows.results[0]!.cache_key.toLowerCase()).not.toMatch(/zauber|berlin/);
  expect(await dump()).not.toContain(APP_KEY);
  expect(logged(all)).not.toContain(APP_KEY);
  expect(logged(all)).not.toContain(SENTINEL);
});

// ---------- Sửa D: nội dung đệm là hàm thuần của khóa; ngân sách; truy vấn null ----------
//
// Mối đe dọa 1 (đầu độc đệm chung): kẻ tìm "E̷n̷t̷w̷i̷c̷k̷l̷e̷r̷" (gạch ngang ghép) hay "Ｅｎｔｗｉｃｋｌｅｒ" (toàn chiều rộng). Khóa
//   đệm băm chuỗi ĐÃ CHUẨN HÓA ("entwickler"), nhưng nếu gửi đi chuỗi THÔ thì Adzuna trả 0 tin và khóa đó (dùng chung với
//   người tìm "Entwickler" thật) bị ghi rỗng cho mọi người. Gửi đi đúng chuỗi đã băm thì đệm không còn bị đầu độc.
// Mối đe dọa 2 (đốt hạn mức): một người tìm liên tục các chuỗi khác nhau để cạn key Adzuna của chủ dự án.
// Mối đe dọa 3 (bão lùi): truy vấn quá dài (emoji) làm URL quá 1000 ký tự thì không gọi được; không được markFailed
//   (backoff 5 phút cho CẢ nguồn là vô lý vì một truy vấn xấu).

const ARBEIT_URL = /^https:\/\/www\.arbeitnow\.com\//;
const arbeitPage = {
  data: [{ slug: "dev-1", company_name: "Haus GmbH", title: "Entwickler", description: "x", remote: false, url: "https://www.arbeitnow.com/jobs/companies/haus/dev-1", tags: [], job_types: [], location: "Berlin", created_at: 1_735_689_600 }],
};
/** Adzuna (không phân biệt hoa thường, như thật) chỉ có tin khi `what` đúng là "entwickler"; Arbeitnow luôn có một tin. */
function upstream() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    if (ARBEIT_URL.test(url)) return json(arbeitPage);
    return json(new URL(url).searchParams.get("what")?.toLowerCase() === "entwickler" ? reply(rawAd({ title: "Entwickler", location: { display_name: "München" } })) : reply());
  });
}
const adzunaUrls = (spy: ReturnType<typeof upstream>) => spy.mock.calls.map((c) => String(c[0])).filter((u) => u.startsWith("https://api.adzuna.com/"));
const cacheRows = async () => (await env.DB.prepare("SELECT * FROM job_cache ORDER BY cache_key").all()).results;
const freshStub = () => env.JOB_SOURCES.getByName(crypto.randomUUID());

test.each([
  ["gạch ngang ghép", "E̷n̷t̷w̷i̷c̷k̷l̷e̷r̷"],
  ["toàn chiều rộng", "Ｅｎｔｗｉｃｋｌｅｒ"],
])("đệm không bị đầu độc: tìm kiểu %s gửi đi đúng chuỗi như tìm thường, đệm giống hệt", async (_name, weird) => {
  const spy = upstream();
  const plain = await freshStub().search(Q("Entwickler", "München"));
  expect(plain.ads.map((a) => a.id)).toEqual(["adzuna:4812345678"]);
  const plainUrl = adzunaUrls(spy);
  const plainRows = await cacheRows();
  expect(plainRows).toHaveLength(1);

  await resetJobCache();
  spy.mockClear();
  const tricky = await freshStub().search(Q(weird, "München"));
  expect(adzunaUrls(spy)).toEqual(plainUrl); // cùng URL: cùng what, cùng where
  expect(await cacheRows()).toEqual(plainRows); // cùng khóa, cùng payload (kể cả fetched_at, đã làm tròn)
  expect(tricky.ads.map((a) => a.id)).toEqual(["adzuna:4812345678"]);
});

test("adsFor không có truy vấn (cron PR 4): bỏ Adzuna, không gọi nguồn, không markFailed, không ghi đệm", async () => {
  const spy = upstream();
  const [key] = await source().keys(Q("Entwickler", "Berlin"));
  const got = await freshStub().adsFor("adzuna", key!, 3_600_000, Date.now());
  expect(got).toEqual({ ads: [], status: { source: "adzuna", state: "down", fetchedAt: null } });
  expect(adzunaUrls(spy)).toEqual([]);
  expect(await cacheRows()).toEqual([]); // không có cả hàng failed_at
});

test("truy vấn dài quá (URL mã hóa vượt 1000 ký tự): bỏ Adzuna, không gọi, không markFailed, không ghi đệm", async () => {
  const spy = upstream();
  Object.assign(env, { JOBS_SOURCES: "arbeitnow,adzuna" });
  const long = "😀".repeat(60);
  const res = await freshStub().search(Q(long, long));
  expect(adzunaUrls(spy)).toEqual([]);
  expect(res.sources.find((s) => s.source === "adzuna")).toEqual({ source: "adzuna", state: "down", fetchedAt: null });
  expect((await cacheRows()).filter((r) => String(r.cache_key).startsWith("adzuna:"))).toEqual([]);
  // Lần sau một truy vấn bình thường vẫn gọi được ngay (không có backoff).
  await freshStub().search(Q("Entwickler", ""));
  expect(adzunaUrls(spy)).toHaveLength(1);
});

test("ngân sách: tối đa 20 lần gọi Adzuna mỗi phút; hết thì bỏ Adzuna (down, không markFailed), Arbeitnow vẫn trả tin", async () => {
  const spy = upstream();
  Object.assign(env, { JOBS_SOURCES: "arbeitnow,adzuna" });
  const stub = freshStub();
  const NOW = 1_800_000_000_000;
  for (let i = 0; i < 20; i++) await stub.search(Q(`beruf${i}`, ""), NOW + i * 1000);
  expect(adzunaUrls(spy)).toHaveLength(20);
  const res = await stub.search(Q("beruf-moi", ""), NOW + 21_000);
  expect(adzunaUrls(spy)).toHaveLength(20); // lần thứ 21 không gọi
  expect(res.sources.find((s) => s.source === "adzuna")).toEqual({ source: "adzuna", state: "down", fetchedAt: null });
  expect(res.sources.find((s) => s.source === "arbeitnow")!.state).toBe("fresh");
  const keys = (await cacheRows()).filter((r) => String(r.cache_key).startsWith("adzuna:"));
  expect(keys).toHaveLength(20); // khóa của lần bị chặn không có hàng nào, kể cả failed_at
  expect(keys.every((r) => r.failed_at === null)).toBe(true);
  // Sang phút sau thì có ngân sách lại.
  await stub.search(Q("beruf-moi", ""), NOW + 80_000);
  expect(adzunaUrls(spy)).toHaveLength(21);
});

test("ngân sách: tối đa 500 lần gọi Adzuna mỗi ngày dù trải đều từng phút", async () => {
  const spy = upstream();
  const stub = freshStub();
  const NOW = 1_800_000_000_000;
  let last = NOW;
  for (let i = 0; i < 505; i++) {
    last = NOW + i * 61_000; // mỗi 61 giây một lượt: không bao giờ chạm trần theo phút, 505 lượt = 8,6 giờ
    await stub.search(Q(`beruf${i}`, ""), last);
  }
  expect(adzunaUrls(spy)).toHaveLength(500);
  await stub.search(Q("beruf-moi", ""), last + 61_000);
  expect(adzunaUrls(spy)).toHaveLength(500);
  await stub.search(Q("beruf-moi", ""), NOW + 25 * 3_600_000); // hơn một ngày sau thì có lại
  expect(adzunaUrls(spy)).toHaveLength(501);
}, 60_000);
