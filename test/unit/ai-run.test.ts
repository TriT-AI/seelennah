import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { askAi, LEFT } from "../../src/client/ai";
import type { Run } from "../../src/client/aiRun";
import { sealRun } from "../../src/crypto/autoBox";
import { randomBytes, toBase64Url, utf8 } from "../../src/crypto/encoding";
import { openRun, runBoxKeys } from "../../src/crypto/jobsInbox";

// Mối đe dọa: mạng điện thoại chập chờn. Đứt giữa chừng không được làm mất câu trả lời, không được gọi AI (trả tiền) lần nữa khi server
// còn giữ, không được nối lại vô hạn, và chữ dở không bao giờ thành câu trả lời. Hủy thật thì phải nói cho server biết.

vi.mock("../../src/client/jobKey", () => ({ ensureJobKey: async () => { throw new Error("không dùng"); } }));

const config = { url: "https://api.example-provider.com/v1", token: "sk-test-abc123", model: "gpt-x" };
const messages = [{ role: "user" as const, content: "Xin chào" }];
const ID = "AAAAAAAAAAAAAAAAAAAAAA";
let run: Run;
const calls: { method: string; url: string; body?: { run?: object; token?: string } }[] = [];
let script: ((signal?: AbortSignal) => Response)[];

const enc = (text: string) => new TextEncoder().encode(text);
/** Luồng phát các sự kiện rồi kết thúc theo `end`: đóng êm, lỗi mạng, hay im lặng. */
const sse = (events: object[], end: "close" | "error" | "hang" = "close") => () => {
  let i = 0;
  return new Response(new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < events.length) return c.enqueue(enc(`data: ${JSON.stringify(events[i++])}\n\n`));
      if (end === "close") c.close();
      else if (end === "error") c.error(new TypeError("network lost"));
      else return new Promise<void>(() => {});
    },
  }), { headers: { "Content-Type": "text/event-stream" } });
};
const status = (code: number, error: string) => () => new Response(JSON.stringify({ error }), { status: code, headers: { "Content-Type": "application/json" } });
const offline = () => { throw new TypeError("Failed to fetch"); };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  calls.length = 0;
  const keys = await runBoxKeys(randomBytes(32));
  run = { id: ID, key: toBase64Url(keys.publicKey), userId: "u1", keys };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? "GET", url, ...(typeof init.body === "string" && { body: JSON.parse(init.body) }) });
    if (init.method === "DELETE") return new Response("{}");
    init.signal?.throwIfAborted();
    const next = script.length > 1 ? script.shift()! : script[0]!;
    return next(init.signal ?? undefined);
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Chạy askAi và tua nhanh mọi khoảng chờ. */
async function ask(opts: Partial<Run> & { signal?: AbortSignal; onLink?: (up: boolean) => void; onText?: (t: string) => void } = {}) {
  const { signal, onLink, onText, ...patch } = opts;
  const result = askAi(config, messages, { run: { ...run, ...patch }, ...(signal && { signal }), ...(onLink && { onLink }), ...(onText && { onText }) })
    .then((text) => ({ text }), (e: Error) => ({ error: e.message, name: e.name }));
  let settled = false;
  void result.then(() => { settled = true; });
  for (let i = 0; i < 400 && !settled; i++) await vi.advanceTimersByTimeAsync(1_000);
  return result;
}
const sent = () => calls.map((c) => `${c.method} ${c.url}`);
const GET = (from: number) => `GET /api/ai/runs/${ID}?from=${from}`, POST = "POST /api/ai", DELETE = `DELETE /api/ai/runs/${ID}`;

test("đứt hai kiểu rồi nối lại: đọc tiếp đúng chỗ, chỉ gửi yêu cầu một lần, xong thì báo server xóa", async () => {
  script = [sse([{ t: "Chào " }], "error"), offline, sse([{ t: "bạn" }]), sse([{ t: "!" }, { done: true }])];
  const link: boolean[] = [], seen: string[] = [];
  expect(await ask({ onLink: (up) => link.push(up), onText: (t) => seen.push(t) })).toEqual({ text: "Chào bạn!" });
  expect(sent()).toEqual([POST, GET(5), GET(5), GET(8), DELETE]);
  expect(link).toContain(false);
  expect(link.at(-1)).toBe(true);
  expect(seen.at(-1)).toBe("Chào bạn!");
  // Khóa công khai đi kèm yêu cầu; nối lại thì không gửi token hay CV thêm lần nào.
  expect(calls[0]!.body).toMatchObject({ token: config.token, run: { id: ID, key: run.key } });
  expect(calls.slice(1).every((c) => c.body === undefined)).toBe(true);
});

