import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AI_MAX_CONTENT, AI_MAX_MESSAGES, AI_MAX_TOTAL } from "../jobs/limits";
import type { Message } from "../jobs/prompts";
import { AiStreamError, failureOf, readText } from "./aiStream";
import { readCapped } from "./capped";
import { validBoxKey } from "./boxKey";
import { isObject, matches, PATTERN, readBody } from "./input";
import { aiLimit, runLimit } from "./security";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

export type AiError = "ai_auth" | "ai_busy" | "ai_failed" | "ai_timeout" | "ai_too_big" | "invalid_url";

const MAX_URL = 500;
const MAX_REPLY = 256 * 1024;
const TIMEOUT_MS = 60_000;
const MAX_TOKENS_LIMIT = 8_000;
const IDLE_MS = 90_000;
const TOTAL_MS = 240_000;
// OpenAI bỏ `max_tokens` ở model mới, và trần mới tính cả token suy luận nên trần nhỏ sẽ ra câu trả lời rỗng.
const OPENAI_HOST = "api.openai.com";
const OPENAI_MAX_COMPLETION = 8_000;
const MAX_SCHEMA = 8_000;
// Trần thân của route: AI_MAX_TOTAL ký tự, tệ nhất 6 byte mỗi ký tự khi thành JSON (\uXXXX) = 360.000 byte, cộng khuôn
// 8.000 ký tự (3 byte mỗi ký tự), url, token, model và khung. Nhỏ hơn thì chặn nhầm lời nhắn do chính app dựng.
const MAX_BODY = 400 * 1024;
const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

/**
 * URL do người dùng tự nhập nên không thể liệt kê hết nơi được phép như `isAllowedPushEndpoint`. Ở đây là danh sách
 * chặn: kẻ xấu muốn server của ta gọi vào mạng nội bộ hay chính app (SSRF), nên chặn mọi dạng địa chỉ trỏ vào đó.
 *
 * Kiểm chuỗi THÔ trước khi `new URL`: trình phân tích tự gộp `%2e%2e` thành `..` rồi bỏ đi, tự sửa `\` thành `/`,
 * tự xóa tab và xuống dòng. Nếu chỉ nhìn kết quả đã phân tích thì không thấy người gửi đã cố lách.
 *
 * Giới hạn: một tên miền thật (ví dụ `evil.example`) vẫn có thể trỏ DNS về địa chỉ nội bộ; kiểm chuỗi không chặn được
 * chuyện đó. Cloudflare Workers không đi vào mạng riêng, nhưng đó là lớp thứ hai, không phải lớp này.
 */
export function isAllowedAiUrl(value: string, ownHost: string): boolean {
  if (typeof value !== "string" || value.length > MAX_URL) return false;
  // Chỉ nhận ký tự ASCII nhìn thấy được (không khoảng trắng, không ký tự điều khiển), và không %, \, ?, #, "..".
  if (/[^\x21-\x7E]|[%\\?#]/.test(value) || value.includes("..")) return false;
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return false;
  if (url.search !== "" || url.hash !== "" || !/^\/[\w./-]*$/.test(url.pathname)) return false;

  // `new URL` đã đổi `2130706433`, `0x7f.0.0.1` thành `127.0.0.1` và đặt IPv6 trong ngoặc vuông.
  const host = normalise(url.hostname);
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return false;
  // Phải có dấu chấm và đuôi là chữ (TLD không bao giờ là số): chặn `intranet`, `localhost`, mọi dạng số còn sót.
  if (!/\.([a-z]{2,63}|xn--[a-z\d-]{1,59})$/.test(host)) return false;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false;
  return host !== normalise(ownHost);
}

const normalise = (host: string) => host.toLowerCase().replace(/\.$/, "");

export type AiFormat = { name: string; schema: Record<string, unknown> };
export type AiInput = { url: string; token: string; model: string; messages: Message[]; maxTokens?: number; format?: AiFormat };

/**
 * Gửi tới nhà cung cấp. Chỉ gọi sau khi `isAllowedAiUrl` đã nhận URL.
 *
 * Trả 400 thì lùi dần: (khuôn, stream) → (khuôn, không stream) → (không khuôn, không stream), bỏ nấc trùng khi vốn không xin
 * khuôn hay stream. Vì sao stream bỏ trước: OpenAI trả 400 cho `stream` với tổ chức chưa xác minh (một số model), mà khuôn thì
 * vẫn dùng được. Mọi nấc chung một `signal`, tức là chung một hạn tổng. `waiting` (hẹn giờ im lặng) chỉ bọc lượt có stream:
 * lượt không stream chỉ có header khi AI viết xong, nên im lặng lâu là bình thường.
 */
async function postChat(input: AiInput, send: typeof fetch, signal: AbortSignal, stream: boolean, waiting = (p: Promise<Response>) => p): Promise<Response> {
  const url = new URL(input.url);
  const capped = Number.isInteger(input.maxTokens) && input.maxTokens! >= 1 && input.maxTokens! <= MAX_TOKENS_LIMIT;
  const post = (format: AiFormat | undefined, streaming: boolean) => {
    signal.throwIfAborted();
    const pending = send(`${url.origin}${url.pathname.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      // Không theo chuyển hướng: URL đã kiểm có thể chuyển tiếp sang 169.254.169.254, vượt mọi kiểm tra ở trên.
      redirect: "manual",
      signal,
      headers: { Authorization: `Bearer ${input.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        ...(capped && (normalise(url.hostname) === OPENAI_HOST ? { max_completion_tokens: OPENAI_MAX_COMPLETION } : { max_tokens: input.maxTokens })),
        ...(format && { response_format: { type: "json_schema", json_schema: { name: format.name, strict: true, schema: format.schema } } }),
        ...(streaming && { stream: true }),
      }),
    });
    return streaming ? waiting(pending) : pending;
  };
  let res = await post(input.format, stream);
  const fallbacks: [AiFormat | undefined, boolean][] = [];
  if (stream) fallbacks.push([input.format, false]);
  if (input.format) fallbacks.push([undefined, false]);
  for (const [format, streaming] of fallbacks) {
    if (res.status !== 400) break;
    await res.body?.cancel().catch(() => {});
    res = await post(format, streaming);
  }
  return res;
}

