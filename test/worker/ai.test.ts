import { afterEach, expect, test, vi } from "vitest";
import { callAi, isAllowedAiUrl } from "../../src/worker/ai";
import { newUser, request } from "./helpers";

// Mối đe dọa:
//  - Kẻ có tài khoản (hoặc trang lạ mượn trình duyệt) nhập URL trỏ vào mạng nội bộ để server gọi giùm (SSRF).
//  - Nhà cung cấp AI (hoặc kẻ giả làm nó) trả lỗi chép lại token hay CV; nếu ta chép lại hoặc ghi log, token lộ.
//  - Kẻ dùng server của ta làm máy gọi AI miễn phí, nhanh tới mức tốn tài nguyên.

const TOKEN = "sk-proj-BiMat1234567890";
const CV = "Tôi từng làm kế toán trưởng ở Công ty Hoa Sen bảy năm.";
const MESSAGES = [{ role: "system", content: "Bạn là trợ lý." }, { role: "user", content: CV }] as const;
const INPUT = { url: "https://api.openai.com/v1", token: TOKEN, model: "gpt-4o-mini", messages: [...MESSAGES] };

const reply = (content: unknown) => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

afterEach(() => vi.restoreAllMocks());

// ---------- SSRF ----------

test.each([
  "http://api.x.com/v1", "https://127.0.0.1/v1", "https://2130706433/", "https://0x7f.0.0.1/", "https://[::1]/",
  "https://169.254.169.254/", "https://localhost/v1", "https://a.localhost/", "https://db.internal/", "https://printer.local/",
  "https://router.lan/", "https://x.home.arpa/", "https://intranet/", "https://u:p@api.x.com/v1", "https://api.x.com:8443/v1",
  "https://api.x.com/v1?a=1", "https://api.x.com/v1#x", "https://api.x.com/%2e%2e/admin", "https://app.test/v1", "https://APP.TEST/v1",
  "https://api.x.com/a b", "ftp://x.com/", "", `https://api.x.com/${"a".repeat(2000 - 18)}`,
  // Thêm: dấu chấm cuối, chuỗi đổi được thành "..", ký tự điều khiển, đường dẫn có "..".
  "https://localhost./v1", "https://app.test./v1", "https://api.x.com/v1/../admin", "https://api.x.com\\@evil.test/",
  "https://api.x.com/v1\n", "https://api.x.com/v1\t/x", "https://1.2.3/", "https://api.x.com/v1?", "https://api.x.com/v1#",
  // Đường dẫn chỉ được có chữ, số, _, ., /, -.
  "https://api.x.com/v1/@evil.test", "https://api.x.com/v1;x=1", "https://api.x.com/v1:8080", "https://api.x.com/~admin",
  // Thêm nữa: 127.0.0.1 giấu trong IPv6, số bát phân, số rút gọn, một số hex liền; đuôi nội bộ có dấu chấm cuối; máy chủ metadata của đám mây.
  "https://[::ffff:127.0.0.1]/v1", "https://0177.0.0.1/v1", "https://127.1/v1", "https://0x7f000001/v1",
  "https://foo.localhost./v1", "https://metadata.google.internal/v1",
])("chặn SSRF %j", (url) => {
  expect(isAllowedAiUrl(url, "app.test")).toBe(false);
});

test("chuỗi dài đúng 2.000 ký tự", () => expect(`https://api.x.com/${"a".repeat(2000 - 18)}`).toHaveLength(2000));

test.each(["https://api.openai.com/v1", "https://api.openai.com/v1/", "https://eu.api.example.org/openai/v1"])("cho phép %s", (url) => {
  expect(isAllowedAiUrl(url, "app.test")).toBe(true);
});

test("so host của app không phân biệt hoa thường, bỏ cổng", () => {
  expect(isAllowedAiUrl("https://app.test/v1", "APP.TEST")).toBe(false);
  expect(isAllowedAiUrl("https://app.test/v1", "app.test.")).toBe(false); // request tới "app.test." (có dấu chấm cuối)
});

// ---------- Gọi nhà cung cấp ----------

