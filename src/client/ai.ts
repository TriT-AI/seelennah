import type { Message } from "../jobs/prompts";
import { userError } from "./errors";
import type { AiConfig } from "./jobs";

const UNUSABLE = "AI trả lời không dùng được.";

/** Mã lỗi của server -> câu tiếng Việt. Câu cố định: không bao giờ ghép token, URL hay thân lỗi vào. */
const TEXT: Record<string, string> = {
  ai_auth: "AI từ chối token này. Kiểm tra token và quyền của nó.",
  ai_busy: "AI đang bận hoặc hết hạn mức. Thử lại sau.",
  ai_timeout: "AI trả lời quá lâu.",
  ai_too_big: UNUSABLE,
  ai_failed: UNUSABLE,
  invalid_url: "Địa chỉ AI chưa đúng. Cần dạng https://… do nhà cung cấp cho. Chỉ dán địa chỉ gốc, ví dụ https://api.openai.com/v1.",
  slow_down: "Bạn gọi AI hơi nhanh. Chờ một chút.",
  too_large: "Nội dung gửi AI quá dài. Rút gọn CV hoặc câu trả lời rồi thử lại.",
  invalid: "Yêu cầu tới AI không hợp lệ.",
};

const OFFLINE = "Không kết nối được. Kiểm tra mạng rồi thử lại.";
const CANCELLED = "Đã hủy.";
/** Trần chữ gộp (khớp trần của server) và trần một dòng SSE (JSON thoát ký tự làm dòng dài hơn chữ). */
const MAX_TEXT = 256 * 1024;
const MAX_LINE = 2 * 1024 * 1024;
/** Bản xem trước quét lại TOÀN BỘ chữ mỗi lần vẽ: vẽ theo mỗi mảnh thì thành O(n²). */
const PREVIEW_MS = 100;

export type AskOptions = {
  /** Khuôn JSON strict (xem src/jobs/schemas.ts). */
  format?: { name: string; schema: object };
  /** Toàn bộ chữ đã có, tối đa một lần mỗi 100 ms (chữ cuối luôn được gọi). CHỈ để xem trước: chữ dở, chưa qua bộ kiểm nào. */
  onText?: (textSoFar: string) => void;
  signal?: AbortSignal;
};

const failed = (code: unknown) =>
  userError(typeof code === "string" && Object.hasOwn(TEXT, code) ? TEXT[code]! : "Không gọi được AI. Thử lại nhé.");

// Lỗi vẽ bản xem trước không được làm mất câu trả lời đã trả tiền.
const show = (onText: AskOptions["onText"], text: string) => {
  try {
    onText?.(text);
  } catch {
    // bỏ qua
  }
};

/** Đọc luồng `data: {...}`. Chỉ trả chữ khi thấy `done`; hết luồng trước đó là hỏng, không bao giờ dùng chữ dở. */
async function readStream(body: ReadableStream<Uint8Array>, { onText, signal }: AskOptions): Promise<string> {
  const reader = body.getReader();
  const stop = () => void reader.cancel().catch(() => {});
  signal?.addEventListener("abort", stop);
  try {
    const decoder = new TextDecoder(); // stream: true giữ nửa ký tự nhiều byte cho mảnh sau
    let buffer = "", text = "";
    let shownAt = -Infinity, shownLength = 0;
    const preview = (final: boolean) => {
      const now = Date.now();
      if (text.length === shownLength || (!final && now - shownAt < PREVIEW_MS)) return;
      shownAt = now;
      shownLength = text.length;
      show(onText, text);
    };
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) throw userError(UNUSABLE);
      let from = 0, scan = buffer.length;
      buffer += decoder.decode(value, { stream: true });
      for (let end; (end = buffer.indexOf("\n", scan)) >= 0; from = scan = end + 1) {
        const line = buffer.slice(from, end).replace(/\r$/, "");
        if (!line.startsWith("data:")) continue; // dòng trống giữa các sự kiện, dòng chú thích
        let event: { t?: unknown; done?: unknown; error?: unknown } | null = null;
        try {
          event = JSON.parse(line.slice(5));
        } catch {
          // dòng rác: xử lý ở dưới
        }
        if (typeof event?.t === "string") {
          text += event.t;
          if (text.length > MAX_TEXT) throw userError(UNUSABLE);
        } else if (event?.done === true) {
          preview(true);
          return text;
        } else if (typeof event?.error === "string") throw failed(event.error);
        else throw userError(UNUSABLE);
      }
      buffer = buffer.slice(from);
      if (buffer.length > MAX_LINE) throw userError(UNUSABLE);
      preview(false);
    }
  } finally {
    signal?.removeEventListener("abort", stop);
    stop();
  }
}

/**
 * Gọi AI của người dùng qua server chuyển tiếp. Token đi trong body, không nằm ở URL hay header.
 * Luôn xin `stream`; server cũ hay câu trả lời JSON thường `{text}` vẫn nhận.
 *
 * Lỗi nào cũng thành userError với câu có sẵn ở trên. Cố ý không đính kèm lỗi gốc (`cause`) và không
 * đọc `error.message`: lỗi mạng của trình duyệt hay chứa URL, còn thân lỗi của nhà cung cấp có thể
 * lặp lại token, mà câu lỗi sẽ hiện lên màn hình và có thể vào ảnh chụp, log.
 */
export async function askAi(config: AiConfig, messages: Message[], opts: AskOptions = {}): Promise<string> {
  const { format, onText, signal } = opts;
  try {
    // Cùng cách gọi với api(): cùng nguồn, cookie phiên đi theo mặc định của trình duyệt.
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: config.url, token: config.token, model: config.model, messages, stream: true, ...(format && { format }) }),
      ...(signal && { signal }),
    });
    if (res.ok && res.body && res.headers.get("Content-Type")?.startsWith("text/event-stream")) return await readStream(res.body, opts);
    const reply = (await res.json().catch(() => null)) as { text?: unknown; error?: unknown } | null;
    signal?.throwIfAborted();
    if (!res.ok) throw failed(reply?.error);
    const text = reply?.text;
    if (typeof text !== "string" || text.length > MAX_TEXT) throw userError(UNUSABLE);
    show(onText, text);
    return text;
  } catch (error) {
    if (signal?.aborted) throw userError(CANCELLED);
    if (error instanceof Error && error.name === "UserError") throw error;
    throw userError(OFFLINE);
  }
}
