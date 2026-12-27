import type { Message } from "../jobs/prompts";
import { endRun, openResult, type Run } from "./aiRun";
import { userError } from "./errors";
import type { AiConfig } from "./jobs";

const UNUSABLE = "AI trả lời không dùng được.";

/** Mã lỗi của server -> câu tiếng Việt. Câu cố định: không bao giờ ghép token, URL hay thân lỗi vào. */
const TEXT: Record<string, string> = {
  ai_auth: "AI từ chối token. Kiểm tra token và quyền.",
  ai_busy: "AI đang bận hoặc hết hạn mức. Thử lại sau.",
  ai_timeout: "AI trả lời quá lâu.",
  ai_too_big: UNUSABLE,
  ai_failed: UNUSABLE,
  invalid_url: "AI Base URL chưa đúng. Dán địa chỉ gốc, ví dụ https://api.openai.com/v1.",
  unauthorized: "Phiên đăng nhập đã hết. Đăng nhập lại.",
  slow_down: "Bạn gọi AI hơi nhanh. Chờ một chút.",
  too_large: "Nội dung gửi AI quá dài. Rút gọn CV hoặc câu trả lời.",
  invalid: "Yêu cầu tới AI không hợp lệ.",
};

const OFFLINE = "Mất kết nối. Thử lại.";
/** AI (hay một trang không phải AI) trả về thứ không đọc được. */
export const isUnusable = (error: unknown): boolean => error instanceof Error && error.message === UNUSABLE;
/** Hỏng vì mạng: lượt AI có thể vẫn đang chạy trên server, nên tiến độ được giữ để nối lại. */
export const isOffline = (error: unknown): boolean => error instanceof Error && error.message === OFFLINE;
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
  /** Nhờ server giữ hộ lượt này: mất mạng thì tự nối lại, không gọi AI lần nữa. */
  run?: Run;
  /** `false` khi mất kết nối và đang nối lại, `true` khi đã nối được. */
  onLink?: (connected: boolean) => void;
};

/** Lý do hủy khi người dùng chỉ rời màn: lượt có `keep` vẫn chạy trên server để họ quay lại nhận. */
export const LEFT = "left";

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

/** Luồng kết thúc thế nào. `cut`: hết trước khi có `done`; chữ dở không bao giờ là câu trả lời. */
type End = "done" | "cut" | { box: string };

/** Server gửi dòng giữ nhịp mỗi 15 giây. Im lâu hơn mức này nghĩa là đường đã chết mà trình duyệt chưa biết (hay gặp khi iPhone vừa mở khóa). */
const SILENT_MS = 40_000;

/** Chờ `read()`, nhưng không chờ mãi: im quá `SILENT_MS`, hay vừa quay lại app mà đã im hơn một nhịp, thì coi là đứt. */
async function readOrGiveUp(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const since = Date.now();
  let stop = () => {};
  const silent = new Promise<null>((resolve) => {
    const timer = setTimeout(resolve, SILENT_MS, null);
    const back = () => { if (Date.now() - since > SILENT_MS / 2) resolve(null); };
    globalThis.addEventListener?.("visibilitychange", back, true);
    stop = () => { clearTimeout(timer); globalThis.removeEventListener?.("visibilitychange", back, true); };
  });
  try {
    return (await Promise.race([reader.read(), silent])) ?? { done: true as const, value: undefined };
  } finally {
    stop();
  }
}

