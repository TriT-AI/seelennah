import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { randomBytes, toBase64Url } from "../../src/crypto/encoding";
import { type BoxKeys, boxKeysFromJobKey, openBox, openRunBox } from "../support/box-keys";
import { AiRunDO, DAILY_MS } from "../../src/worker/AiRunDO";
import { b64, newUser, request, type User } from "./helpers";

// Mối đe dọa (server giữ hộ lượt AI, AiRunDO):
//  - Người có quyền vào kho dữ liệu muốn đọc CV, thư hay token: trên đĩa chỉ được có hộp niêm phong, không có gì khác.
//  - Mạng chập chờn làm gọi AI hai lần: cùng id thì chỉ một lần gọi ra ngoài.
//  - Người khác biết id của lượt: không đọc, không hủy được.
//  - Một tài khoản mở thật nhiều lượt; hay lượt bị hủy, đăng xuất mà vẫn chạy và vẫn để lại dữ liệu.

const TOKEN = "sk-test-abc123";
const SECRET = "Lương hiện tại 30 triệu";
const REPLY = "Sehr geehrte Frau Müller, RIENG-TU";
const INPUT = { url: "https://api.openai.com/v1", token: TOKEN, model: "gpt-4o-mini", messages: [{ role: "user", content: SECRET }], stream: true };
const enc = new TextEncoder();
const delta = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
const DONE = "data: [DONE]\n\n";

/**
 * Nhà cung cấp giả, do test bơm từng mẩu. Luồng được tạo TRONG ngữ cảnh của Durable Object nên test không được chạm thẳng vào nó
 * (workerd cấm); test chỉ bỏ chữ vào một mảng thường, luồng tự tới lấy.
 */
function provider() {
  const calls: { send: (text: string) => void; end: () => void; aborted: boolean }[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const queue: string[] = [];
    let ended = false;
    const call = {
      send: (text: string) => void queue.push(delta(text)),
      end: () => { queue.push(DONE); ended = true; },
      aborted: false,
    };
    (init as RequestInit).signal!.addEventListener("abort", () => { call.aborted = true; });
    calls.push(call);
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        while (queue.length === 0 && !ended && !call.aborted) await new Promise((r) => setTimeout(r, 2));
        const next = queue.shift();
        if (next !== undefined) controller.enqueue(enc.encode(next));
        else controller.close();
      },
    }, { highWaterMark: 0 });
    return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
  });
  return { calls, spy };
}

let user: User, keys: BoxKeys, key: string;
beforeEach(async () => {
  user = await newUser();
  keys = await boxKeysFromJobKey(randomBytes(32), "seelennah/ai-run-box/v1");
  key = toBase64Url(keys.publicKey);
});
afterEach(() => vi.restoreAllMocks());

const runId = () => b64(16);
const start = (id: string, opts: { as?: User; body?: object } = {}) =>
  request("POST", "/api/ai", { user: opts.as ?? user, body: { ...INPUT, run: { id, key }, ...opts.body } });
const resume = (id: string, from = 0, as = user) => request("GET", `/api/ai/runs/${id}?from=${from}`, { user: as });
const end = (id: string, as = user) => request("DELETE", `/api/ai/runs/${id}`, { user: as });
const stub = (as = user) => env.AI_RUNS.getByName(as.id);
/** Mọi thứ nằm trên đĩa của instance, trừ bộ đếm thời gian `used` (có test riêng). */
const all = (as = user) => runInDurableObject(stub(as), async (_do, state) => [...(await state.storage.list())] as [string, { box: string; expires: number }][]);
const disk = async (as = user) => (await all(as)).filter(([name]) => name !== "used");

