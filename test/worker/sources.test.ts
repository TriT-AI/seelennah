import { afterEach, expect, test, vi } from "vitest";
import { parseJobAd } from "../../src/jobs/ads";
import { readCapped } from "../../src/worker/capped";
import { arbeitnow, ARBEITNOW_PAGES } from "../../src/worker/sources/arbeitnow";
import { fetchSourceJson, isAllowedSourceUrl } from "../../src/worker/sources/fetch";
import { enabledSources } from "../../src/worker/sources/index";
import type { Bindings } from "../../src/worker/types";

// Mối đe dọa:
//  - SSRF: kẻ chiếm nguồn (hay kẻ chèn vào trả lời) khiến Worker của ta gọi tới mạng nội bộ hay host lạ qua
//    chuyển hướng, `links.next`, hay URL do chính ta dựng sai.
//  - Nguồn (hoặc trang chắn bot) trả thân khổng lồ để làm Durable Object cạn bộ nhớ, trả HTML thay JSON, JSON hỏng,
//    hay đổi khuôn (remote thành chuỗi, created_at thành ISO, data thành chuỗi).
//  - Tin độc: link `javascript:`, slug `../x`, mô tả 300.000 ký tự chứa script.
//  - Lỗi của nguồn chép lại thân hay URL vào thông báo lỗi hay log.

const URL1 = "https://www.arbeitnow.com/api/job-board-api?page=1";
const MB = 1024 * 1024;
const JSON_TYPE = { "Content-Type": "application/json; charset=utf-8" };
const ok = (body: unknown, headers: Record<string, string> = JSON_TYPE) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200, headers });

const JAN_2025 = 1_735_689_600; // 2025-01-01T00:00:00Z
const rawAd = (over: Record<string, unknown> = {}) => ({
  slug: "ui-ux-86585",
  company_name: "Haus GmbH",
  title: "Softwareentwickler (m/w/d)",
  description: "<p>Wir suchen</p><script>alert(1)</script><ul><li>Java</li></ul>",
  remote: false,
  url: "https://www.arbeitnow.com/jobs/companies/haus/ui-ux-86585",
  tags: ["IT"],
  job_types: ["full time"],
  location: "Berlin",
  created_at: JAN_2025,
  ...over,
});
const page = (data: unknown[], extra: Record<string, unknown> = {}) => ({ data, links: { next: null }, meta: { per_page: 300 }, ...extra });

afterEach(() => vi.restoreAllMocks());

// ---------- Danh sách được phép (SSRF) ----------