/** Phân loại câu trả lời không phải 2xx. Bỏ thân lỗi, không đọc. 3xx cũng rơi vào đây, vì `ok` chỉ đúng với 2xx. */
async function refused(res: Response): Promise<AiError> {
  await res.body?.cancel().catch(() => {});
  if (res.status === 401 || res.status === 403) return "ai_auth";
  return res.status === 429 ? "ai_busy" : "ai_failed";
}

/**
 * Gọi một lượt chat-completions tới AI của người dùng. Không ghi, không log, không lưu gì.
 * Lỗi của nhà cung cấp chỉ được phân loại: thân lỗi có thể chép lại token hay CV, nên không bao giờ đọc nó ra ngoài.
 *
 * `ownHost`: host của chính app (lấy từ request). Hàm tự kiểm URL bằng `isAllowedAiUrl` trước khi gọi ra ngoài,
 * để không nơi nào gọi được nó mà quên kiểm: hàm được export, và chỉ cần một route quên là SSRF quay lại.
 *
 * `maxTokens` (tùy chọn) chặn độ dài câu AI trả lời, và chỉ đường Tự động đặt nó. Vì sao: ở Tự động không có người nhìn câu trả lời, mà tin do
 * người lạ viết. Một tin "lặp lại văn bản này 500 lần" khiến AI sinh câu trả lời dài tới 256 KB và người dùng trả tiền cho nó, mỗi ngày.
 * `POST /api/ai` KHÔNG truyền nó (người dùng tự gọi, tự thấy, và không thể đoán trần hợp lý cho mọi việc): thân gửi đi giữ đúng như cũ.
 * Giá trị không phải số nguyên 1 đến 8.000 thì bị bỏ, không gửi (một trần vô nghĩa còn tệ hơn không có).
 * Riêng `api.openai.com` nhận `max_completion_tokens` = 8.000 thay cho `max_tokens`.
 */
export async function callAi(
  input: AiInput,
  ownHost: string,
  send: typeof fetch = fetch,
): Promise<{ text: string } | { error: AiError }> {
  if (!isAllowedAiUrl(input.url, ownHost)) return { error: "invalid_url" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = await postChat(input, send, signal, false);
    if (!res.ok) return { error: await refused(res) };
    const raw = await readCapped(res.body, MAX_REPLY, signal);
    if (raw === "too_big") return { error: "ai_too_big" };
    const choice = (JSON.parse(raw) as { choices?: Parameters<typeof failureOf>[0][] })?.choices?.[0];
    // Câu trả lời cụt hay bị từ chối không phải câu trả lời: nói đúng lỗi, đừng để bộ đọc JSON đoán.
    const bad = failureOf(choice, choice?.message?.refusal);
    if (bad) return { error: bad };
    const content = choice?.message?.content;
    return typeof content === "string" ? { text: content } : { error: "ai_failed" };
  } catch (error) {
    // Không log `error`: thông báo lỗi có thể chứa địa chỉ, token hay một phần thân trả lời.
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) return { error: "ai_timeout" };
    return { error: "ai_failed" };
  }
}