// callAi được export: một route sau này gọi nó mà quên isAllowedAiUrl thì SSRF quay lại. Nên chính callAi tự kiểm.
test.each(["https://127.0.0.1/v1", "https://app.test/v1", "https://APP.test./v1", "http://api.openai.com/v1", "https://metadata.google.internal/v1"])(
  "callAi tự kiểm URL, không gọi ra ngoài: %s",
  async (url) => {
    const send = vi.fn(async () => reply("x"));
    expect(await callAi({ ...INPUT, url }, "app.test", send as never)).toEqual({ error: "invalid_url" });
    expect(send).not.toHaveBeenCalled();
  },
);

test("ghép đúng địa chỉ, không theo chuyển hướng, chỉ gửi model và messages", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout");
  const send = vi.fn(async (_url: string, _init: RequestInit) => reply("Xin chào"));
  expect(await callAi(INPUT, "app.test", send as never)).toEqual({ text: "Xin chào" });
  const [url, init] = send.mock.calls[0]!;
  expect(url).toBe("https://api.openai.com/v1/chat/completions");
  expect(init.method).toBe("POST");
  expect(init.redirect).toBe("manual");
  expect(new Headers(init.headers).get("Authorization")).toBe(`Bearer ${TOKEN}`);
  expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  expect(JSON.parse(init.body as string)).toEqual({ model: "gpt-4o-mini", messages: MESSAGES });
  expect(timeout).toHaveBeenCalledWith(60_000);
  expect(init.signal).toBeInstanceOf(AbortSignal);
});

// Một tin độc dụ AI "lặp lại văn bản 500 lần" thì người dùng trả tiền cho cả câu trả lời dài. Đường Tự động (không có người xem) tự đặt trần.
test("maxTokens (tùy chọn) đi thành max_tokens trong thân; không đặt thì thân vẫn chỉ có model và messages", async () => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => reply("x"));
  await callAi({ ...INPUT, url: "https://api.other-ai.com/v1", maxTokens: 1500 }, "app.test", send as never);
  expect(JSON.parse(send.mock.calls[0]![1].body as string)).toEqual({ model: "gpt-4o-mini", messages: MESSAGES, max_tokens: 1500 });
  await callAi(INPUT, "app.test", send as never);
  expect(Object.keys(JSON.parse(send.mock.calls[1]![1].body as string)).sort()).toEqual(["messages", "model"]);
});

// OpenAI bỏ `max_tokens` ở các model mới; trần mới tính cả token suy luận nên phải rộng hơn.
test.each(["https://api.openai.com/v1", "https://API.OpenAI.com./v1"])("%s nhận max_completion_tokens 8.000 thay cho max_tokens", async (url) => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => reply("x"));
  await callAi({ ...INPUT, url, maxTokens: 1500 }, "app.test", send as never);
  expect(JSON.parse(send.mock.calls[0]![1].body as string)).toEqual({ model: "gpt-4o-mini", messages: MESSAGES, max_completion_tokens: 8000 });
});

test("host chỉ giống openai thì vẫn là max_tokens", async () => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => reply("x"));
  await callAi({ ...INPUT, url: "https://api.openai.com.evil.example/v1", maxTokens: 10 }, "app.test", send as never);
  expect(JSON.parse(send.mock.calls[0]![1].body as string)).toHaveProperty("max_tokens", 10);
});

// Azure OpenAI (và nhiều cổng chuyển tiếp) trả 400 cho `max_tokens` với model mới. Thử lại bằng tên mới, nhưng KHÔNG BAO GIỜ bỏ trần:
// bỏ trần thì tin độc lại dụ được AI viết dài vô tận bằng tiền của người dùng.
test("400 vì max_tokens: thử lại đúng một lần với max_completion_tokens", async () => {
  const bodies: Record<string, unknown>[] = [];
  const send = vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    bodies.push(body);
    return "max_tokens" in body ? new Response(`bad ${TOKEN}`, { status: 400 }) : reply("được");
  });
  const url = "https://ten-toi.openai.azure.com/openai/v1";
  expect(await callAi({ ...INPUT, url, maxTokens: 1500 }, "app.test", send as never)).toEqual({ text: "được" });
  expect(bodies).toEqual([
    { model: INPUT.model, messages: MESSAGES, max_tokens: 1500 },
    { model: INPUT.model, messages: MESSAGES, max_completion_tokens: 8000 },
  ]);
});