test.each([
  "https://www.arbeitnow.com/api/job-board-api?page=4",
  "https://www.arbeitnow.com/api/job-board-api?page=0",
  "https://www.arbeitnow.com/api/job-board-api?page=1&x=1",
  "https://www.arbeitnow.com/api/job-board-api?page=1&page=2",
  "https://www.arbeitnow.com/api/job-board-api?page=10",
  "https://www.arbeitnow.com/api/job-board-api",
  "https://www.arbeitnow.com/api/job-board-api/?page=1",
  "https://www.arbeitnow.com/api/other?page=1",
  "http://www.arbeitnow.com/api/job-board-api?page=1",
  "https://www.arbeitnow.com.evil.test/api/job-board-api?page=1",
  "https://evil.test/https://www.arbeitnow.com/api/job-board-api?page=1",
  "https://arbeitnow.com/api/job-board-api?page=1",
  "https://www.arbeitnow.com:8443/api/job-board-api?page=1",
  "https://u:p@www.arbeitnow.com/api/job-board-api?page=1",
  "https://www.arbeitnow.com@evil.test/api/job-board-api?page=1",
  "https://www.arbeitnow.com\\@evil.test/api/job-board-api?page=1",
  "https://www.arbeitnow.com/api/job-board-api?page=1#x",
  "https://www.arbeitnow.com/api/job-board-api?page=1\n",
  " https://www.arbeitnow.com/api/job-board-api?page=1",
  "https://www.arbeitnow.com/api/job-board-api?page=%31",
  "https://www.arbeitnow.com/api/../api/job-board-api?page=1",
  "https://169.254.169.254/",
  "https://169.254.169.254/api/job-board-api?page=1",
  "https://localhost/",
  "https://[::1]/api/job-board-api?page=1",
  // Adzuna: tham số lạ, đường dẫn khác, host khác.
  "https://api.adzuna.com/v1/api/jobs/de/search/1?app_id=a&app_key=b&callback=x",
  "https://api.adzuna.com/v1/api/jobs/gb/search/1?app_id=a&app_key=b",
  "https://api.adzuna.com/v1/api/jobs/de/search/2?app_id=a&app_key=b",
  "https://api.adzuna.com/v1/api/jobs/de/search/1/?app_id=a",
  "https://api.adzuna.com/v1/api/jobs/de/search/1?app_id=a&app_id=b",
  "https://api.adzuna.com/v1/api/jobs/de/search/1?app_id=a#x",
  "http://api.adzuna.com/v1/api/jobs/de/search/1?app_id=a",
  "https://api.adzuna.com:444/v1/api/jobs/de/search/1?app_id=a",
  "https://api.adzuna.com.evil.test/v1/api/jobs/de/search/1?app_id=a",
  "https://www.adzuna.de/v1/api/jobs/de/search/1?app_id=a",
  "", "javascript:alert(1)", "file:///etc/passwd", `https://www.arbeitnow.com/api/job-board-api?page=1${"a".repeat(600)}`,
])("chặn URL nguồn %j", (url) => {
  expect(isAllowedSourceUrl(url)).toBe(false);
});

test.each([1, 2, 3])("cho phép trang Arbeitnow %i", (n) => {
  expect(isAllowedSourceUrl(`https://www.arbeitnow.com/api/job-board-api?page=${n}`)).toBe(true);
});

test.each([
  "https://api.adzuna.com/v1/api/jobs/de/search/1?app_id=a&app_key=b&what=koch&where=berlin&results_per_page=50&max_days_old=30&content-type=application/json",
  "https://api.adzuna.com/v1/api/jobs/de/search/1?app_id=a&app_key=b&what=software%20entwickler",
])("cho phép URL Adzuna đúng khuôn %s", (url) => {
  expect(isAllowedSourceUrl(url)).toBe(true);
});

test("fetchSourceJson với URL không được phép: source_bad và không gọi send", async () => {
  const send = vi.fn(async () => ok({}));
  for (const url of ["https://169.254.169.254/", "https://www.arbeitnow.com/api/job-board-api?page=9", "http://www.arbeitnow.com/api/job-board-api?page=1"]) {
    expect(await fetchSourceJson(url, { maxBytes: MB }, send as never)).toEqual({ error: "source_bad" });
  }
  expect(send).not.toHaveBeenCalled();
});

// ---------- Cách gọi ----------

test("gọi đúng URL, GET, không theo chuyển hướng, có hạn giờ 10 giây, không gửi gì về người dùng", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout");
  const send = vi.fn(async (_url: string, _init: RequestInit) => ok({ a: 1 }));
  expect(await fetchSourceJson(URL1, { maxBytes: MB }, send as never)).toEqual({ json: { a: 1 } });
  expect(send).toHaveBeenCalledTimes(1);
  const [url, init] = send.mock.calls[0]!;
  expect(url).toBe(URL1);
  expect(init.method).toBe("GET");
  expect(init.redirect).toBe("manual");
  expect(init.body).toBeUndefined();
  expect(init.signal).toBeInstanceOf(AbortSignal);
  expect(timeout).toHaveBeenCalledWith(10_000);
  const headers = new Headers(init.headers);
  expect(headers.get("Accept")).toBe("application/json");
  expect(headers.get("User-Agent")).toBe("seelennah-jobs");
  expect([...headers.keys()].sort()).toEqual(["accept", "user-agent"]);
});

