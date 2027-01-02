import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import wrangler from "../../wrangler.jsonc?raw";
import type { SearchResult } from "../../src/jobs/search";
import { isSafeAdUrl, parseJobAd } from "../../src/jobs/ads";
import worker from "../../src/worker/index";
import { SOURCES_CRON } from "../../src/worker/scheduled";
import { COMPANIES, COMPANY_FEEDS, COMPANY_GROUPS, companiesOf, feedUrl, feedUrls, jobUrl, type Ats, type Company } from "../../src/worker/sources/companies";
import { company as source, COMPANY_KEYS, loadCompany } from "../../src/worker/sources/company";
import { isAllowedSourceUrl } from "../../src/worker/sources/fetch";
import { germanPlaces } from "../../src/worker/sources/germany";
import { newUser, request, resetJobCache } from "./helpers";

// Mối đe dọa:
//  - Thêm hơn 200 địa chỉ làm rộng danh sách được phép thành "host này là được": một bảng tin lạ hay địa chỉ nội bộ lọt qua.
//  - Một công ty (hay hệ thống tuyển dụng của họ bị chiếm) trả tin có link độc, mã tin lách đường dẫn, XML để làm nổ hay treo bộ đọc.
//  - Người dùng bấm tìm liên tục thành bão gọi tới 200 công ty.
//  - Một công ty hỏng làm mất tin của công ty khác, hay cả nhóm hỏng xóa mất đệm còn dùng được.
//  - Vượt 50 lệnh gọi ra ngoài mỗi lượt của gói miễn phí: cả nhóm hỏng âm thầm.

const pick = (ats: Ats, region?: string): Company => COMPANIES.find((c) => c.ats === ats && c.region === region)!;
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json; charset=utf-8" } });
const xml = (body: string) => new Response(body, { headers: { "Content-Type": "text/xml; charset=UTF-8" } });
const from = (res: () => Response) => (async () => res()) as unknown as typeof fetch;
const UUID = "0b1f6f0e-1111-4222-8333-444455556666";
const DAY = "2026-12-01T10:00:00+00:00";

const gh = (over: object = {}) => ({ id: 123, title: "Data Engineer (m/f/d)", location: { name: "Munich, Germany" }, first_published: DAY, content: "&lt;p&gt;Wir &amp;amp; ihr&lt;/p&gt;", absolute_url: "javascript:alert(1)", ...over });
const ash = (over: object = {}) => ({ id: UUID, title: "ML Engineer", location: "Berlin", address: { postalAddress: { addressCountry: "Germany" } }, isListed: true, isRemote: true, workplaceType: "Hybrid", publishedAt: DAY, employmentType: "FullTime", descriptionHtml: "<p>Hallo</p>", jobUrl: "https://evil.test", ...over });
const lev = (over: object = {}) => ({ id: UUID, text: "Backend Developer", country: "DE", categories: { location: "Hamburg", allLocations: ["Hamburg", "Paris"], commitment: "Full-time" }, workplaceType: "remote", createdAt: Date.parse(DAY), description: "<p>Erst</p>", lists: [{ text: "Aufgaben", content: "<li>Bauen</li>" }], additional: "<p>Ende</p>", hostedUrl: "https://evil.test", ...over });
const smart = (over: object = {}) => ({ id: "744000163658158", name: "Werkstudent KI (m/w/div.)", releasedDate: DAY, location: { city: "Renningen", country: "de", remote: false }, typeOfEmployment: { label: "Intern" }, department: { label: "Forschung" }, ref: "https://evil.test", ...over });
const position = (inner = "", office = "Karlsruhe") => `<position><id>77</id><office>${office}</office><department>IT</department><name>Werkstudent KI (m/w/d)</name><jobDescriptions><jobDescription><name><![CDATA[Aufgaben]]></name><value><![CDATA[<p>Modelle <b>bauen</b></p>]]></value></jobDescription></jobDescriptions><employmentType>working_student</employmentType><createdAt>${DAY}</createdAt>${inner}</position>`;
const feed = (...positions: string[]) => `<?xml version="1.0"?><workzag-jobs>${positions.join("")}</workzag-jobs>`;

