import { afterEach, expect, test, vi } from "vitest";
import { callAi, streamAi } from "../../src/worker/ai";
import { newUser, request } from "./helpers";

// Mối đe dọa (POST /api/ai, có stream và format):
//  - Người đăng nhập trỏ URL tới trang khác để server đọc giùm: chỉ chuỗi `choices[0].delta.content` được đi ra.
//  - Bên kia gửi mãi (byte, chữ, một dòng vô tận) hoặc im lặng để giữ Worker: có trần và hẹn giờ, máy ngắt thì hủy gọi ngoài.
//  - Token hay nội dung lọt vào log hoặc vào câu lỗi.

const TOKEN = "sk-proj-BiMat1234567890";
const SECRET = "Lương hiện tại 30 triệu";
const INPUT = { url: "https://api.openai.com/v1", token: TOKEN, model: "gpt-4o-mini", messages: [{ role: "user" as const, content: SECRET }] };
const FORMAT = { name: "thu_xin_viec", schema: { type: "object", properties: {}, required: [], additionalProperties: false } };
const RESPONSE_FORMAT = { type: "json_schema", json_schema: { name: FORMAT.name, strict: true, schema: FORMAT.schema } };
const LEAKS = [TOKEN, SECRET, "Bearer", "Incorrect", "RIENG-TU"];

afterEach(() => vi.restoreAllMocks());

const enc = new TextEncoder();
const data = (value: unknown) => `data: ${typeof value === "string" ? value : JSON.stringify(value)}\n\n`;
const delta = (content: unknown, extra: object = {}) => data({ choices: [{ delta: { content }, ...extra }] });
const stop = (reason = "stop") => data({ choices: [{ delta: {}, finish_reason: reason }] });
const DONE = data("[DONE]");

/** Nhà cung cấp giả: phát từng mẩu; `open` nghĩa là gửi xong thì im lặng chứ không đóng. */
function upstream(parts: (string | Uint8Array)[], opts: { open?: boolean; type?: string; status?: number } = {}) {
  const state = { cancelled: false, pulls: 0 };
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      state.pulls++;
      const part = parts[at++];
      if (part !== undefined) return controller.enqueue(typeof part === "string" ? enc.encode(part) : part);
      if (opts.open) return new Promise<void>(() => {});
      controller.close();
    },
    cancel() { state.cancelled = true; },
  }, { highWaterMark: 0 });
  const res = () => new Response(body, { status: opts.status ?? 200, headers: { "Content-Type": opts.type ?? "text/event-stream; charset=utf-8" } });
  return { state, res };
}
const provider = (...args: Parameters<typeof upstream>) => {
  const up = upstream(...args);
  return { ...up, send: vi.fn(async (_url: string, _init: RequestInit) => up.res()) };
};

const events = (text: string) => text.split("\n\n").filter(Boolean).map((line) => {
  expect(line.startsWith("data: ")).toBe(true);
  return JSON.parse(line.slice(6)) as { t?: string; done?: true; error?: string };
});
const joined = (list: ReturnType<typeof events>) => list.map((e) => e.t ?? "").join("");

/** Chạy streamAi tới hết; lỗi trước khi có chữ thì trả `{ error }`. */
async function run(send: unknown, opts: Parameters<typeof streamAi>[3] = {}, input: Parameters<typeof streamAi>[0] = INPUT) {
  const result = await streamAi(input, "app.test", send as never, opts);
  if ("error" in result) return result;
  const list = events(await new Response(result.body).text());
  return { text: joined(list), end: list.at(-1)!, list };
}

const spyConsole = () => (["log", "error", "warn", "info", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));

const route = (body: object, user: Awaited<ReturnType<typeof newUser>>) => request("POST", "/api/ai", { user, body: { ...INPUT, ...body } });

// ---------- Đường thường ----------

test("route stream: 200 event-stream, no-store, chỉ có chữ rồi done; yêu cầu gửi đi có stream", async () => {
  const up = upstream([delta("Xin "), delta("chào"), stop(), DONE]);
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => up.res());
  const res = await route({ stream: true }, await newUser());
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toMatch(/^text\/event-stream/);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  const list = events(await res.text());
  expect(joined(list)).toBe("Xin chào");
  expect(list.at(-1)).toEqual({ done: true });
  expect(JSON.parse(String(spy.mock.calls[0]![1]!.body))).toEqual({ model: INPUT.model, messages: INPUT.messages, stream: true });
  expect(spy.mock.calls[0]![1]!.redirect).toBe("manual");
});