test("400 mãi: mọi lượt đều có trần, và chỉ hai lượt; không đặt trần thì không có lượt thêm", async () => {
  const bad = () => vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status: 400 }));
  const capped = bad();
  expect(await callAi({ ...INPUT, url: "https://ai.example.com/v1", maxTokens: 1500 }, "app.test", capped as never)).toEqual({ error: "ai_failed" });
  expect(capped).toHaveBeenCalledTimes(2);
  for (const [, init] of capped.mock.calls) expect(init.body).toMatch(/"max_(completion_)?tokens":\d+/);
  const plain = bad();
  await callAi({ ...INPUT, url: "https://ai.example.com/v1" }, "app.test", plain as never);
  expect(plain).toHaveBeenCalledTimes(1);
});

test("lỗi khác 400 không đổi tên trần", async () => {
  const send = vi.fn(async () => new Response("{}", { status: 401 }));
  expect(await callAi({ ...INPUT, url: "https://ai.example.com/v1", maxTokens: 1500 }, "app.test", send as never)).toEqual({ error: "ai_auth" });
  expect(send).toHaveBeenCalledTimes(1);
});

test.each([0, -1, 1.5, Number.NaN, Infinity, 100_000_000])("maxTokens bất thường (%s) không đi vào thân", async (value) => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => reply("x"));
  await callAi({ ...INPUT, maxTokens: value }, "app.test", send as never);
  expect(Object.keys(JSON.parse(send.mock.calls[0]![1].body as string)).sort()).toEqual(["messages", "model"]);
});

test("route /api/ai không bao giờ đặt max_tokens (hành vi cũ giữ nguyên, kể cả khi máy gửi thêm trường max_tokens)", async () => {
  const user = await newUser();
  const send = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply("ok"));
  const res = await request("POST", "/api/ai", { user, body: { url: INPUT.url, token: TOKEN, model: INPUT.model, messages: MESSAGES, max_tokens: 5, maxTokens: 5 } });
  expect(res.status).toBe(200);
  expect(Object.keys(JSON.parse(String(send.mock.calls[0]![1]!.body))).sort()).toEqual(["messages", "model"]);
});

test("URL có / cuối không thành //", async () => {
  const send = vi.fn(async (_url: string, _init: RequestInit) => reply("x"));
  await callAi({ ...INPUT, url: "https://api.openai.com/v1/" }, "app.test", send as never);
  expect(send.mock.calls[0]![0]).toBe("https://api.openai.com/v1/chat/completions");
});

test.each([
  ["401", () => new Response("{}", { status: 401 }), "ai_auth"],
  ["403", () => new Response("{}", { status: 403 }), "ai_auth"],
  ["429", () => new Response("{}", { status: 429 }), "ai_busy"],
  ["500", () => new Response("{}", { status: 500 }), "ai_failed"],
  ["302 tới mạng nội bộ", () => new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } }), "ai_failed"],
  ["JSON hỏng", () => new Response("{choices", { status: 200 }), "ai_failed"],
  ["thiếu choices", () => new Response("{}", { status: 200 }), "ai_failed"],
  ["content không phải chuỗi", () => reply({ text: "x" }), "ai_failed"],
  ["content null", () => reply(null), "ai_failed"],
  ["không có thân", () => new Response(null, { status: 200 }), "ai_failed"],
  ["bị cắt vì hết độ dài", () => new Response(JSON.stringify({ choices: [{ message: { content: "dở" }, finish_reason: "length" }] })), "ai_too_big"],
  ["AI từ chối", () => new Response(JSON.stringify({ choices: [{ message: { content: "x", refusal: "Tôi từ chối" } }] })), "ai_failed"],
  ["bị lọc nội dung", () => new Response(JSON.stringify({ choices: [{ message: { content: "dở" }, finish_reason: "content_filter" }] })), "ai_failed"],
])("phân loại: %s", async (_name, make, error) => {
  const send = vi.fn(async () => make());
  expect(await callAi(INPUT, "app.test", send as never)).toEqual({ error });
  expect(send).toHaveBeenCalledTimes(1); // không theo chuyển hướng, không thử lại
});