// ---------- Danh sách ----------

describe("danh sách công ty", () => {
  test("không trùng, mã bảng tin chỉ có ký tự an toàn, mọi địa chỉ đều là https và được phép", () => {
    expect(new Set(COMPANIES.map((c) => feedUrl(c))).size).toBe(COMPANIES.length);
    expect(COMPANY_FEEDS.size).toBe(COMPANIES.flatMap(feedUrls).length);
    for (const c of COMPANIES) {
      expect(c.board).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
      expect(c.board).not.toContain("..");
      expect(new URL(feedUrl(c)).href).toBe(feedUrl(c)); // không có gì để trình phân tích phải sửa
      expect(isAllowedSourceUrl(feedUrl(c))).toBe(true);
      expect(isSafeAdUrl("company", jobUrl(c, "1"))).toBe(true);
    }
  });

  test("mỗi công ty ở đúng một nhóm, và một lượt tải không chạm trần 50 lệnh gọi của gói miễn phí", () => {
    const groups = Array.from({ length: COMPANY_GROUPS }, (_, i) => companiesOf(i));
    expect(groups.flat()).toHaveLength(COMPANIES.length);
    // Ngoài các công ty: tới COMPANY_GROUPS lần hỏi giờ đệm, một lần đọc và hai lô ghi D1.
    for (const group of groups) expect(group.flatMap(feedUrls).length + COMPANY_GROUPS + 3).toBeLessThanOrEqual(50);
  });

  test.each([
    "https://boards-api.greenhouse.io/v1/boards/evil/jobs?content=true",
    "https://boards-api.greenhouse.io/v1/boards/celonis/jobs",
    "https://boards-api.greenhouse.io/v1/boards/celonis/jobs?content=true&x=1",
    "https://boards-api.greenhouse.io/v1/boards/celonis/../evil/jobs?content=true",
    "https://api.ashbyhq.com/posting-api/job-board/evil",
    "https://api.smartrecruiters.com/v1/companies/BoschGroup/postings?country=de&limit=100&offset=1200",
    "https://api.smartrecruiters.com/v1/companies/evil/postings?country=de&limit=100&offset=0",
    "https://evil.jobs.personio.de/xml",
    "https://codecentric.jobs.personio.de/xml?x=http://169.254.169.254",
    "http://codecentric.jobs.personio.de/xml",
    "https://codecentric.jobs.personio.de.evil.test/xml",
  ])("chặn %s", (url) => expect(isAllowedSourceUrl(url)).toBe(false));
});

// ---------- Bốn khuôn ----------