test("chuyển hướng tới mạng nội bộ: source_down, đúng một lần gọi, không đi theo", async () => {
  const send = vi.fn(async () => new Response(null, { status: 302, headers: { Location: "https://169.254.169.254/" } }));
  expect(await fetchSourceJson(URL1, { maxBytes: MB }, send as never)).toEqual({ error: "source_down" });
  expect(send).toHaveBeenCalledTimes(1);
  expect((send.mock.calls[0] as unknown as [string, RequestInit])[1].redirect).toBe("manual");
});

test("không đi theo links.next trong trả lời", async () => {
  const send = vi.fn(async (_url: string) => ok(page([rawAd()], { links: { next: "https://169.254.169.254/" } })));
  const result = await arbeitnow.load("arbeitnow:p1", null, send as never);
  expect(Array.isArray(result)).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0]![0]).toBe(URL1);
});

// ---------- Trả lời độc ----------

test("6 MB + 1 byte: source_too_big; đúng 6 MB thì nhận", async () => {
  const pad = (size: number) => new Response(`{"data":[]}${" ".repeat(size - 11)}`, { status: 200, headers: JSON_TYPE });
  const send = vi.fn(async () => pad(6 * MB + 1));
  expect(await arbeitnow.load("arbeitnow:p1", null, send as never)).toEqual({ error: "source_too_big" });
  const sendOk = vi.fn(async () => pad(6 * MB));
  expect(await arbeitnow.load("arbeitnow:p1", null, sendOk as never)).toEqual([]);
});

test("dòng gần như vô tận: dừng đọc giữa chừng và hủy luồng", async () => {
  let pulls = 0, cancelled = false;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (++pulls > 64) return controller.close();
      controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
    },
    cancel() { cancelled = true; },
  });
  const send = vi.fn(async () => new Response(endless, { status: 200, headers: JSON_TYPE }));
  expect(await fetchSourceJson(URL1, { maxBytes: 256 * 1024 }, send as never)).toEqual({ error: "source_too_big" });
  expect(cancelled).toBe(true);
  expect(pulls).toBeLessThan(10);
});

test("Content-Length khai quá trần: không đọc thân", async () => {
  let pulled = false;
  const body = new ReadableStream<Uint8Array>({ pull(c) { pulled = true; c.enqueue(new Uint8Array(8)); } }, { highWaterMark: 0 });
  const send = vi.fn(async () => new Response(body, { status: 200, headers: { ...JSON_TYPE, "Content-Length": String(5 * MB) } }));
  expect(await fetchSourceJson(URL1, { maxBytes: 4 * MB }, send as never)).toEqual({ error: "source_too_big" });
  expect(pulled).toBe(false);
});

test.each([
  ["HTTP 200 nhưng text/html (trang kiểm tra bot)", () => ok("<html>Just a moment...</html>", { "Content-Type": "text/html" }), "source_bad"],
  ["không có Content-Type", () => ok("{}", {}), "source_bad"],
  ["Content-Type giả json", () => ok("{}", { "Content-Type": "text/html; x=application/json" }), "source_bad"],
  ["application/jsonp", () => ok("{}", { "Content-Type": "application/jsonp" }), "source_bad"],
  ["JSON hỏng", () => ok("{data:"), "source_bad"],
  ["thân rỗng", () => new Response(null, { status: 200, headers: JSON_TYPE }), "source_bad"],
  ["500", () => new Response("oops", { status: 500 }), "source_down"],
  ["429", () => new Response("slow down", { status: 429 }), "source_down"],
  ["404", () => new Response("no", { status: 404 }), "source_down"],
  ["301", () => new Response(null, { status: 301, headers: { Location: "https://evil.test/" } }), "source_down"],
])("trả lời: %s", async (_name, make, error) => {
  const send = vi.fn(async () => make());
  expect(await fetchSourceJson(URL1, { maxBytes: MB }, send as never)).toEqual({ error });
  expect(send).toHaveBeenCalledTimes(1); // không thử lại
});

