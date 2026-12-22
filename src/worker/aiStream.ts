import { readCapped } from "./capped";

/**
 * Đọc câu trả lời đang chảy về của nhà cung cấp AI và chỉ lấy ra CHỮ. Server không chuyển thẳng luồng: chuyển thẳng thì
 * người đăng nhập trỏ URL tới trang bất kỳ và đọc được nguyên thân, tức là một proxy mở.
 */

export type StreamError = "ai_failed" | "ai_timeout" | "ai_too_big";

/** Lỗi chỉ mang mã cố định: không có chỗ nào để thân trả lời, token hay địa chỉ đi theo. */
export class AiStreamError extends Error {
  constructor(readonly code: StreamError) {
    super(code);
  }
}

const MAX_RAW = 4 * 1024 * 1024;
const MAX_TEXT = 256 * 1024;
const MAX_LINE = 64 * 1024;
const NEWLINE = 10;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Choice = { delta?: { content?: unknown; refusal?: unknown }; message?: { content?: unknown; refusal?: unknown }; finish_reason?: unknown };

/** Lỗi (nếu có) mà một `choice` báo: bị cắt vì hết độ dài, bị lọc, hay AI từ chối. */
export function failureOf(choice: Choice | undefined, refusal: unknown): StreamError | null {
  if (choice?.finish_reason === "length") return "ai_too_big";
  if (choice?.finish_reason === "content_filter" || (typeof refusal === "string" && refusal !== "")) return "ai_failed";
  return null;
}

/**
 * Nhả từng đoạn chữ. Kết thúc êm nghĩa là AI đã trả lời xong; mọi kiểu kết thúc khác đều ném.
 * `signal` hủy thì reader bị hủy, nên lệnh `read()` đang chờ trả về ngay. `waiting` bật hẹn giờ im lặng quanh mỗi lần chờ.
 */
export async function* readText(res: Response, signal: AbortSignal, waiting: <T>(p: Promise<T>) => Promise<T>): AsyncGenerator<string, void> {
  // Bên AI bỏ qua `stream` và trả một cục JSON.
  if (!res.headers.get("Content-Type")?.toLowerCase().includes("text/event-stream")) {
    const raw = await waiting(readCapped(res.body, MAX_TEXT, signal));
    if (raw === "too_big") throw new AiStreamError("ai_too_big");
    const choice = (JSON.parse(raw) as { choices?: Choice[] })?.choices?.[0];
    const bad = failureOf(choice, choice?.message?.refusal);
    if (bad) throw new AiStreamError(bad);
    const content = choice?.message?.content;
    if (typeof content !== "string") throw new AiStreamError("ai_failed");
    yield content;
    return;
  }

  if (!res.body) throw new AiStreamError("ai_failed");
  const reader = res.body.getReader();
  const stop = () => void reader.cancel().catch(() => {});
  if (signal.aborted) stop();
  else signal.addEventListener("abort", stop, { once: true });
  // Dòng đang dở được giữ thành các mảnh và chỉ ghép một lần khi gặp xuống dòng: không quét lại, hợp với trần 10 ms CPU.
  let parts: Uint8Array[] = [], partSize = 0, raw = 0, textSize = 0;
  try {
    for (;;) {
      const { done, value } = await waiting(reader.read());
      if (signal.aborted) throw signal.reason;
      if (done) throw new AiStreamError("ai_failed"); // đứt trước khi có finish_reason hay [DONE]
      raw += value.byteLength;
      if (raw > MAX_RAW) throw new AiStreamError("ai_too_big");

      // Gom chữ của mọi dòng trong một lần đọc thành một sự kiện.
      let text = "", end: "done" | StreamError | null = null;
      for (let start = 0; start < value.length && !end; ) {
        const at = value.indexOf(NEWLINE, start);
        const piece = value.subarray(start, at < 0 ? value.length : at);
        start = at < 0 ? value.length : at + 1;
        partSize += piece.length;
        if (partSize > MAX_LINE) { end = "ai_too_big"; break; }
        parts.push(piece);
        if (at < 0) break;
        const line = decoder.decode(parts.length === 1 ? piece : join(parts, partSize)).trimEnd();
        parts = [];
        partSize = 0;
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "") continue;
        if (payload === "[DONE]") { end = "done"; break; }
        const event = parse(payload);
        if (!event || event.error) { end = "ai_failed"; break; }
        const choice = event.choices?.[0];
        const content = choice?.delta?.content;
        if (typeof content === "string" && content !== "") {
          textSize += encoder.encode(content).length;
          if (textSize > MAX_TEXT) { end = "ai_too_big"; break; }
          text += content;
        }
        end = failureOf(choice, choice?.delta?.refusal) ?? (typeof choice?.finish_reason === "string" && choice.finish_reason ? "done" : null);
      }
      if (text) yield text;
      if (end === "done") return;
      if (end) throw new AiStreamError(end);
    }
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
}

function parse(payload: string): { error?: unknown; choices?: Choice[] } | null {
  try {
    const value: unknown = JSON.parse(payload);
    return typeof value === "object" ? (value as { choices?: Choice[] }) : null;
  } catch {
    return null;
  }
}

function join(parts: Uint8Array[], size: number): Uint8Array {
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}