test("AI xong lúc máy đang tắt: nhận hộp, mở bằng khóa của mình", async () => {
  const box = await sealRun(run.keys.publicKey, "u1", ID, utf8("Thư hoàn chỉnh"));
  script = [sse([{ t: "Thư" }], "error"), sse([{ box }])];
  expect(await ask()).toEqual({ text: "Thư hoàn chỉnh" });
});

test("hộp của người khác, id khác hay bị sửa: báo lỗi, không bao giờ trả chữ dở", async () => {
  const good = await sealRun(run.keys.publicKey, "u1", ID, utf8("x"));
  const boxes = [
    await sealRun(run.keys.publicKey, "u2", ID, utf8("x")),
    await sealRun(run.keys.publicKey, "u1", "BBBBBBBBBBBBBBBBBBBBBB", utf8("x")),
    await sealRun((await runBoxKeys(randomBytes(32))).publicKey, "u1", ID, utf8("x")),
    good.slice(0, 100) + (good[100] === "A" ? "B" : "A") + good.slice(101),
  ];
  for (const box of boxes) {
    script = [sse([{ t: "dở" }], "error"), sse([{ box }])];
    expect(await ask()).toMatchObject({ error: "AI trả lời không dùng được.", name: "UserError" });
  }
});

test("server mất lượt (đang deploy): gửi lại đúng MỘT lần, rồi thôi", async () => {
  script = [sse([{ t: "a" }], "error"), status(404, "not_found"), sse([{ t: "b" }, { done: true }])];
  expect(await ask()).toEqual({ text: "b" }); // chữ dở của lượt cũ bị bỏ, không dính vào lượt mới
  expect(sent().filter((s) => s === POST)).toHaveLength(2);

  calls.length = 0;
  script = [sse([{ t: "a" }], "error"), status(404, "not_found"), sse([{ t: "a" }], "error"), status(404, "not_found")];
  expect(await ask()).toMatchObject({ error: "AI trả lời không dùng được." });
  expect(sent().filter((s) => s === POST)).toHaveLength(2);
});

test("mất mạng hẳn: thử có hạn rồi báo mất kết nối; `keep` thì không bảo server xóa", async () => {
  script = [sse([{ t: "a" }], "error"), offline];
  expect(await ask({ keep: true })).toMatchObject({ error: "Mất kết nối. Thử lại." });
  expect(calls.length).toBeLessThan(15);
  expect(sent()).not.toContain(DELETE);
});

test("đường chết mà trình duyệt không biết (iPhone vừa mở khóa): im 40 giây thì tự nối lại", async () => {
  script = [sse([{ t: "a" }], "hang"), sse([{ t: "b" }, { done: true }])];
  expect(await ask()).toEqual({ text: "ab" });
  expect(sent()).toEqual([POST, GET(1), DELETE]);
});

test("bấm Hủy: báo server dừng AI. Chỉ rời màn: lượt `keep` được để chạy tiếp, lượt thường thì dừng", async () => {
  for (const [reason, keep, told] of [[undefined, true, true], [LEFT, true, false], [LEFT, false, true]] as const) {
    calls.length = 0;
    script = [sse([{ t: "a" }], "hang")];
    const control = new AbortController();
    expect(await ask({ keep, signal: control.signal, onText: () => control.abort(reason) })).toMatchObject({ error: "Đã hủy." });
    expect(sent().includes(DELETE), `${String(reason)} ${keep}`).toBe(told);
  }
});

test("lỗi thật của AI hay của server: báo ngay, không thử lại", async () => {
  for (const [reply, text] of [
    [sse([{ error: "ai_auth" }]), "AI từ chối token. Kiểm tra token và quyền."],
    [status(429, "slow_down"), "Bạn gọi AI hơi nhanh. Chờ một chút."],
    [status(401, "unauthorized"), "Phiên đăng nhập đã hết. Đăng nhập lại."],
  ] as const) {
    calls.length = 0;
    script = [reply];
    expect(await ask()).toMatchObject({ error: text });
    expect(sent().filter((s) => s === POST)).toHaveLength(1);
  }
});

test("libsodium mở được hộp server niêm phong, kể cả chữ dài nhất; sai khóa thì ném", async () => {
  const long = "ệ".repeat(80_000);
  const box = await sealRun(run.keys.publicKey, "u1", ID, utf8(long));
  expect(new TextDecoder().decode(await openRun(run.keys, "u1", ID, box))).toBe(long);
  await expect(openRun(await runBoxKeys(randomBytes(32)), "u1", ID, box)).rejects.toThrow();
});