test("mẩu bị cắt giữa dòng và giữa một chữ có dấu, xuống dòng kiểu CRLF: vẫn đúng chữ", async () => {
  const bytes = enc.encode((delta("Tiếng Việt ") + delta("đủ dấu") + stop()).replaceAll("\n", "\r\n"));
  const parts = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, i) => bytes.slice(i * 7, i * 7 + 7));
  expect(await run(provider(parts).send)).toMatchObject({ text: "Tiếng Việt đủ dấu", end: { done: true } });
});

test("chỉ có [DONE], không có finish_reason: vẫn là xong", async () => {
  expect(await run(provider([delta("a"), DONE]).send)).toMatchObject({ text: "a", end: { done: true } });
});

test("bên AI bỏ qua stream và trả JSON thường: một t rồi done", async () => {
  const up = provider([JSON.stringify({ choices: [{ message: { content: "trọn gói" }, finish_reason: "stop" }] })], { type: "application/json" });
  expect(await run(up.send)).toMatchObject({ list: [{ t: "trọn gói" }, { done: true }] });
});

// ---------- Không để lọt gì ngoài chữ ----------

test("chỉ chuỗi delta.content đi ra: trường khác, content không phải chuỗi, dòng chú thích đều bị bỏ", async () => {
  const up = provider([
    ": RIENG-TU\n\n", "event: RIENG-TU\n",
    data({ id: "RIENG-TU", system: "RIENG-TU", choices: [{ delta: { role: "assistant", reasoning_content: "RIENG-TU", content: "ok" } }, { delta: { content: "RIENG-TU" } }] }),
    delta({ bimat: "RIENG-TU" }), delta(["RIENG-TU"]), delta(null),
    data({ usage: { note: "RIENG-TU" }, choices: [] }), stop(), DONE,
  ]);
  const out = await run(up.send);
  expect(out).toMatchObject({ list: [{ t: "ok" }, { done: true }] });
  expect(JSON.stringify(out)).not.toContain("RIENG-TU");
});

