import { Hono } from "hono";
import { AI_MAX_CONTENT, AI_MAX_MESSAGES, AI_MAX_TOTAL } from "../jobs/limits";
import type { Message } from "../jobs/prompts";
import { readCapped } from "./capped";
import { isObject, matches, readBody } from "./input";
import { aiLimit } from "./security";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

type AiError = "ai_auth" | "ai_busy" | "ai_failed" | "ai_timeout" | "ai_too_big" | "invalid_url";

const MAX_URL = 500;
const MAX_REPLY = 256 * 1024;
const TIMEOUT_MS = 60_000;
const MAX_TOKENS_LIMIT = 8_000;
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
 */
export async function callAi(
  input: { url: string; token: string; model: string; messages: Message[]; maxTokens?: number },
  ownHost: string,
  send: typeof fetch = fetch,
): Promise<{ text: string } | { error: AiError }> {
  if (!isAllowedAiUrl(input.url, ownHost)) return { error: "invalid_url" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const url = new URL(input.url);
    const res = await send(`${url.origin}${url.pathname.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      // Không theo chuyển hướng: URL đã kiểm có thể chuyển tiếp sang 169.254.169.254, vượt mọi kiểm tra ở trên.
      redirect: "manual",
      signal,
      headers: { Authorization: `Bearer ${input.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        ...(Number.isInteger(input.maxTokens) && input.maxTokens! >= 1 && input.maxTokens! <= MAX_TOKENS_LIMIT ? { max_tokens: input.maxTokens } : {}),
      }),
    });
    if (!res.ok) {
      // Bỏ thân lỗi, không đọc. 3xx cũng rơi vào đây, vì `ok` chỉ đúng với 2xx.
      await res.body?.cancel().catch(() => {});
      if (res.status === 401 || res.status === 403) return { error: "ai_auth" };
      if (res.status === 429) return { error: "ai_busy" };
      return { error: "ai_failed" };
    }
    const raw = await readCapped(res.body, MAX_REPLY, signal);
    if (raw === "too_big") return { error: "ai_too_big" };
    const content: unknown = (JSON.parse(raw) as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
    return typeof content === "string" ? { text: content } : { error: "ai_failed" };
  } catch (error) {
    // Không log `error`: thông báo lỗi có thể chứa địa chỉ, token hay một phần thân trả lời.
    if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) return { error: "ai_timeout" };
    return { error: "ai_failed" };
  }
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

export const ai = new Hono<AppEnv>()
  // Hạn mức theo người dùng nên phải sau `requireUser`, và chạy trước mọi lệnh gọi ra ngoài.
  .use("/ai", requireUser, aiLimit)
  .post("/ai", async (c) => {
    const { url, token, model, messages: rawMessages } = await readBody(c);
    const messages = parseMessages(rawMessages);
    if (typeof url !== "string" || !matches(token, /^[\x21-\x7E]{8,512}$/) || !matches(model, /^[\w.:\/-]{1,100}$/) || !messages) {
      return c.json({ error: "invalid" }, 400);
    }
    // callAi tự kiểm URL (isAllowedAiUrl) trước khi gọi ra ngoài; URL bị chặn thì trả 400 invalid_url.
    const result = await callAi({ url, token, model, messages }, new URL(c.req.url).hostname);
    if ("text" in result) return c.json({ text: result.text });
    if (result.error === "invalid_url") return c.json({ error: result.error }, 400);
    return c.json({ error: result.error }, result.error === "ai_timeout" ? 504 : 502);
  });
