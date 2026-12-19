import type { Message } from "../jobs/prompts";
import { ApiError, userError } from "./errors";
import { api } from "./api";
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

/**
 * Gọi AI của người dùng qua server chuyển tiếp. Token đi trong body, không nằm ở URL hay header.
 *
 * Lỗi nào cũng thành userError với câu có sẵn ở trên. Cố ý không đính kèm lỗi gốc (`cause`) và không
 * đọc `error.message`: lỗi mạng của trình duyệt hay chứa URL, còn thân lỗi của nhà cung cấp có thể
 * lặp lại token, mà câu lỗi sẽ hiện lên màn hình và có thể vào ảnh chụp, log.
 */
export async function askAi(config: AiConfig, messages: Message[]): Promise<string> {
  let reply: unknown;
  try {
    reply = await api("POST", "/ai", { url: config.url, token: config.token, model: config.model, messages });
  } catch (error) {
    if (error instanceof ApiError) throw userError(Object.hasOwn(TEXT, error.code) ? TEXT[error.code]! : "Không gọi được AI. Thử lại nhé.");
    throw userError("Không kết nối được. Kiểm tra mạng rồi thử lại.");
  }
  const text = (reply as { text?: unknown } | null)?.text;
  if (typeof text !== "string") throw userError(UNUSABLE);
  return text;
}