describe("đọc tin", () => {
  test.each([
    ["Greenhouse", pick("greenhouse"), () => json({ jobs: [gh()] }), { title: "Data Engineer (m/f/d)", location: "Munich, Germany", remote: null, tags: [] }, "Wir & ihr"],
    ["Ashby", pick("ashby"), () => json({ jobs: [ash()] }), { title: "ML Engineer", location: "Berlin", remote: null, tags: ["Full-time"] }, "Hallo"],
    ["Lever", pick("lever"), () => json([lev()]), { title: "Backend Developer", location: "Hamburg", remote: true, tags: ["Full-time"] }, "Erst\n\nAufgaben\n\n- Bauen\n\nEnde"],
    ["Personio", pick("personio"), () => xml(feed(position())), { title: "Werkstudent KI (m/w/d)", location: "Karlsruhe", remote: null, tags: ["Werkstudent", "Working Student"] }, "Aufgaben\n\nModelle bauen"],
    ["SmartRecruiters", pick("smartrecruiters"), () => json({ totalFound: 1, content: [smart()] }), { title: "Werkstudent KI (m/w/div.)", location: "Renningen", remote: null, tags: ["Werkstudent", "Working Student"], text: "Forschung" }, ""],
  ] as const)("%s: đúng trường, link do ta dựng chứ không lấy trong tin", async (_name, c, res, want, full) => {
    const got = await loadCompany(c, from(res));
    expect(got).toHaveLength(1);
    const [{ ad, full: text }] = got as [{ ad: ReturnType<typeof parseJobAd> & object; full: string }];
    expect(ad).toMatchObject({ ...want, source: "company", company: c.name, posted: "2026-12-01" });
    expect(new URL(ad.url).pathname.split("/")).toContain(ad.id.split(".").at(-1));
    expect(ad.url).toBe(jobUrl(c, ad.id.slice(`company:${c.ats}.${c.board}.`.length)));
    expect(parseJobAd(ad)).toEqual(ad); // máy người dùng nhận đúng tin này
    expect(text).toBe(full);
  });

  test("Greenhouse ghi 'Remote' trống không: hỏi danh sách văn phòng", async () => {
    const jobs = [gh({ location: { name: "Remote" }, offices: [{ name: "Berlin", location: "Berlin, Germany" }] }), gh({ id: 9, location: { name: "Remote" }, offices: [{ name: "NYC", location: "New York" }] })];
    const got = await loadCompany(pick("greenhouse"), from(() => json({ jobs })));
    expect(got).toMatchObject([{ ad: { remote: true, location: "Berlin, Germany" } }]);
  });

  test("Ashby: tin không niêm yết thì bỏ; 'Remote' thật mới là từ xa", async () => {
    const jobs = [ash({ isListed: false }), ash({ id: "a2", workplaceType: "Remote" })];
    expect(await loadCompany(pick("ashby"), from(() => json({ jobs })))).toMatchObject([{ ad: { remote: true } }]);
  });

  // Mối đe dọa: `totalFound` là số của người khác. Khai láo thì không được thành vòng lặp hay địa chỉ ngoài danh sách.
  test.each([
    ["thật", 250, 3, 250],
    ["khai láo rất lớn", 1e9, 12, 1200],
    ["không phải số", "x", 12, 1200],
  ])("Bosch nhiều trang, totalFound %s: không quá 12 lần gọi, mọi địa chỉ đều trong danh sách", async (_name, totalFound, calls, ads) => {
    const bosch = COMPANIES.find((c) => c.board === "BoschGroup")!;
    const urls: string[] = [];
    const send = (async (url: string) => {
      urls.push(url);
      const offset = Number(new URL(url).searchParams.get("offset"));
      const count = typeof totalFound === "number" ? Math.min(100, totalFound - offset) : 100;
      return json({ totalFound, content: Array.from({ length: count }, (_, n) => smart({ id: String(offset + n + 1) })) });
    }) as unknown as typeof fetch;
    expect(await loadCompany(bosch, send)).toHaveLength(ads);
    expect(urls).toHaveLength(calls);
    for (const url of urls) expect(COMPANY_FEEDS.has(url)).toBe(true);
  });

  test("trang sau bị lỗi: giữ các trang đã có", async () => {
    const bosch = COMPANIES.find((c) => c.board === "BoschGroup")!;
    const send = (async (url: string) => (url.endsWith("offset=0") ? json({ totalFound: 500, content: [smart()] }) : new Response("", { status: 429 }))) as unknown as typeof fetch;
    expect(await loadCompany(bosch, send)).toHaveLength(1);
  });

  test("tối đa 60 tin mỗi công ty, giữ tin mới nhất; tin trùng mã chỉ một", async () => {
    const at = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString();
    const jobs = Array.from({ length: 90 }, (_, n) => gh({ id: n + 1, first_published: at(n) }));
    const got = (await loadCompany(pick("greenhouse"), from(() => json({ jobs: [...jobs, ...jobs] })))) as { ad: { id: string; posted: string } }[];
    expect(got).toHaveLength(60);
    expect(new Set(got.map(({ ad }) => ad.id)).size).toBe(60);
    expect(got[0]!.ad.posted).toBe(at(89).slice(0, 10));
  });
});

// ---------- Tin độc ----------