test("finish_reason stop và refusal null/rỗng vẫn là trả lời bình thường", async () => {
  for (const refusal of [null, ""]) {
    const send = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "ok", refusal }, finish_reason: "stop" }] })));
    expect(await callAi(INPUT, "app.test", send as never)).toEqual({ text: "ok" });
  }
});

test("trả lời quá 256 KB: dừng đọc giữa chừng", async () => {
  // Dòng gần như vô tận (4 MB). Có điểm dừng để nếu trần bị gỡ thì test báo sai, chứ không treo.
  let pulls = 0, cancelled = false;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (++pulls > 64) return controller.close();
      controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
    },
    cancel() { cancelled = true; },
  });
  const send = vi.fn(async () => new Response(endless, { status: 200 }));
  expect(await callAi(INPUT, "app.test", send as never)).toEqual({ error: "ai_too_big" });
  expect(cancelled).toBe(true);
  expect(pulls).toBeLessThan(10);
});

test("trả lời vừa dưới 256 KB vẫn nhận", async () => {
  const body = JSON.stringify({ choices: [{ message: { content: "" } }] });
  const content = "a".repeat(256 * 1024 - body.length);
  const send = vi.fn(async () => reply(content));
  expect(await callAi(INPUT, "app.test", send as never)).toEqual({ text: content });
});

test("hết giờ thì ai_timeout", async () => {
  const send = vi.fn(async () => { throw new DOMException("The operation was aborted due to timeout", "TimeoutError"); });
  expect(await callAi(INPUT, "app.test", send as never)).toEqual({ error: "ai_timeout" });
});

test("thân trả lời treo mãi sau khi đã nhận header: ai_timeout, không treo (signal tới tận readCapped)", async () => {
  // Tín hiệu điều khiển được thay cho hẹn giờ 60 giây: bắn "hết giờ" sau khi đã bắt đầu đọc thân.
  const ctrl = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(ctrl.signal);
  setTimeout(() => ctrl.abort(new DOMException("timed out", "TimeoutError")), 30);
  const stalled = () =>
    new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"choices":[')); } }), { status: 200 });
  const outcome = await Promise.race([
    callAi(INPUT, "app.test", vi.fn(async () => stalled()) as never),
    new Promise((resolve) => setTimeout(() => resolve("HUNG"), 2000)),
  ]);
  expect(outcome).toEqual({ error: "ai_timeout" });
});

// ---------- Review Focus 1: không lộ token, không lộ CV ----------

const spyConsole = () => (["log", "error", "warn", "info", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
const printed = (spies: ReturnType<typeof spyConsole>) => JSON.stringify(spies.flatMap((s) => s.mock.calls), (_k, v) => (v instanceof Error ? `${v.name}: ${v.message} ${v.stack}` : v));

test.each([
  ["401 chép lại token", () => new Response(JSON.stringify({ error: { message: `Incorrect API key provided: ${TOKEN}. ${CV}` } }), { status: 401 }), 502],
  ["500 chép lại token", () => new Response(`Internal error for ${TOKEN}: ${CV}`, { status: 500 }), 502],
  ["JSON hỏng chứa token", () => new Response(`{"oops": "${TOKEN} ${CV}`, { status: 200 }), 502],
  ["send ném lỗi có token", () => { throw new TypeError(`fetch failed: Bearer ${TOKEN} ${CV}`); }, 502],
])("không lộ: %s", async (_name, make, status) => {
  const spies = spyConsole();
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => make());
  const res = await request("POST", "/api/ai", { user: await newUser(), body: INPUT });
  const text = await res.text();
  expect(res.status).toBe(status);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  for (const secret of [TOKEN, CV, "Incorrect", "Bearer"]) {
    expect(text).not.toContain(secret);
    expect(printed(spies)).not.toContain(secret);
  }
  expect(Object.keys(JSON.parse(text))).toEqual(["error"]);
});

// ---------- Cổng API ----------

test("route trả đúng { text } của AI", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply("Chào bạn"));
  const res = await request("POST", "/api/ai", { user: await newUser(), body: INPUT });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ text: "Chào bạn" });
  expect(fetchSpy.mock.calls[0]![0]).toBe("https://api.openai.com/v1/chat/completions");
});