type Event = { t?: string; done?: true; error?: string; box?: string };
const parse = (text: string) => text.split("\n\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)) as Event);
/** Đọc luồng tới khi `until` đúng, rồi NGẮT như điện thoại mất mạng. */
async function readUntil(res: Response, until: (events: Event[]) => boolean) {
  const reader = res.body!.getReader(), decoder = new TextDecoder();
  let text = "";
  while (!until(parse(text))) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`luồng hết sớm: ${text}`);
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return parse(text);
}
const textOf = (events: Event[]) => events.map((e) => e.t ?? "").join("");
const until = async (check: () => unknown) => { await vi.waitFor(async () => { if (!(await check())) throw new Error("chưa"); }, { timeout: 2_000, interval: 5 }); };

test("mất mạng giữa chừng: AI vẫn chạy, nối lại nhận đúng phần còn thiếu, chỉ gọi AI một lần", async () => {
  const ai = provider(), id = runId();
  const first = await start(id);
  expect(first.headers.get("Content-Type")).toMatch(/^text\/event-stream/);
  expect(first.headers.get("Cache-Control")).toBe("no-store");
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.send("Sehr geehrte ");
  expect(textOf(await readUntil(first, (e) => e.length > 0))).toBe("Sehr geehrte ");

  expect(ai.calls[0]!.aborted).toBe(false);
  ai.calls[0]!.send("Frau ");
  const again = await resume(id, "Sehr geehrte ".length);
  ai.calls[0]!.send("Müller");
  ai.calls[0]!.end();
  const rest = parse(await again.text());
  expect(textOf(rest)).toBe("Frau Müller");
  expect(rest.at(-1)).toEqual({ done: true });
  expect(ai.spy).toHaveBeenCalledTimes(1);
});

test("app tắt hẳn rồi mở lại sau khi AI xong: nhận hộp, chỉ khóa của mình mở được", async () => {
  const ai = provider(), id = runId();
  await (await start(id)).body!.cancel();
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.send(REPLY);
  ai.calls[0]!.end();
  await until(async () => (await disk()).length === 1);

  // Gửi lại cả yêu cầu (máy không biết lần đầu có tới không) cũng không gọi AI thêm.
  for (const res of [await resume(id), await start(id)]) {
    const [event, ...more] = parse(await res.text());
    expect(more).toEqual([]);
    expect(await openRunBox(keys, user.id, id, event!.box!)).toBe(REPLY);
    const other = await boxKeysFromJobKey(randomBytes(32), "seelennah/ai-run-box/v1");
    await expect(openRunBox(other, user.id, id, event!.box!)).rejects.toThrow();
    await expect(openRunBox(keys, crypto.randomUUID(), id, event!.box!)).rejects.toThrow();
    await expect(openRunBox(keys, user.id, runId(), event!.box!)).rejects.toThrow();
    await expect(openBox(keys, user.id, id, event!.box!)).rejects.toThrow(); // không lẫn được với hộp "Việc mới"
  }
  expect(ai.spy).toHaveBeenCalledTimes(1);
});

test("người đọc được kho dữ liệu: đang chạy thì đĩa trống, xong thì chỉ có hộp; không token, CV, thư, địa chỉ AI ở đâu cả", async () => {
  const logs = (["log", "error", "warn", "info", "debug"] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => {}));
  const ai = provider(), id = runId();
  const res = await start(id);
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.send(REPLY);
  await readUntil(res, (e) => e.length > 0);
  expect(await disk()).toEqual([]);
  ai.calls[0]!.end();
  await until(async () => (await disk()).length === 1);

  const [[name, value]] = await disk() as [[string, { box: string; expires: number }]];
  expect(name).toBe(`box:${id}`);
  expect(Object.keys(value).sort()).toEqual(["box", "expires"]);
  const raw = Buffer.from(value.box, "base64url").toString("latin1") + JSON.stringify(value);
  for (const leak of [TOKEN, SECRET, REPLY, "Sehr geehrte", "RIENG-TU", "openai"]) expect(raw).not.toContain(leak);
  const { results } = await env.DB.prepare("SELECT * FROM jobs_slot WHERE user_id = ?").bind(user.id).all();
  expect(results).toEqual([]);
  for (const log of logs) expect(log).not.toHaveBeenCalled();
  // Chữ rõ không nằm lại trong bộ nhớ sau khi xong.
  expect(await runInDurableObject(stub(), (instance) => (instance as unknown as { runs: Map<string, unknown> }).runs.size)).toBe(0);
});