test.each([
  ["401", 401, "ai_auth"], ["429", 429, "ai_busy"], ["500", 500, "ai_failed"], ["302", 302, "ai_failed"],
])("route stream: lỗi %s của bên AI là JSON như cũ, không chép thân (có token), không log", async (_name, status, error) => {
  const spies = spyConsole();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(`Incorrect ${TOKEN} ${SECRET} Bearer`, { status }));
  const res = await route({ stream: true }, await newUser());
  expect(res.status).toBe(502);
  expect(res.headers.get("Content-Type")).toMatch(/^application\/json/);
  expect(await res.json()).toEqual({ error });
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

test.each([
  ["lỗi trong luồng chép lại token", [data({ error: { message: `Incorrect ${TOKEN} ${SECRET}` } })]],
  ["dòng data không phải JSON", [`data: Incorrect ${TOKEN}\n\n`]],
  ["trang HTML", [`<html>Bearer ${TOKEN}</html>\n`]],
  ["mạng đứt có thông báo chứa token", []],
])("sau khi đã có chữ, %s: chỉ mã cố định, không log", async (name, parts) => {
  const spies = spyConsole();
  const failing = () => {
    let at = 0;
    return new Response(new ReadableStream<Uint8Array>({
      pull(c) { if (at++ === 0) c.enqueue(enc.encode(delta("a"))); else c.error(new Error(`Bearer ${TOKEN} ${SECRET}`)); },
    }), { headers: { "Content-Type": "text/event-stream" } });
  };
  const send = name.startsWith("mạng") ? vi.fn(async () => failing()) : provider([delta("a"), ...parts]).send;
  const out = await run(send);
  expect(out).toMatchObject({ list: [{ t: "a" }, { error: "ai_failed" }] });
  for (const leak of LEAKS) expect(JSON.stringify(out)).not.toContain(leak);
  for (const spy of spies) expect(spy).not.toHaveBeenCalled();
});

test("trang HTML với kiểu nội dung khác: ai_failed, không lộ thân", async () => {
  expect(await run(provider([`<html>RIENG-TU</html>`], { type: "text/html" }).send)).toEqual({ error: "ai_failed" });
});

// ---------- Kết thúc xấu ----------

test.each([
  ["luồng đứt trước khi xong", [delta("dở")], "ai_failed"],
  ["finish_reason length", [delta("dở"), stop("length")], "ai_too_big"],
  ["finish_reason content_filter", [delta("dở"), stop("content_filter")], "ai_failed"],
  ["refusal", [delta("dở"), data({ choices: [{ delta: { refusal: "RIENG-TU" } }] }), stop()], "ai_failed"],
])("%s: kết thúc bằng error, không có done", async (_name, parts, error) => {
  const out = await run(provider(parts).send);
  expect(out).toMatchObject({ text: "dở", end: { error } });
  expect(JSON.stringify(out)).not.toContain("done");
  expect(JSON.stringify(out)).not.toContain("RIENG-TU");
});

test.each([
  ["length trước khi có chữ", [stop("length")], "ai_too_big"],
  ["refusal trước khi có chữ", [data({ choices: [{ delta: { refusal: "Tôi từ chối" } }] })], "ai_failed"],
  ["luồng rỗng", [], "ai_failed"],
])("%s: trả lỗi, không mở luồng", async (_name, parts, error) => {
  expect(await run(provider(parts).send)).toEqual({ error });
});

test.each([
  ["refusal", { message: { content: null, refusal: "x" }, finish_reason: "stop" }, "ai_failed"],
  ["length", { message: { content: "dở" }, finish_reason: "length" }, "ai_too_big"],
  ["content_filter", { message: { content: "dở" }, finish_reason: "content_filter" }, "ai_failed"],
  ["content không phải chuỗi", { message: { content: { a: 1 } } }, "ai_failed"],
])("JSON thường khi xin stream, %s: lỗi", async (_name, choice, error) => {
  expect(await run(provider([JSON.stringify({ choices: [choice] })], { type: "application/json" }).send)).toEqual({ error });
});

// ---------- Trần tài nguyên ----------

const endless = (part: string) => Array.from({ length: 2000 }, () => part);

test.each([
  ["byte thô quá 4 MB", endless(`: ${"x".repeat(32 * 1024)}\n`), 140],
  ["chữ quá 256 KB", endless(delta("đ".repeat(8 * 1024))), 20],
  ["một dòng quá 64 KB", endless("x".repeat(16 * 1024)), 8],
])("%s: ai_too_big và hủy gọi ngoài", async (_name, parts, maxPulls) => {
  const up = provider(parts);
  const out = await run(up.send);
  expect("error" in out ? out.error : out.end.error).toBe("ai_too_big");
  if (!("error" in out)) expect(enc.encode(out.text).length).toBeLessThanOrEqual(256 * 1024);
  expect(up.state.cancelled).toBe(true);
  expect(up.state.pulls).toBeLessThanOrEqual(maxPulls);
});

test("JSON thường quá 256 KB: ai_too_big", async () => {
  const up = provider(endless(" ".repeat(64 * 1024)), { type: "application/json" });
  expect(await run(up.send)).toEqual({ error: "ai_too_big" });
  expect(up.state.cancelled).toBe(true);
});

const QUICK = { idleMs: 30, totalMs: 5000 };
const soon = <T>(p: Promise<T>) => Promise.race([p, new Promise<"TREO">((r) => setTimeout(() => r("TREO"), 2000))]);

test("bên AI không trả header: hết im lặng thì ai_timeout, tín hiệu hủy tới fetch", async () => {
  const send = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_r, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))));
  expect(await soon(run(send, QUICK))).toEqual({ error: "ai_timeout" });
});

test("im lặng trước khi có chữ: ai_timeout; im lặng giữa chừng: error ai_timeout; cả hai đều hủy", async () => {
  const before = provider([], { open: true });
  expect(await soon(run(before.send, QUICK))).toEqual({ error: "ai_timeout" });
  const middle = provider([delta("a")], { open: true });
  expect(await soon(run(middle.send, QUICK))).toMatchObject({ list: [{ t: "a" }, { error: "ai_timeout" }] });
  expect([before.state.cancelled, middle.state.cancelled]).toEqual([true, true]);
});

