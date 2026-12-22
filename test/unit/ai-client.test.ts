import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { askAi } from "../../src/client/ai";

const TOKEN = "sk-test-abc123";
const URL_ = "https://api.example-provider.com/v1";
const config = { url: URL_, token: TOKEN, model: "gpt-x" };
const messages = [{ role: "user" as const, content: "Xin chào" }];
const BROKEN = "AI trả lời không dùng được.";

const calls: [string, RequestInit][] = [];
let reply: () => Response | Promise<Response>;

const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const bytes = (text: string) => new TextEncoder().encode(text);
/** Luồng SSE cắt đúng theo các mảnh byte đã cho. */
const sse = (chunks: Uint8Array[], end: "close" | "error" | "hang" = "close") => () => {
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (i < chunks.length) return void c.enqueue(chunks[i++]!);
      if (end === "close") c.close();
      else if (end === "error") c.error(new TypeError(`network ${URL_} ${TOKEN}`));
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
};
const events = (...list: unknown[]) => list.map((e) => bytes(`data: ${JSON.stringify(e)}\n\n`));
const fail = async (opts?: Parameters<typeof askAi>[2]) => {
  const err = await askAi(config, messages, opts).then(
    () => { throw new Error("phải hỏng"); },
    (e: Error) => e,
  );
  expect(err.name).toBe("UserError");
  expect(err.cause).toBeUndefined();
  for (const secret of [TOKEN, "example-provider", "provider_said"]) expect(err.message).not.toContain(secret);
  return err.message;
};

beforeEach(() => {
  calls.length = 0;
  reply = json({ text: "ok" });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    init.signal?.throwIfAborted();
    return reply();
  });
});
afterEach(() => vi.unstubAllGlobals());

test("gửi POST /api/ai như api(): token chỉ trong body, luôn xin stream; nhận cả JSON thường", async () => {
  reply = json({ text: "Trả lời" });
  const seen: string[] = [];
  expect(await askAi(config, messages)).toBe("Trả lời");
  expect(await askAi(config, messages, { onText: (t) => seen.push(t) })).toBe("Trả lời");
  expect(seen).toEqual(["Trả lời"]);
  const [url, init] = calls[0]!;
  expect(url).toBe("/api/ai");
  expect(init.method).toBe("POST");
  expect(init.headers).toEqual({ "Content-Type": "application/json" });
  expect(init.credentials).toBeUndefined(); // mặc định same-origin, như api()
  expect(JSON.parse(init.body as string)).toEqual({ url: URL_, token: TOKEN, model: "gpt-x", messages, stream: true });
});

test("format đi kèm trong body", async () => {
  const format = { name: "x", schema: { type: "object" } };
  await askAi(config, messages, { format });
  expect(JSON.parse(calls[0]![1].body as string).format).toEqual(format);
});

test("SSE bị cắt ở mọi vị trí, kể cả giữa một ký tự nhiều byte", async () => {
  const whole = bytes(events({ t: "Chào bạn 👋 " }, { t: "Müller ạ" }, { done: true }).map((b) => new TextDecoder().decode(b)).join(""));
  for (let cut = 0; cut <= whole.length; cut++) {
    reply = sse([whole.slice(0, cut), whole.slice(cut)]);
    expect(await askAi(config, messages)).toBe("Chào bạn 👋 Müller ạ");
  }
  reply = sse(Array.from(whole, (b) => Uint8Array.of(b)));
  const seen: string[] = [];
  expect(await askAi(config, messages, { onText: (t) => seen.push(t) })).toBe("Chào bạn 👋 Müller ạ");
  expect(seen.at(-1)).toBe("Chào bạn 👋 Müller ạ");
});

test("xem trước tối đa một lần mỗi 100 ms, chữ cuối luôn được đưa ra", async () => {
  let now = 1_000;
  const clock = vi.spyOn(Date, "now").mockImplementation(() => now);
  const parts = ["a", "b", "c", "d", "e"].map((t) => events({ t })[0]!);
  let at = 0;
  // Mỗi mảnh mạng cách nhau 40 ms.
  reply = () =>
    new Response(new ReadableStream<Uint8Array>({
      pull(c) {
        now += 40;
        c.enqueue(at < parts.length ? parts[at++]! : events({ done: true })[0]!);
      },
    }, { highWaterMark: 0 }), { headers: { "Content-Type": "text/event-stream" } });
  const seen: string[] = [];
  expect(await askAi(config, messages, { onText: (t) => seen.push(t) })).toBe("abcde");
  expect(seen).toEqual(["a", "abcd", "abcde"]);
  clock.mockRestore();
});