describe("dữ liệu độc", () => {
  test.each(["../../evil", "1/../../x", "1?x=1", "1#x", "", " 1", "a".repeat(65), "1%2e%2e", "１"])("mã tin %j không dựng được link: bỏ tin", async (id) => {
    expect(await loadCompany(pick("lever"), from(() => json([lev({ id })])))).toEqual([]);
    expect(await loadCompany(pick("personio"), from(() => xml(feed(position().replace("<id>77</id>", `<id>${id}</id>`)))))).toEqual(id === " 1" ? expect.any(Array) : []);
  });

  test("HTML thoát hai lần thành chữ trơ, không thành thẻ chạy được", async () => {
    const got = (await loadCompany(pick("greenhouse"), from(() => json({ jobs: [gh({ title: "<script>x</script>Koch", content: "&lt;script&gt;alert(1)&lt;/script&gt;&lt;p&gt;Gut&lt;/p&gt;" })] })))) as { ad: { title: string; text: string }; full: string }[];
    expect(got[0]!.ad.title).toBe("Koch");
    expect(got[0]!.ad.text).toBe("Gut");
    expect(got[0]!.full).toBe("Gut");
  });

  test("XML: thực thể ngoài (XXE) và thực thể lồng nhau không được mở", async () => {
    const bomb = `<!DOCTYPE x [<!ENTITY a "AAAA"><!ENTITY b "&a;&a;&a;&a;"><!ENTITY f SYSTEM "http://169.254.169.254/">]>${feed(position().replace("Werkstudent KI (m/w/d)", "Koch &b; &f;"))}`;
    const send = vi.fn(async () => xml(bomb));
    const got = (await loadCompany(pick("personio"), send as unknown as typeof fetch)) as { ad: { title: string } }[];
    expect(got[0]!.ad.title).toBe("Koch &b; &f;");
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("XML: tên trong đoạn mô tả không đè tên tin, kể cả khi mô tả đứng trước", async () => {
    const swapped = "<position><jobDescriptions><jobDescription><name>Giả</name><value>x</value></jobDescription></jobDescriptions><id>5</id><office>Ulm</office><name>Thật</name></position>";
    expect(await loadCompany(pick("personio"), from(() => xml(feed(swapped))))).toMatchObject([{ ad: { title: "Thật", location: "Ulm" } }]);
  });

  test("XML: thẻ mở không đóng lặp lại 200.000 lần vẫn xong nhanh", async () => {
    const start = Date.now();
    await loadCompany(pick("personio"), from(() => xml(feed("<position>".repeat(200_000), "<office>".repeat(200_000)))));
    await loadCompany(pick("personio"), from(() => xml(feed(position("<office>".repeat(200_000))))));
    expect(Date.now() - start).toBeLessThan(5_000);
  });

  test.each([
    ["JSON lạ", pick("greenhouse"), () => json({ nope: 1 })],
    ["mảng thay cho đối tượng", pick("ashby"), () => json([])],
    ["đối tượng thay cho mảng", pick("lever"), () => json({})],
    ["trang HTML có nhãn XML", pick("personio"), () => xml("<html>Just a moment</html>")],
    ["HTML", pick("personio"), () => new Response("<workzag-jobs>", { headers: { "Content-Type": "text/html" } })],
  ] as const)("%s: source_bad, không đoán", async (_name, c, res) => {
    expect(await loadCompany(c, from(res))).toEqual({ error: "source_bad" });
  });

  test("từng tin sai kiểu bị bỏ, không ném", async () => {
    const junk = [null, 5, "x", [], {}, { id: {}, title: [], location: 5, categories: 5, lists: 5, address: 5 }];
    expect(await loadCompany(pick("greenhouse"), from(() => json({ jobs: [...junk, gh()] })))).toHaveLength(1);
    expect(await loadCompany(pick("ashby"), from(() => json({ jobs: [...junk, ash()] })))).toHaveLength(1);
    expect(await loadCompany(pick("lever"), from(() => json([...junk, lev()])))).toHaveLength(1);
  });
});

// ---------- Ở Đức hay không ----------

test.each([
  ["Berlin", true], ["Munich, Germany", true], ["München", true], ["Köln / Remote", true], ["Remote - Germany", true], ["Remote, Europe", true], ["Frankfurt am Main", true],
  ["Paris, France", false], ["Remote (Spain - EU)", false], ["New York", false], ["Remote", false], ["Europe", false], ["Wessling", false], ["", false],
])("germanPlaces(%j)", (text, ok) => expect(germanPlaces([{ text }], false) !== null).toBe(ok));

test("nước ghi riêng thắng chữ địa điểm; chỉ giữ nơi ở Đức", () => {
  expect(germanPlaces([{ text: "Weßling", country: "DE" }, { text: "Lyon", country: "France" }], false)).toEqual(["Weßling"]);
});
test("công ty Personio: nhận nơi lạ, vẫn bỏ nơi rõ ràng ở nước khác", () => {
  expect(germanPlaces([{ text: "Zentrale" }], true)).toEqual(["Zentrale"]);
  expect(germanPlaces([{ text: "Barcelona" }, { text: "Madrid - Hybrid" }], true)).toBeNull();
  expect(germanPlaces([], true)).toEqual([]);
});

// ---------- Nhóm, đệm, route ----------

const urlOf = (input: RequestInfo | URL) => (typeof input === "string" ? input : (input as Request).url);
/** Trả tin hợp lệ cho mọi công ty; `broken` thì trả 500. Arbeitnow luôn rỗng. */
const internet = (broken: (url: string) => boolean = () => false) => vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
  const url = urlOf(input);
  if (broken(url)) return new Response("x", { status: 500 });
  if (url.includes("arbeitnow")) return json({ data: [] });
  if (url.includes("greenhouse")) return json({ jobs: [gh()] });
  if (url.includes("ashby")) return json({ jobs: [ash()] });
  if (url.includes("lever")) return json([lev()]);
  if (url.includes("smartrecruiters")) return json({ totalFound: 1, content: [smart()] });
  return xml(feed(position()));
});
const toCompanies = (spy: ReturnType<typeof internet>) => spy.mock.calls.map(([input]) => urlOf(input)).filter((url) => !url.includes("arbeitnow"));
const refreshAll = async (now?: number) => { let n = 0; while (await env.JOB_SOURCES.getByName("v1").refresh(now)) n++; return n; };
// Lượt tìm có thể để lại việc tải sau khi trả lời: chờ hết trước khi sang test khác, không thì nó gọi vào `fetch` giả của test sau.
const pending: ExecutionContext[] = [];
const search = async (title = "Engineer") => {
  const ctx = createExecutionContext();
  pending.push(ctx);
  return (await request("POST", "/api/jobs/search", { user: await newUser(), body: { title, region: "", remoteOnly: false }, ctx })).json<SearchResult>();
};