test("nhỏ giọt đều (không im lặng) vẫn bị cắt khi hết tổng thời gian", async () => {
  let cancelled = false;
  const drip = new ReadableStream<Uint8Array>({
    async pull(c) { await new Promise((r) => setTimeout(r, 10)); if (!cancelled) c.enqueue(enc.encode(delta("a"))); },
    cancel() { cancelled = true; },
  });
  const send = vi.fn(async () => new Response(drip, { headers: { "Content-Type": "text/event-stream" } }));
  const out = await soon(run(send, { idleMs: 1000, totalMs: 100 }));
  expect(out).toMatchObject({ end: { error: "ai_timeout" } });
  expect(cancelled).toBe(true);
});

test("mặc định: im lặng 90 giây, tổng 240 giây", async () => {
  const timer = vi.spyOn(globalThis, "setTimeout");
  await run(provider([delta("a"), stop()]).send);
  expect(timer.mock.calls.map((c) => c[1])).toEqual(expect.arrayContaining([90_000, 240_000]));
});

// ---------- Máy ngắt ----------

test("máy ngắt (hủy luồng trả lời): hủy gọi ra ngoài", async () => {
  const up = upstream([delta("a")], { open: true });
  let signal: AbortSignal | undefined;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => { signal = init!.signal!; return up.res(); });
  const res = await route({ stream: true }, await newUser());
  const reader = res.body!.getReader();
  await reader.read();
  const pending = reader.read(); // đang chờ bên AI
  await reader.cancel();
  await pending;
  expect(signal!.aborted).toBe(true);
  await vi.waitFor(() => expect(up.state.cancelled).toBe(true));
});

test("máy ngắt trước khi có chữ (tín hiệu của request): hủy gọi ra ngoài", async () => {
  const client = new AbortController();
  const up = provider([], { open: true });
  setTimeout(() => client.abort(), 20);
  expect(await soon(run(up.send, { signal: client.signal }))).toEqual({ error: "ai_failed" });
  expect(up.state.cancelled).toBe(true);
});

// ---------- format ----------

test.each([
  ["format là chuỗi", "json"],
  ["format null", null],
  ["format là mảng", []],
  ["thiếu name", { schema: {} }],
  ["name có khoảng trắng", { name: "a b", schema: {} }],
  ["name có dấu", { name: "thư", schema: {} }],
  ["name 65 ký tự", { name: "a".repeat(65), schema: {} }],
  ["thiếu schema", { name: "a" }],
  ["schema là mảng", { name: "a", schema: [] }],
  ["schema là chuỗi", { name: "a", schema: "{}" }],
  ["schema quá 8.000 ký tự", { name: "a", schema: { d: "x".repeat(8_000 - 7) } }],
])("400 invalid, không gọi ra ngoài: %s", async (_name, format) => {
  const spy = vi.spyOn(globalThis, "fetch");
  const res = await route({ format, stream: true }, await newUser());
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "invalid" });
  expect(spy).not.toHaveBeenCalled();
});

test("format đúng (schema vừa đủ 8.000 ký tự): gửi response_format strict, không chuyển trường lạ", async () => {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] })));
  const schema = { d: "x".repeat(8_000 - 8) };
  expect(JSON.stringify(schema)).toHaveLength(8_000);
  const res = await route({ format: { name: "a".repeat(64), schema, strict: false, extra: 1 } }, await newUser());
  expect(await res.json()).toEqual({ text: "{}" });
  expect(JSON.parse(String(spy.mock.calls[0]![1]!.body))).toEqual({
    model: INPUT.model, messages: INPUT.messages,
    response_format: { type: "json_schema", json_schema: { name: "a".repeat(64), strict: true, schema } },
  });
});

/** Nhà cung cấp giả: trả 400 khi thân có khóa bị cấm, còn lại trả lời đúng kiểu được xin. */
const picky = (...banned: ("stream" | "response_format")[]) =>
  vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    if (banned.some((key) => key in body)) return new Response(`bad ${TOKEN}`, { status: 400 });
    return body.stream ? upstream([delta("ok"), stop()]).res() : new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
  });