test("gửi lại cả yêu cầu khi lượt đang chạy (hồi âm đầu bị mất): nối vào lượt cũ, không gọi AI lần hai", async () => {
  const ai = provider(), id = runId();
  await (await start(id)).body!.cancel();
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.send("một");
  const again = await start(id);
  ai.calls[0]!.send(" hai");
  ai.calls[0]!.end();
  expect(textOf(parse(await again.text()))).toBe("một hai");
  expect(ai.spy).toHaveBeenCalledTimes(1);
});

test("hai yêu cầu cùng id tới cùng lúc: vẫn chỉ một lần gọi AI", async () => {
  const ai = provider(), id = runId();
  const both = await Promise.all([start(id), start(id), start(id)]);
  await until(() => ai.calls.length >= 1);
  for (const call of ai.calls) { call.send("ok"); call.end(); }
  for (const res of both) expect(textOf(parse(await res.text()))).toBe("ok");
  expect(ai.spy).toHaveBeenCalledTimes(1);
});

test("AI giả trả lời thật chậm để đốt hạn mức Durable Object: hết phần của ngày thì không được giữ hộ nữa, nhưng vẫn gọi AI được", async () => {
  const ai = provider(), id = runId();
  await (await start(id)).body!.cancel();
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.end();
  await until(async () => (await all()).some(([name]) => name === "used"));
  const used = Object.fromEntries(await all()).used as unknown as Record<string, number>;
  expect(Object.keys(used).sort()).toEqual(["day", "ms"]); // chỉ con số, không có gì của nội dung

  await runInDurableObject(stub(), (instance) => { (instance as unknown as { used: { ms: number } }).used.ms = DAILY_MS; });
  await request("DELETE", "/api/jobs/slots", { user }); // xóa dữ liệu không trả lại phần của ngày
  const late = start(runId()); // đường chuyển tiếp thẳng chỉ trả lời khi có chữ đầu tiên
  await until(() => ai.calls.length === 2);
  ai.calls[1]!.send("vẫn chạy");
  ai.calls[1]!.end();
  expect(textOf(parse(await (await late).text()))).toBe("vẫn chạy");
  expect(await disk()).toEqual([]); // không giữ hộ

  const real = Date.now;
  await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?").bind(real() + 9 * 86_400_000, user.id).run();
  vi.spyOn(Date, "now").mockImplementation(() => real() + 86_400_000);
  await (await start(runId())).body!.cancel();
  await until(() => ai.calls.length === 3);
  ai.calls[2]!.end();
  await until(async () => (await disk()).length === 1); // ngày mới lại được giữ hộ
});

test("độ dài hộp không lộ độ dài thật: 10 chữ và 7.000 chữ dài bằng nhau", async () => {
  const ai = provider(), ids = [runId(), runId()];
  for (const [i, n] of [10, 7_000].entries()) {
    await (await start(ids[i]!)).body!.cancel();
    await until(() => ai.calls.length === i + 1);
    ai.calls[i]!.send("a".repeat(n));
    ai.calls[i]!.end();
  }
  await until(async () => (await disk()).length === 2);
  const [a, b] = (await disk()).map(([, v]) => v.box.length);
  expect(a).toBe(b);
});

test("người khác biết id: không đọc, không hủy, không thấy gì", async () => {
  const ai = provider(), id = runId(), thief = await newUser();
  await (await start(id)).body!.cancel();
  await until(() => ai.calls.length === 1);
  expect((await resume(id, 0, thief)).status).toBe(404);
  expect((await end(id, thief)).status).toBe(200); // không có gì của HỌ để xóa
  expect(ai.calls[0]!.aborted).toBe(false);
  ai.calls[0]!.end();
  await until(async () => (await disk()).length === 1);
  expect((await resume(id, 0, thief)).status).toBe(404);
  await end(id, thief);
  expect(await disk()).toHaveLength(1);
});