beforeEach(async () => {
  await resetJobCache();
  Object.assign(env, { JOBS_SOURCES: "arbeitnow,company" });
});
afterEach(async () => {
  for (const ctx of pending.splice(0)) await waitOnExecutionContext(ctx);
  vi.restoreAllMocks();
  Object.assign(env, { JOBS_SOURCES: "arbeitnow" });
});

test("một công ty lỗi chỉ vắng mặt; quá nửa nhóm lỗi thì báo lỗi để giữ đệm cũ", async () => {
  const group = companiesOf(0);
  const failing = (count: number) => { const bad = new Set(group.slice(0, count).map((c) => feedUrl(c))); return (url: string) => bad.has(url); };
  internet(failing(1));
  expect(await source.load(COMPANY_KEYS[0]!, null)).toHaveLength(group.length - 1);
  vi.restoreAllMocks();
  internet(failing(Math.floor(group.length / 2) + 1));
  expect(await source.load(COMPANY_KEYS[0]!, null)).toEqual({ error: "source_down" });
});

test("khóa lạ: source_bad và không gọi gì", async () => {
  const spy = internet();
  for (const key of ["company:g7", "company:g", "company:g00", "arbeitnow:p1"]) expect(await source.load(key, null)).toEqual({ error: "source_bad" });
  expect(spy).not.toHaveBeenCalled();
});