/** Đọc luồng `data: {...}`, cộng dồn chữ vào `got.text`. */
async function readStream(body: ReadableStream<Uint8Array>, got: { text: string }, { onText, signal, run }: AskOptions): Promise<End> {
  const reader = body.getReader();
  const stop = () => void reader.cancel().catch(() => {});
  signal?.addEventListener("abort", stop);
  try {
    const decoder = new TextDecoder(); // stream: true giữ nửa ký tự nhiều byte cho mảnh sau
    let buffer = "";
    let shownAt = -Infinity, shownLength = 0;
    const preview = (final: boolean) => {
      const now = Date.now();
      if (got.text.length === shownLength || (!final && now - shownAt < PREVIEW_MS)) return;
      shownAt = now;
      shownLength = got.text.length;
      show(onText, got.text);
    };
    for (;;) {
      signal?.throwIfAborted();
      const { done, value } = await (run ? readOrGiveUp(reader) : reader.read());
      signal?.throwIfAborted();
      if (done) return "cut";
      let from = 0, scan = buffer.length;
      buffer += decoder.decode(value, { stream: true });
      for (let end; (end = buffer.indexOf("\n", scan)) >= 0; from = scan = end + 1) {
        const line = buffer.slice(from, end).replace(/\r$/, "");
        if (!line.startsWith("data:")) continue; // dòng trống giữa các sự kiện, dòng chú thích
        let event: { t?: unknown; done?: unknown; error?: unknown; box?: unknown } | null = null;
        try {
          event = JSON.parse(line.slice(5));
        } catch {
          // dòng rác: xử lý ở dưới
        }
        if (typeof event?.t === "string") {
          got.text += event.t;
          if (got.text.length > MAX_TEXT) throw userError(UNUSABLE);
        } else if (event?.done === true) {
          preview(true);
          return "done";
        } else if (run && typeof event?.box === "string") return { box: event.box };
        else if (typeof event?.error === "string") throw failed(event.error);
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

/** Giây chờ trước mỗi lần nối lại khi chưa có thêm chữ nào. Hết danh sách thì thôi, báo mất kết nối. */
const RETRY_S = [0.5, 1, 2, 4, 8, 15, 15, 30, 30];
/** Gửi lại cả yêu cầu tối đa ngần này lần sau khi server đã nhận: mỗi lần có thể là một lượt AI phải trả tiền. */
const MAX_STARTS = 2;

/** Chờ, nhưng có mạng lại hay người dùng quay lại app thì thử ngay. */
function pause(seconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.("online", done);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, seconds * 1000);
    globalThis.addEventListener?.("online", done);
    signal?.addEventListener("abort", done);
  });
}

/**
 * Lượt được server giữ hộ. Đứt thì nối lại từ đúng chữ đã có. Gửi lại yêu cầu chỉ khi server chưa từng nhận, hay đã mất lượt đó
 * (đang deploy); cùng `run.id` nên server còn giữ thì không gọi AI lần hai.
 */
async function askHeld(body: object, run: Run, opts: AskOptions): Promise<string> {
  const { signal, onText, onLink } = opts;
  const got = { text: "" };
  let starts = 0, held = false, misses = 0;
  for (;;) {
    signal?.throwIfAborted();
    const before = got.text.length;
    try {
      const resuming = held;
      const res = await fetch(resuming ? `/api/ai/runs/${run.id}?from=${got.text.length}` : "/api/ai", {
        ...(!resuming && {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, run: { id: run.id, key: run.key } }),
        }),
        ...(signal && { signal }),
      });
      signal?.throwIfAborted();
      if (res.ok) {
        onLink?.(true);
        if (!resuming) { // lượt mới, hoặc nối vào lượt cũ từ chữ đầu
          starts++;
          held = true;
          got.text = "";
        }
        if (!res.body || !res.headers.get("Content-Type")?.startsWith("text/event-stream")) return await plain(res, opts);
        const end = await readStream(res.body, got, opts);
        if (end === "done") return got.text;
        if (end !== "cut") {
          const text = await openResult(run, end.box).catch(() => { throw userError(UNUSABLE); });
          if (text.length > MAX_TEXT) throw userError(UNUSABLE);
          show(onText, text);
          return text;
        }
      } else {
        const { error } = (await res.json().catch(() => null)) as { error?: unknown } | null ?? {};
        signal?.throwIfAborted();
        if (resuming && res.status === 404) {
          if (starts >= MAX_STARTS) throw failed("ai_failed");
          held = false;
          continue; // server không còn giữ: gửi lại yêu cầu
        }
        // Nối lại bị từ chối tạm thời (hạn mức, server đang bận) thì chờ rồi thử tiếp. Còn lại là lỗi thật.
        if (!resuming || res.status === 401) throw failed(error);
      }
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === "UserError")) throw error;
      // lỗi mạng: xuống dưới, chờ rồi thử lại
    }
    if (got.text.length > before) misses = 0;
    if (misses >= RETRY_S.length) throw userError(OFFLINE);
    onLink?.(false);
    await pause(RETRY_S[misses++]!, signal);
  }
}

/** Câu trả lời JSON thường `{text}` hoặc `{error}`. */
async function plain(res: Response, { onText, signal }: AskOptions): Promise<string> {
  const reply = (await res.json().catch(() => null)) as { text?: unknown; error?: unknown } | null;
  signal?.throwIfAborted();
  if (!res.ok) throw failed(reply?.error);
  const text = reply?.text;
  if (typeof text !== "string" || text.length > MAX_TEXT) throw userError(UNUSABLE);
  show(onText, text);
  return text;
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
  const { format, signal, run } = opts;
  // Báo server thôi giữ khi: đã nhận xong, đã hỏng, hay người dùng bấm Hủy (mất kết nối không còn nghĩa là hủy, nên phải nói thẳng).
  // Lượt có `keep` thì người gọi tự báo sau khi đã cất kết quả vào máy; mất mạng hay rời màn thì để nguyên cho lần sau nhận.
  let release = !run?.keep;
  const body = { url: config.url, token: config.token, model: config.model, messages, stream: true, ...(format && { format }) };
  try {
    if (run) return await askHeld(body, run, opts);
    // Cùng cách gọi với api(): cùng nguồn, cookie phiên đi theo mặc định của trình duyệt.
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      ...(signal && { signal }),
    });
    if (!res.ok || !res.body || !res.headers.get("Content-Type")?.startsWith("text/event-stream")) return await plain(res, opts);
    const got = { text: "" };
    if ((await readStream(res.body, got, opts)) !== "done") throw userError(UNUSABLE);
    return got.text;
  } catch (error) {
    if (signal?.aborted) {
      release ||= signal.reason !== LEFT;
      throw userError(CANCELLED);
    }
    if (error instanceof Error && error.name === "UserError") {
      release ||= error.message !== OFFLINE;
      throw error;
    }
    throw userError(OFFLINE);
  } finally {
    if (run && release) endRun(run.id);
  }
}