type StreamOptions = { idleMs?: number; totalMs?: number; signal?: AbortSignal };
/** Một bước của câu trả lời đang tới; `done` hay `error` là bước cuối. */
export type AiStep = { t: string } | { done: true } | { error: AiError };
export type AiPieces = { next: () => Promise<AiStep>; cancel: () => void };

/**
 * Như `callAi` nhưng trả chữ dần dần. Lỗi xảy ra trước khi có chữ thì trả `{ error }`. Không ghi, không log.
 * Dùng chung cho hai đường: chuyển thẳng cho máy đang chờ (`streamAi`) và giữ hộ (`AiRunDO`).
 *
 * Hai hẹn giờ: `idleMs` là bên AI im lặng (chỉ đếm lúc đang chờ họ), `totalMs` là cả lượt. `signal` là người gọi hủy.
 * Cả ba đều hủy lệnh gọi ra ngoài.
 */
export async function readAi(
  input: AiInput,
  ownHost: string,
  send: typeof fetch = fetch,
  { idleMs = IDLE_MS, totalMs = TOTAL_MS, signal: client }: StreamOptions = {},
): Promise<AiPieces | { error: AiError }> {
  if (!isAllowedAiUrl(input.url, ownHost)) return { error: "invalid_url" };

  const abort = new AbortController();
  const timeout = () => abort.abort(new DOMException("timeout", "TimeoutError"));
  const total = setTimeout(timeout, totalMs);
  const gone = () => abort.abort();
  if (client?.aborted) gone();
  else client?.addEventListener("abort", gone, { once: true });
  const waiting = async <T>(pending: Promise<T>): Promise<T> => {
    const idle = setTimeout(timeout, idleMs);
    try {
      return await pending;
    } finally {
      clearTimeout(idle);
    }
  };
  const finish = () => {
    clearTimeout(total);
    client?.removeEventListener("abort", gone);
  };
  // Không đọc `error.message`: nó có thể chứa token hay một phần thân trả lời.
  const classify = (error: unknown) => {
    if (abort.signal.reason?.name === "TimeoutError" || (error instanceof Error && error.name === "TimeoutError")) return "ai_timeout";
    return error instanceof AiStreamError ? error.code : "ai_failed";
  };

  let pieces: AsyncGenerator<string, void>;
  let first: IteratorResult<string, void> | null;
  try {
    const res = await postChat(input, send, abort.signal, true, waiting);
    if (!res.ok) {
      finish();
      return { error: await refused(res) };
    }
    pieces = readText(res, abort.signal, waiting);
    first = await pieces.next();
  } catch (error) {
    finish();
    return { error: classify(error) };
  }

  return {
    async next() {
      try {
        const step = first ?? (await pieces.next());
        first = null;
        if (!step.done) return { t: step.value };
        finish();
        return { done: true };
      } catch (error) {
        finish();
        return { error: classify(error) };
      }
    },
    // Hủy tín hiệu thì reader bên trong bị hủy, lệnh `read()` đang chờ trả về ngay.
    cancel() {
      finish();
      abort.abort();
      void pieces.return().catch(() => {});
    },
  };
}

const encoder = new TextEncoder();
/** Một sự kiện SSE của ta. */
export const event = (value: object) => encoder.encode(`data: ${JSON.stringify(value)}\n\n`);

/** `readAi` gói thành các sự kiện `data: {...}` cho máy đang chờ. Máy ngắt thì hủy luôn lệnh gọi ra ngoài. */
export async function streamAi(
  input: AiInput,
  ownHost: string,
  send: typeof fetch = fetch,
  options: StreamOptions = {},
): Promise<{ body: ReadableStream<Uint8Array> } | { error: AiError }> {
  const ai = await readAi(input, ownHost, send, options);
  if ("error" in ai) return ai;
  let cancelled = false;
  return {
    body: new ReadableStream<Uint8Array>({
      async pull(controller) {
        const step = await ai.next();
        if (cancelled) return;
        controller.enqueue(event(step));
        if (!("t" in step)) controller.close();
      },
      cancel() {
        cancelled = true;
        ai.cancel();
      },
    }),
  };
}

const ROLES = new Set(["system", "user", "assistant"]);

/** Chỉ giữ `role` và `content`: trường lạ (tool_calls, name...) không được chuyển đi. */
function parseMessages(value: unknown): Message[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > AI_MAX_MESSAGES) return null;
  const out: Message[] = [];
  let total = 0;
  for (const m of value) {
    if (!isObject(m) || typeof m.role !== "string" || !ROLES.has(m.role) || typeof m.content !== "string") return null;
    if (m.content.length > AI_MAX_CONTENT) return null;
    total += m.content.length;
    out.push({ role: m.role as Message["role"], content: m.content });
  }
  return total <= AI_MAX_TOTAL ? out : null;
}

