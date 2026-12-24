// Server gửi mô tả đầy đủ kèm kết quả, để không cần API "xin tin X" (server sẽ biết người dùng chọn tin nào).
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SearchResult } from "../../src/jobs/search";
import { newUser, request, resetJobCache } from "./helpers";

const rawAd = (n: number, title: string, description: string) => ({
  slug: `job-${n}`, company_name: "Haus GmbH", title, description, remote: false,
  url: `https://www.arbeitnow.com/jobs/companies/haus/job-${n}`, tags: [], job_types: [], location: "Berlin", created_at: 1_735_689_600 + n,
});
const serve = (ads: unknown[]) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ data: ads }), { headers: { "Content-Type": "application/json" } }));
const search = async () => (await request("POST", "/api/jobs/search", { user: await newUser(), body: { title: "Entwickler", region: "", remoteOnly: false } })).json<SearchResult>();
const rows = async () => (await env.DB.prepare("SELECT DISTINCT ad_id FROM job_text ORDER BY ad_id").all<{ ad_id: string }>()).results.map((r) => r.ad_id);

beforeEach(resetJobCache);
afterEach(() => vi.restoreAllMocks());

test("kết quả kèm mô tả đầy đủ, đã làm sạch, CHỈ cho tin khớp", async () => {
  const long = `<p>Aufgaben</p>${"<p>Sehr viel Text.</p>".repeat(150)}<p>Profil am Ende</p><script>x()</script>`;
  serve([rawAd(1, "Entwickler", long), rawAd(2, "Koch", "<p>Küche</p>")]);
  const result = await search();
  expect(Object.keys(result.full ?? {})).toEqual(["arbeitnow:job-1"]);
  expect(result.full!["arbeitnow:job-1"]).toContain("Profil am Ende");
  expect(result.full!["arbeitnow:job-1"]).not.toMatch(/<|x\(\)/);
  expect(result.ads[0]!.text.length).toBeLessThanOrEqual(1000);
});

test("tin biến mất khỏi nguồn thì mô tả của nó cũng bị dọn; đệm hết thì bảng không phình", async () => {
  serve([rawAd(1, "Entwickler", "a"), rawAd(2, "Entwickler", "b")]);
  await search();
  expect(await rows()).toEqual(["arbeitnow:job-1", "arbeitnow:job-2"]);
  vi.restoreAllMocks();
  await resetJobCache();
  serve([rawAd(3, "Entwickler", "c")]);
  await search();
  expect(await rows()).toEqual(["arbeitnow:job-3"]);
});

test("bảng mô tả bị sửa thành rác thì tin đó không có mô tả, không lỗi", async () => {
  serve([rawAd(1, "Entwickler", "a")]);
  await search();
  await env.DB.prepare("UPDATE job_text SET text = ?").bind("x\u202Ey").run();
  expect((await search()).full ?? {}).toEqual({});
});