test("tải lại: mỗi lượt một nhóm, mỗi công ty đúng một lần; gọi lại ngay thì không còn gì để tải, 5 giờ sau mới tải tiếp", async () => {
  const spy = internet();
  const t = Date.now();
  expect(await refreshAll(t)).toBe(COMPANY_GROUPS);
  expect(toCompanies(spy).sort()).toEqual(COMPANIES.map((c) => feedUrl(c)).sort());
  expect(await refreshAll(t + 4 * 3_600_000)).toBe(0);
  expect(await refreshAll(t + 5.5 * 3_600_000)).toBe(COMPANY_GROUPS);
});

test("lượt tìm không bao giờ tự gọi công ty khi đệm đủ, dù đệm đã 3 giờ và bấm bao nhiêu lần", async () => {
  await (internet(), refreshAll(Date.now() - 3 * 3_600_000)); // quá 1 giờ: nguồn thường đã tải lại, nguồn này thì không
  vi.restoreAllMocks();
  const spy = internet();
  for (let i = 0; i < 10; i++) {
    const body = await search();
    expect(body.sources.find((s) => s.source === "company")!.state).toBe("fresh");
    expect(body.ads.length).toBeGreaterThan(0);
  }
  expect(toCompanies(spy)).toEqual([]);
});

test("đệm trống, 5 người tìm cùng lúc: trả lời ngay, và mỗi công ty bị gọi nhiều nhất một lần", async () => {
  const spy = internet();
  const first = await Promise.all(Array.from({ length: 5 }, () => search()));
  for (const body of first) expect(body.sources.map((s) => s.source)).toEqual(["arbeitnow", "company"]);
  await refreshAll();
  const calls = toCompanies(spy);
  expect(new Set(calls).size).toBe(calls.length);
  expect((await search()).ads.length).toBeGreaterThan(0);
});

test("mọi công ty sập: giữ tin cũ, và không dội lại trong lúc chờ", async () => {
  const t = Date.now();
  await (internet(), refreshAll(t));
  vi.restoreAllMocks();
  const spy = internet((url) => !url.includes("arbeitnow"));
  const later = t + 6 * 3_600_000;
  expect(await refreshAll(later)).toBe(COMPANY_GROUPS);
  const calls = toCompanies(spy).length;
  expect(await refreshAll(later + 60_000)).toBe(0);
  expect(toCompanies(spy)).toHaveLength(calls);
  expect((await search()).ads.length).toBeGreaterThan(0);
});

test("công ty không thấy truy vấn, và truy vấn không nằm trong đệm", async () => {
  const spy = internet();
  await search("Zauberkoch-Q7x");
  await refreshAll();
  for (const [input, init] of spy.mock.calls) expect(urlOf(input) + JSON.stringify(init ?? {})).not.toContain("Zauberkoch");
  const rows = await env.DB.prepare("SELECT * FROM job_cache").all();
  expect(JSON.stringify(rows.results)).not.toContain("Zauberkoch");
});

test("cron tải tin công ty: đúng lịch trong wrangler.jsonc, không chạy lẫn việc hằng tuần", async () => {
  expect(wrangler).toContain(`"${SOURCES_CRON}"`);
  const spy = internet();
  const run = (cron: string) => worker.scheduled!({ scheduledTime: Date.now(), cron } as ScheduledController, env as never, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext);
  await run("0 4 * * 1");
  expect(spy).not.toHaveBeenCalled();
  await run(SOURCES_CRON);
  expect(toCompanies(spy)).toHaveLength(COMPANIES.length);
});

test("tắt nguồn công ty: không tải gì dù có ai gọi refresh", async () => {
  Object.assign(env, { JOBS_SOURCES: "arbeitnow" });
  const spy = internet();
  expect(await refreshAll()).toBe(0);
  expect(spy).not.toHaveBeenCalled();
});