/** `undefined`: không xin khuôn. `null`: gửi sai. Chỉ giữ `name` và `schema`; `strict` do ta đặt. */
function parseFormat(value: unknown): AiFormat | null | undefined {
  if (value === undefined) return undefined;
  if (!isObject(value) || !matches(value.name, /^[\w-]{1,64}$/) || !isObject(value.schema)) return null;
  return JSON.stringify(value.schema).length <= MAX_SCHEMA ? { name: value.name, schema: value.schema } : null;
}

/** `run`: máy muốn server giữ hộ lượt này. `undefined`: không xin. `null`: gửi sai. Khóa phải niêm phong được thật (từ chối điểm bậc thấp). */
async function parseRun(value: unknown, userId: string): Promise<{ id: string; key: string } | null | undefined> {
  if (value === undefined) return undefined;
  if (!isObject(value) || !matches(value.id, PATTERN.runId) || !(await validBoxKey(value.key, userId))) return null;
  return { id: value.id, key: value.key as string };
}

const runsOf = (c: Context<AppEnv>) => c.env.AI_RUNS.getByName(c.get("userId"));

export const ai = new Hono<AppEnv>()
  // Hạn mức theo người dùng nên phải sau `requireUser`, và chạy trước mọi lệnh gọi ra ngoài.
  .use("/ai", requireUser, aiLimit, bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: "too_large" }, 413) }))
  .use("/ai/runs/*", requireUser, runLimit)
  .post("/ai", async (c) => {
    const { url, token, model, messages: rawMessages, format: rawFormat, stream, run: rawRun } = await readBody(c);
    const messages = parseMessages(rawMessages);
    const format = parseFormat(rawFormat);
    if (typeof url !== "string" || !matches(token, /^[\x21-\x7E]{8,512}$/) || !matches(model, /^[\w.:\/-]{1,100}$/) || !messages || format === null) {
      return c.json({ error: "invalid" }, 400);
    }
    const userId = c.get("userId");
    const run = await parseRun(rawRun, userId);
    if (run === null) return c.json({ error: "invalid" }, 400);
    const input = { url, token, model, messages, format };
    const host = new URL(c.req.url).hostname;
    if (run) {
      // Kiểm URL ở đây chỉ để trả 400 ngay; `readAi` trong Durable Object vẫn tự kiểm lại.
      if (!isAllowedAiUrl(url, host)) return c.json({ error: "invalid_url" }, 400);
      const res = await runsOf(c).open(userId, run.id, 0, { input, ownHost: host, key: run.key });
      if (res.status !== 429 || (await res.clone().json<{ error?: string }>()).error !== "hold_full") return relay(res);
      // Hết phần giữ hộ của hôm nay: vẫn phục vụ, nhưng chuyển tiếp thẳng như trước (đứt là mất lượt này), không tốn Durable Object.
    }
    // callAi và streamAi tự kiểm URL (isAllowedAiUrl) trước khi gọi ra ngoài; URL bị chặn thì trả 400 invalid_url.
    const result = stream === true ? await streamAi(input, host, fetch, { signal: c.req.raw.signal }) : await callAi(input, host);
    if ("body" in result) return c.body(result.body, 200, { "Content-Type": "text/event-stream; charset=utf-8" });
    if ("text" in result) return c.json({ text: result.text });
    if (result.error === "invalid_url") return c.json({ error: result.error }, 400);
    return c.json({ error: result.error }, result.error === "ai_timeout" ? 504 : 502);
  })

  /** Nối lại một lượt đang giữ hộ, từ ký tự thứ `from`. Không bao giờ tự gọi AI: lượt không còn thì 404, máy tự gửi lại yêu cầu. */
  .get("/ai/runs/:id", async (c) => {
    const id = c.req.param("id"), from = c.req.query("from") ?? "0";
    if (!matches(id, PATTERN.runId) || !/^\d{1,6}$/.test(from)) return c.json({ error: "invalid" }, 400);
    return relay(await runsOf(c).open(c.get("userId"), id, Number(from)));
  })

  /** Hủy lượt đang chạy, hoặc báo đã nhận kết quả. Cả hai đều xóa mọi thứ server còn giữ. Không có gì để xóa cũng 200. */
  .delete("/ai/runs/:id", async (c) => {
    const id = c.req.param("id");
    if (!matches(id, PATTERN.runId)) return c.json({ error: "invalid" }, 400);
    await runsOf(c).end(id);
    return c.json({ ok: true });
  });

/** Dựng lại Response: header của câu trả lời từ Durable Object không sửa được, mà `apiHeaders` cần thêm header. */
const relay = (res: Response) => new Response(res.body, { status: res.status, headers: res.headers });