/** Mỗi lượt đã gửi: có response_format không, có stream không. */
const sent = (send: ReturnType<typeof picky>) =>
  send.mock.calls.map((c) => {
    const body = JSON.parse(c[1].body as string) as Record<string, unknown>;
    return [("response_format" in body), ("stream" in body)];
  });
const WITH = { ...INPUT, format: FORMAT };

test("400 vì stream (tổ chức chưa xác minh): giữ format, bỏ stream; máy vẫn nhận t rồi done", async () => {
  const send = picky("stream");
  expect(await run(send, {}, WITH)).toMatchObject({ list: [{ t: "ok" }, { done: true }] });
  expect(sent(send)).toEqual([[true, true], [true, false]]);
  expect(JSON.parse(send.mock.calls[1]![1].body as string).response_format).toEqual(RESPONSE_FORMAT);
});

test("400 vì response_format: thang đi hết ba nấc khi xin stream, hai nấc khi không", async () => {
  const streaming = picky("response_format");
  expect(await run(streaming, {}, WITH)).toMatchObject({ text: "ok", end: { done: true } });
  expect(sent(streaming)).toEqual([[true, true], [true, false], [false, false]]);
  const plain = picky("response_format");
  expect(await callAi(WITH, "app.test", plain as never)).toEqual({ text: "ok" });
  expect(sent(plain)).toEqual([[true, false], [false, false]]);
});

test("400 mãi: số lượt đúng bằng số nấc (bỏ nấc trùng); lỗi khác không thử lại", async () => {
  const bad = () => vi.fn(async () => new Response("{}", { status: 400 }));
  const [both, onlyStream, onlyFormat, neither] = [bad(), bad(), bad(), bad()];
  const auth = vi.fn(async () => new Response("{}", { status: 401 }));
  expect(await run(both, {}, WITH)).toEqual({ error: "ai_failed" });
  expect(await run(onlyStream)).toEqual({ error: "ai_failed" });
  expect(await callAi(WITH, "app.test", onlyFormat as never)).toEqual({ error: "ai_failed" });
  expect(await callAi(INPUT, "app.test", neither as never)).toEqual({ error: "ai_failed" });
  expect(await run(auth, {}, WITH)).toEqual({ error: "ai_auth" });
  expect([both, onlyStream, onlyFormat, neither, auth].map((f) => f.mock.calls.length)).toEqual([3, 2, 2, 1, 1]);
});

test("các lượt thử lại chung một hạn tổng, không đặt lại đồng hồ", async () => {
  let n = 0;
  const send = vi.fn(async (_url: string, init: RequestInit) => {
    await new Promise((r) => setTimeout(r, 60));
    init.signal!.throwIfAborted();
    n++;
    return new Response("{}", { status: 400 });
  });
  expect(await soon(run(send, { idleMs: 1000, totalMs: 90 }, WITH))).toEqual({ error: "ai_timeout" });
  expect(n).toBe(1);
  expect(new Set(send.mock.calls.map((c) => c[1].signal)).size).toBe(1);
});

test("lượt không stream chỉ có header khi AI viết xong: hẹn giờ im lặng không cắt nó, hạn tổng vẫn cắt", async () => {
  const slow = () =>
    vi.fn(async (_url: string, init: RequestInit) => {
      if ("stream" in (JSON.parse(init.body as string) as object)) return new Response("{}", { status: 400 });
      await new Promise((r) => setTimeout(r, 80));
      init.signal!.throwIfAborted();
      return new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));
    });
  expect(await soon(run(slow(), { idleMs: 30, totalMs: 5000 }))).toMatchObject({ text: "ok", end: { done: true } });
  expect(await soon(run(slow(), { idleMs: 30, totalMs: 40 }))).toEqual({ error: "ai_timeout" });
});

test("callAi/streamAi stream: URL nội bộ bị chặn trước khi gọi ra ngoài", async () => {
  const send = vi.fn();
  expect(await run(send, {}, { ...INPUT, url: "https://127.0.0.1/v1" })).toEqual({ error: "invalid_url" });
  expect(send).not.toHaveBeenCalled();
});