test("\\r\\n, dòng chú thích và onText ném lỗi không làm hỏng kết quả", async () => {
  reply = sse([bytes(': giữ kết nối\r\n\r\ndata: {"t":"a"}\r\n\r\ndata: {"done":true}\r\n\r\n')]);
  expect(await askAi(config, messages, { onText: () => { throw new Error("vẽ hỏng"); } })).toBe("a");
});

test("luồng hết mà không có done/error là lỗi, không trả chữ dở", async () => {
  reply = sse(events({ t: "một nửa" }));
  expect(await fail()).toBe(BROKEN);
  reply = sse([bytes('data: {"t":"a"}\n\ndata: {"done":true}')]); // thiếu xuống dòng cuối: sự kiện chưa trọn
  expect(await fail()).toBe(BROKEN);
});

test.each([
  ["ai_failed", BROKEN],
  ["ai_too_big", BROKEN],
  ["ai_timeout", "AI trả lời quá lâu."],
  ["provider_said sk-test-abc123", "Không gọi được AI. Thử lại nhé."],
])("sự kiện error %s -> câu cố định", async (code, text) => {
  reply = sse(events({ t: "a" }, { error: code }));
  expect(await fail()).toBe(text);
});

test("dòng data rác là lỗi; mạng đứt giữa chừng là lỗi mạng", async () => {
  for (const line of ["data: provider_said\n\n", 'data: {"x":1}\n\n', "data: null\n\n", 'data: {"t":5}\n\n']) {
    reply = sse([bytes(line), ...events({ done: true })]);
    expect(await fail()).toBe(BROKEN);
  }
  reply = sse(events({ t: "a" }), "error");
  expect(await fail()).toBe("Không kết nối được. Kiểm tra mạng rồi thử lại.");
});

test("chữ gộp và một dòng không xuống dòng đều có trần", async () => {
  const piece = "a".repeat(100_000);
  reply = sse(events({ t: piece }, { t: piece }, { t: piece }, { done: true }));
  expect(await fail()).toBe(BROKEN);
  reply = sse(Array.from({ length: 30 }, () => bytes(piece)), "hang");
  expect(await fail()).toBe(BROKEN);
  reply = json({ text: "a".repeat(300_000) });
  expect(await fail()).toBe(BROKEN);
});

test("hủy trước khi gọi và giữa chừng đều ra 'Đã hủy.'", async () => {
  const before = new AbortController();
  before.abort();
  expect(await fail({ signal: before.signal })).toBe("Đã hủy.");

  const during = new AbortController();
  reply = sse(events({ t: "a" }), "hang");
  expect(await fail({ signal: during.signal, onText: () => during.abort() })).toBe("Đã hủy.");
  expect(calls.at(-1)![1].signal).toBe(during.signal);
});

test.each([
  [502, "ai_auth", "AI từ chối token này. Kiểm tra token và quyền của nó."],
  [502, "ai_busy", "AI đang bận hoặc hết hạn mức. Thử lại sau."],
  [504, "ai_timeout", "AI trả lời quá lâu."],
  [502, "ai_too_big", BROKEN],
  [502, "ai_failed", BROKEN],
  [400, "invalid_url", "Địa chỉ AI chưa đúng. Cần dạng https://… do nhà cung cấp cho. Chỉ dán địa chỉ gốc, ví dụ https://api.openai.com/v1."],
  [429, "slow_down", "Bạn gọi AI hơi nhanh. Chờ một chút."],
  [413, "too_large", "Nội dung gửi AI quá dài. Rút gọn CV hoặc câu trả lời rồi thử lại."],
  [400, "invalid", "Yêu cầu tới AI không hợp lệ."],
  [500, "provider_said sk-test-abc123", "Không gọi được AI. Thử lại nhé."],
  [500, "toString", "Không gọi được AI. Thử lại nhé."],
])("%i %s -> câu Việt đúng, không lộ token/URL", async (status, code, text) => {
  reply = json({ error: code }, status);
  expect(await fail()).toBe(text);
});

test("lỗi không phải JSON, lỗi mạng, và 200 không có text", async () => {
  reply = () => new Response(`provider_said ${TOKEN}`, { status: 502 });
  expect(await fail()).toBe("Không gọi được AI. Thử lại nhé.");
  reply = () => { throw new TypeError(`Failed to fetch ${URL_} ${TOKEN}`); };
  expect(await fail()).toBe("Không kết nối được. Kiểm tra mạng rồi thử lại.");
  for (const body of [{}, { text: 5 }, null, "x"]) {
    reply = json(body);
    expect(await fail()).toBe(BROKEN);
  }
});