test("send ném TimeoutError hay AbortError: source_timeout; lỗi khác: source_down", async () => {
  const timeout = async () => { throw new DOMException("The operation timed out", "TimeoutError"); };
  expect(await fetchSourceJson(URL1, { maxBytes: MB }, timeout as never)).toEqual({ error: "source_timeout" });
  const abort = async () => { throw new DOMException("aborted", "AbortError"); };
  expect(await fetchSourceJson(URL1, { maxBytes: MB }, abort as never)).toEqual({ error: "source_timeout" });
  const boom = async () => { throw new TypeError("fetch failed https://www.arbeitnow.com/secret"); };
  expect(await fetchSourceJson(URL1, { maxBytes: MB }, boom as never)).toEqual({ error: "source_down" });
});

test("json hợp lệ nhưng không phải {data: []} thì adapter báo source_bad", async () => {
  for (const body of [{ data: "x" }, { data: {} }, {}, [], "x", null, 5, { data: null }]) {
    const send = vi.fn(async () => ok(JSON.stringify(body)));
    expect(await arbeitnow.load("arbeitnow:p1", null, send as never)).toEqual({ error: "source_bad" });
  }
});

test("lỗi không chép gì: không thân trả lời, không URL, không log", async () => {
  const spies = (["log", "warn", "error", "info", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
  const SECRET = "SECRET-BODY-TOKEN-123";
  const cases = [
    new Response(`${SECRET}`, { status: 500 }),
    ok(`{broken ${SECRET}`),
    ok(`<html>${SECRET}</html>`, { "Content-Type": "text/html" }),
    new Response(null, { status: 302, headers: { Location: `https://evil.test/${SECRET}` } }),
  ];
  for (const res of cases) {
    const result = await fetchSourceJson(URL1, { maxBytes: MB }, (async () => res) as never);
    expect(Object.keys(result)).toEqual(["error"]);
    const text = JSON.stringify(result);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("arbeitnow.com");
  }
  const thrown = await fetchSourceJson(URL1, { maxBytes: MB }, (async () => { throw new Error(`${SECRET} ${URL1}`); }) as never);
  expect(JSON.stringify(thrown)).not.toContain(SECRET);
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

// ---------- Adapter Arbeitnow ----------

test("khóa đệm không phụ thuộc truy vấn", async () => {
  expect(ARBEITNOW_PAGES).toBe(3);
  const a = await arbeitnow.keys({ title: "Koch", region: "Berlin", remoteOnly: false });
  const b = await arbeitnow.keys({ title: "Pflege", region: "", remoteOnly: true });
  expect(a).toEqual(["arbeitnow:p1", "arbeitnow:p2", "arbeitnow:p3"]);
  expect(b).toEqual(a);
  expect(arbeitnow.name).toBe("arbeitnow");
});

test("khóa lạ: source_bad và không gọi send", async () => {
  const send = vi.fn(async () => ok(page([])));
  for (const key of ["arbeitnow:p4", "arbeitnow:p0", "arbeitnow:p1&x=1", "adzuna:p1", "", "../x"]) {
    expect(await arbeitnow.load(key, null, send as never)).toEqual({ error: "source_bad" });
  }
  expect(send).not.toHaveBeenCalled();
});

test("trang mẫu 3 tin (tốt, javascript:, slug ../x) thành đúng 1 JobAd", async () => {
  const send = vi.fn(async () =>
    ok(page([rawAd(), rawAd({ slug: "evil-1", url: "javascript:alert(1)" }), rawAd({ slug: "../x" })])),
  );
  const result = await arbeitnow.load("arbeitnow:p1", null, send as never);
  expect(result).toEqual([
    {
      id: "arbeitnow:ui-ux-86585",
      source: "arbeitnow",
      title: "Softwareentwickler (m/w/d)",
      company: "Haus GmbH",
      location: "Berlin",
      remote: false,
      url: "https://www.arbeitnow.com/jobs/companies/haus/ui-ux-86585",
      posted: "2025-01-01",
      tags: ["IT", "full time"],
      text: "Wir suchen\n\n- Java",
    },
  ]);
  // Mọi tin trả ra đều qua đúng bộ kiểm khuôn mà máy sẽ dùng.
  for (const ad of result as unknown[]) expect(parseJobAd(ad)).toEqual(ad);
});

test.each([
  ["chuỗi", "1735689600"],
  ["chuỗi ISO", "2025-01-01T00:00:00Z"],
  ["năm 1970", 86_400],
  ["số âm", -5],
  ["không nguyên", 1.5],
  ["Infinity-ish", 1e20],
  ["sau hôm nay một ngày", Math.floor(Date.now() / 1000) + 86_400],
  ["null", null],
])("created_at %s thì posted rỗng, tin vẫn giữ", async (_name, created_at) => {
  const send = vi.fn(async () => ok(page([rawAd({ created_at })])));
  const result = await arbeitnow.load("arbeitnow:p1", null, send as never);
  expect(Array.isArray(result) && result).toHaveLength(1);
  expect((result as { posted: string }[])[0]!.posted).toBe("");
});

test.each([
  ["remote chuỗi", { remote: "true" }],
  ["thiếu remote", { remote: undefined }],
  ["title không phải chuỗi", { title: 5 }],
  ["title toàn khoảng trắng và ký tự ẩn", { title: " \u200B\u202E " }],
  ["slug có ký tự lạ", { slug: "a b" }],
  ["slug rỗng", { slug: "" }],
  ["slug 121 ký tự", { slug: "a".repeat(121) }],
  ["url http", { url: "http://www.arbeitnow.com/x" }],
  ["url host lạ", { url: "https://evil.test/x" }],
  ["tags không phải mảng", { tags: "IT" }],
  ["company không phải chuỗi", { company_name: null }],
  ["location không phải chuỗi", { location: { x: 1 } }],
])("tin sai khuôn bị bỏ từng tin: %s", async (_name, over) => {
  const send = vi.fn(async () => ok(page([rawAd({ slug: "bad-1", ...over }), rawAd({ slug: "good-1", url: "https://www.arbeitnow.com/jobs/good-1" })])));
  const result = await arbeitnow.load("arbeitnow:p1", null, send as never);
  expect((result as { id: string }[]).map((ad) => ad.id)).toEqual(["arbeitnow:good-1"]);
});

test("không có tin nào dùng được dù data không rỗng: source_bad (nguồn đổi khuôn)", async () => {
  const send = vi.fn(async () => ok(page([rawAd({ remote: "true" }), rawAd({ remote: "false", slug: "b" }), 5, null, "x"])));
  expect(await arbeitnow.load("arbeitnow:p1", null, send as never)).toEqual({ error: "source_bad" });
});

test("data rỗng thật thì là danh sách rỗng, không phải lỗi", async () => {
  const send = vi.fn(async () => ok(page([])));
  expect(await arbeitnow.load("arbeitnow:p1", null, send as never)).toEqual([]);
});

test("tin trùng slug chỉ giữ một", async () => {
  const send = vi.fn(async () => ok(page([rawAd(), rawAd({ title: "Khác" })])));
  expect(await arbeitnow.load("arbeitnow:p1", null, send as never)).toHaveLength(1);
});

test("600 tin: chỉ đọc 500 tin đầu", async () => {
  const data = Array.from({ length: 600 }, (_, i) => rawAd({ slug: `job-${i}`, url: `https://www.arbeitnow.com/jobs/job-${i}` }));
  const send = vi.fn(async () => ok(page(data)));
  const result = (await arbeitnow.load("arbeitnow:p1", null, send as never)) as { id: string }[];
  expect(result).toHaveLength(500);
  expect(result[499]!.id).toBe("arbeitnow:job-499");
});

test("mô tả 300.000 ký tự: text ≤ 1.000, không còn thẻ; tiêu đề độc thành chữ trơ", async () => {
  const description = `<p>${"Wir suchen Verstärkung. ".repeat(14_000)}</p><script>alert(1)</script>`;
  const send = vi.fn(async () => ok(page([rawAd({ description, title: "<b>Koch</b>&lt;script&gt;\u202E", company_name: "A<script>x</script>B" })])));
  const [ad] = (await arbeitnow.load("arbeitnow:p1", null, send as never)) as { text: string; title: string; company: string }[];
  expect(description.length).toBeGreaterThan(300_000);
  expect(Array.from(ad!.text).length).toBeLessThanOrEqual(1000);
  expect(ad!.text).not.toMatch(/[<>]/);
  expect(ad!.title).toBe("Koch<script>");
  expect(ad!.company).toBe("AB");
});

test("tags và job_types gộp, bỏ trùng, tối đa 5 mục × 40 ký tự", async () => {
  const send = vi.fn(async () =>
    ok(page([rawAd({ tags: ["a", "b", "a", "c", "x".repeat(100)], job_types: ["d", "e", "f"] })])),
  );
  const [ad] = (await arbeitnow.load("arbeitnow:p1", null, send as never)) as { tags: string[] }[];
  expect(ad!.tags).toEqual(["a", "b", "c", "x".repeat(39) + "…", "d"]);
});

// ---------- Nguồn đang bật ----------

const env = (value: string | undefined) => ({ JOBS_SOURCES: value }) as unknown as Bindings;

test.each([
  ["arbeitnow", ["arbeitnow"]],
  [" arbeitnow ", ["arbeitnow"]],
  ["ARBEITNOW", []],
  ["arbeitnow,evil", ["arbeitnow"]],
  ["evil,arbeitnow,arbeitnow", ["arbeitnow"]],
  ["none", []],
  ["", []],
  [undefined, []],
  ["adzuna", []], // thiếu secret (Task 7 mới bật được)
  ["__proto__,constructor,toString", []],
])("enabledSources(%j)", (value, names) => {
  expect(enabledSources(env(value)).map((s) => s.name)).toEqual(names);
});

// ---------- readCapped (chuyển từ ai.ts, hành vi giữ nguyên) ----------

test("readCapped: đọc đủ, báo too_big khi vượt, ném khi không có thân", async () => {
  const stream = (text: string) => new Response(text).body;
  expect(await readCapped(stream("héllo"), 100)).toBe("héllo");
  expect(await readCapped(stream("x".repeat(11)), 10)).toBe("too_big");
  expect(await readCapped(stream("x".repeat(10)), 10)).toBe("x".repeat(10));
  await expect(readCapped(null, 10)).rejects.toThrow();
});

// ---------- Sau review lô B: hạn giờ phải bao cả lúc đọc thân ----------

const stalledBody = () =>
  new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{"data":[')); } }), {
    status: 200,
    headers: JSON_TYPE,
  });

test("thân trả lời treo mãi sau 10 giây: source_timeout, không treo", async () => {
  // Dùng tín hiệu điều khiển được thay cho hẹn giờ thật: bắn "hết giờ" sau khi đã bắt đầu đọc thân.
  const ctrl = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(ctrl.signal);
  setTimeout(() => ctrl.abort(new DOMException("timed out", "TimeoutError")), 30);
  const send = vi.fn(async () => stalledBody());
  const outcome = await Promise.race([
    fetchSourceJson(URL1, { maxBytes: MB }, send as never),
    new Promise((resolve) => setTimeout(() => resolve("HUNG"), 2000)),
  ]);
  expect(outcome).toEqual({ error: "source_timeout" });
});

test("readCapped nhận tín hiệu: hủy thì dừng đọc và ném", async () => {
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), 20);
  const body = stalledBody().body;
  await expect(readCapped(body, MB, ctrl.signal)).rejects.toThrow();
  expect(body!.locked).toBe(true); // reader vẫn giữ, nhưng đã hủy: không còn đọc nền
});

test("Arbeitnow bỏ qua truy vấn: cùng một URL dù truy vấn là gì hay null", async () => {
  const urls: string[] = [];
  const send = vi.fn(async (input: unknown) => { urls.push(String(input)); return ok(page([rawAd()])); });
  await arbeitnow.load("arbeitnow:p1", null, send as never);
  await arbeitnow.load("arbeitnow:p1", { title: "Geheim-Titel", region: "Geheim-Ort", remoteOnly: true }, send as never);
  expect(urls).toEqual([URL1, URL1]);
});