test("Hủy: ngắt lệnh gọi AI, không để lại hộp, nối lại thì 404 và không tự gọi AI", async () => {
  const ai = provider(), id = runId();
  const res = await start(id);
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.send("nửa chừng");
  await readUntil(res, (e) => e.length > 0);
  expect((await end(id)).status).toBe(200);
  await until(() => ai.calls[0]!.aborted);
  expect((await resume(id)).status).toBe(404);
  expect(await disk()).toEqual([]);
  expect(ai.spy).toHaveBeenCalledTimes(1);
});

test("đã nhận thì xóa ngay; không nhận thì tự xóa sau một giờ", async () => {
  const ai = provider(), a = runId(), b = runId();
  for (const [i, id] of [a, b].entries()) {
    await (await start(id)).body!.cancel();
    await until(() => ai.calls.length === i + 1);
    ai.calls[i]!.end();
  }
  await until(async () => (await disk()).length === 2);
  await end(a);
  expect((await disk()).map(([name]) => name)).toEqual([`box:${b}`]);

  expect(await runInDurableObject(stub(), (_do, state) => state.storage.getAlarm())).toBeGreaterThan(Date.now() + 50 * 60_000);
  await env.DB.prepare("UPDATE sessions SET expires_at = ? WHERE user_id = ?").bind(Date.now() + 5 * 60 * 60_000, user.id).run();
  const real = Date.now;
  vi.spyOn(Date, "now").mockImplementation(() => real() + 61 * 60_000);
  expect((await resume(b)).status).toBe(404); // quá hạn thì không trả, dù báo thức chưa chạy
  await runDurableObjectAlarm(stub());
  expect(await disk()).toEqual([]);
  vi.mocked(Date.now).mockImplementation(() => real() + 2 * 86_400_000);
  await runDurableObjectAlarm(stub());
  expect(await all()).toEqual([]); // qua ngày thì không còn dấu vết gì, kể cả bộ đếm
});

test.each([
  ["đăng xuất", "POST", "/api/auth/logout"],
  ["xóa dữ liệu Tìm việc", "DELETE", "/api/jobs/slots"],
  ["xóa tài khoản", "DELETE", "/api/account"],
])("%s: dừng lượt đang chạy và xóa hộp", async (_name, method, path) => {
  const ai = provider(), done = runId(), live = runId();
  await (await start(done)).body!.cancel();
  await until(() => ai.calls.length === 1);
  ai.calls[0]!.end();
  await until(async () => (await disk()).length === 1);
  await (await start(live)).body!.cancel();
  await until(() => ai.calls.length === 2);
  expect((await request(method, path, { user })).status).toBe(200);
  await until(() => ai.calls[1]!.aborted);
  expect(await disk()).toEqual([]);
});

test("quá bốn lượt cùng lúc: 429, không gọi AI; số hộp chờ nhận có trần", async () => {
  const ai = provider(), ids = Array.from({ length: 4 }, runId);
  for (const id of ids) await (await start(id)).body!.cancel();
  await until(() => ai.calls.length === 4);
  const fifth = await start(runId());
  expect([fifth.status, await fifth.json()]).toEqual([429, { error: "slow_down" }]);
  expect(ai.spy).toHaveBeenCalledTimes(4);
  for (const call of ai.calls) call.end();
  await until(async () => (await disk()).length === 4);
  for (let i = 4; i < 10; i++) {
    await (await start(runId())).body!.cancel();
    await until(() => ai.calls.length === i + 1);
    ai.calls[i]!.end();
    await until(async () => (await disk()).length === Math.min(i + 1, 8));
  }
});