test.each([
  [401, () => new Response("{}", { status: 401 }), "ai_auth"],
  [429, () => new Response("{}", { status: 429 }), "ai_busy"],
  [302, () => new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } }), "ai_failed"],
])("route báo %i của nhà cung cấp thành 502 %s", async (_status, make, error) => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => make());
  const res = await request("POST", "/api/ai", { user: await newUser(), body: INPUT });
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ error });
});

test("route hết giờ thì 504", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => { throw new DOMException("timeout", "TimeoutError"); });
  const res = await request("POST", "/api/ai", { user: await newUser(), body: INPUT });
  expect(res.status).toBe(504);
  expect(await res.json()).toEqual({ error: "ai_timeout" });
});

test("chưa đăng nhập thì 401, không gọi ra ngoài", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  expect((await request("POST", "/api/ai", { body: INPUT })).status).toBe(401);
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("sai Origin thì 403, không gọi ra ngoài", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const res = await request("POST", "/api/ai", { user: await newUser(), body: INPUT, headers: { Origin: "https://evil.test" } });
  expect(res.status).toBe(403);
  expect(fetchSpy).not.toHaveBeenCalled();
});

const many = (n: number) => Array.from({ length: n }, () => ({ role: "user", content: "x" }));

test.each([
  ["token có khoảng trắng", { token: "sk-abc def ghi" }],
  ["token quá ngắn", { token: "sk-1" }],
  ["token không phải chuỗi", { token: 12345678 }],
  ["model có ?", { model: "gpt-4o?x=1" }],
  ["model rỗng", { model: "" }],
  ["không có tin nhắn", { messages: [] }],
  ["21 tin nhắn", { messages: many(21) }],
  ["role lạ", { messages: [{ role: "tool", content: "x" }] }],
  ["content không phải chuỗi", { messages: [{ role: "user", content: { x: 1 } }] }],
  ["tin nhắn không phải object", { messages: ["x"] }],
  ["một tin quá 40.000 ký tự", { messages: [{ role: "user", content: "x".repeat(40_001) }] }],
  ["tổng 60.001 ký tự", { messages: [{ role: "user", content: "x".repeat(40_000) }, { role: "user", content: "x".repeat(20_001) }] }],
  ["url không phải chuỗi", { url: 1 }],
])("400 invalid: %s", async (_name, patch) => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const res = await request("POST", "/api/ai", { user: await newUser(), body: { ...INPUT, ...patch } });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("vừa đúng giới hạn: 20 tin, tổng 60.000 ký tự", async () => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply("ok"));
  const messages = [...many(18), { role: "user", content: "x".repeat(40_000) }, { role: "assistant", content: "x".repeat(20_000 - 18) }];
  const res = await request("POST", "/api/ai", { user: await newUser(), body: { ...INPUT, messages } });
  expect(res.status).toBe(200);
});

test("trường lạ trong tin nhắn không được chuyển đi", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply("ok"));
  const body = { ...INPUT, temperature: 2, messages: [{ role: "user", content: "x", name: "y", tool_calls: [] }] };
  expect((await request("POST", "/api/ai", { user: await newUser(), body })).status).toBe(200);
  expect(JSON.parse(fetchSpy.mock.calls[0]![1]!.body as string)).toEqual({ model: INPUT.model, messages: [{ role: "user", content: "x" }] });
});

test.each(["https://127.0.0.1/v1", "https://app.test/v1", "https://APP.test./v1", "http://api.openai.com/v1"])("400 invalid_url: %s", async (url) => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const res = await request("POST", "/api/ai", { user: await newUser(), body: { ...INPUT, url } });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid_url" });
  expect(fetchSpy).not.toHaveBeenCalled();
});

test("hết lượt thì 429 slow_down, không gọi ra ngoài, khóa theo người dùng", async () => {
  const user = await newUser();
  const limit = vi.fn(async (_opts: { key: string }) => ({ success: false }));
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const res = await request("POST", "/api/ai", { user, body: INPUT, env: { AI_LIMIT: { limit } } });
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: "slow_down" });
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(limit).toHaveBeenCalledWith({ key: user.id });
});