test("AI báo lỗi: máy nối lại vẫn biết vì sao; bấm lại cùng id thì được gọi AI lần mới", async () => {
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(`Incorrect ${TOKEN}`, { status: 401 }));
  const id = runId();
  expect(parse(await (await start(id)).text())).toEqual([{ error: "ai_auth" }]);
  expect(parse(await (await resume(id)).text())).toEqual([{ error: "ai_auth" }]);
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockImplementation(async () => new Response(delta("ok") + DONE, { headers: { "Content-Type": "text/event-stream" } }));
  expect(textOf(parse(await (await start(id)).text()))).toBe("ok");
  expect(spy).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(await disk())).not.toContain(TOKEN);
});

test("AI đứt giữa chừng: báo lỗi, không cất chữ dở", async () => {
  const id = runId();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(delta("một nửa"), { headers: { "Content-Type": "text/event-stream" } }));
  expect(parse(await (await start(id)).text()).at(-1)).toEqual({ error: "ai_failed" });
  expect(await disk()).toEqual([]);
});

test.each([
  ["id sai", { id: "x" }],
  ["id có dấu gạch chéo", { id: "../".padEnd(22, "a") }],
  ["thiếu khóa", { key: undefined }],
  ["khóa toàn 0 (điểm bậc thấp, ai cũng mở được)", { key: "A".repeat(43) }],
  ["khóa ngắn", { key: "abc" }],
])("run sai khuôn (%s): 400, không gọi ra ngoài", async (_name, patch) => {
  const { spy } = provider();
  const res = await request("POST", "/api/ai", { user, body: { ...INPUT, run: { id: runId(), key, ...patch } } });
  expect([res.status, await res.json()]).toEqual([400, { error: "invalid" }]);
  expect(spy).not.toHaveBeenCalled();
});

test("đường giữ hộ cũng bị chặn SSRF", async () => {
  const { spy } = provider();
  const res = await start(runId(), { body: { url: "https://169.254.169.254/latest" } });
  expect([res.status, await res.json()]).toEqual([400, { error: "invalid_url" }]);
  expect(spy).not.toHaveBeenCalled();
});

test("nối lại và xóa có hạn mức theo người dùng, chặn trước khi chạm Durable Object", async () => {
  const seen: string[] = [];
  const RUN_LIMIT = { limit: async ({ key: k }: { key: string }) => { seen.push(k); return { success: false }; } };
  const AI_RUNS = { getByName: () => { throw new Error("không được chạm"); } };
  for (const method of ["GET", "DELETE"]) expect((await request(method, `/api/ai/runs/${runId()}`, { user, env: { RUN_LIMIT, AI_RUNS } })).status).toBe(429);
  expect(seen).toEqual([user.id, user.id]);
});

// Kẻ tấn công đã đăng nhập gửi HEAD lặp lại tới lượt đang chạy để mỗi lần để lại một luồng không ai đọc, đốt hạn mức Durable Object
// của cả app. Hono trước 5.0.5 chạy handler GET cho HEAD rồi bỏ thân mà không hủy (GHSA-mw99-gmf7-9h45).
test("HEAD tới lượt đang chạy không để lại luồng nào mở", async () => {
  const ai = provider(), id = runId();
  await readUntil(await start(id), (events) => events.length >= 0);
  let opened = 0, canceled = 0;
  const proto = AiRunDO.prototype as unknown as { follow: (run: unknown, from: number) => ReadableStream<Uint8Array> };
  const follow = proto.follow;
  vi.spyOn(proto, "follow").mockImplementation(function (this: unknown, run, from) {
    const reader = follow.call(this, run, from).getReader();
    opened += 1;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel() {
        canceled += 1;
        return reader.cancel();
      },
    });
  });
  const res = await request("HEAD", `/api/ai/runs/${id}`, { user });
  expect(res.status).toBe(200);
  expect(opened).toBe(1);
  // Lệnh hủy đi qua RPC tới Durable Object khi có chữ mới được ghi vào luồng.
  await until(() => { ai.calls[0]?.send("x"); return canceled === 1; });
  await end(id);
});
