import { fromUtf8, toBase64Url } from "../crypto/encoding";
import { jobBoxKeys, openInbox } from "../crypto/jobsInbox";
import type { JobAd } from "../jobs/ads";
import { parseInboxPayload } from "../jobs/inbox";
import { inflateText } from "../jobs/pack";
import { type LeanProfile, parseLeanProfile } from "../jobs/profile";
import { api } from "./api";
import { ApiError, errorText, userError } from "./errors";
import type { AiConfig } from "./jobs";
import { ensureJobKey } from "./jobKey";

/**
 * Phía máy của Tự động (docs/protocol.md, mục "Tự động"). Hai việc phải giữ đúng, vì đây là chỗ DUY NHẤT máy gửi token AI lên server
 * để giữ lại lâu hơn một request:
 *  1. Chỉ gửi đúng các khóa đã chốt, và hồ sơ chỉ ở dạng gọn (đã qua `parseLeanProfile`): không CV, không câu trả lời, không tóm tắt.
 *  2. Hộp "Việc mới" do server ghi nên KHÔNG đáng tin dù mở được (server biết khóa công khai của ta): mở xong phải kiểm lại từng hộp.
 * Mọi lỗi thành câu cố định bằng tiếng Việt: không ghép token, URL hay thân lỗi của server vào, vì câu lỗi hiện lên màn hình
 * và có thể vào ảnh chụp hay log.
 */

export type AutoStatus = {
  /** false: công tắc server đang tắt. Khi đó `enabled` vẫn cho biết người này còn dữ liệu trên server hay không (giao diện phải cho tắt/xóa). */
  available: boolean;
  enabled: boolean;
  status?: "on" | "paused";
  dailyCap?: number;
  lastRunAt?: number | null;
  lastCount?: number;
  lastError?: string | null;
};

export type InboxJob = { id: string; ad: JobAd; score: number; reasons: string[]; createdAt: number; full?: string };

const FALLBACK = "Không làm được việc này. Kiểm tra mạng rồi thử lại.";
const BAD_REPLY = "Server trả lời không đúng khuôn. Thử lại sau.";

/**
 * Mã lỗi (của API và của `last_error` trong trạng thái) -> câu tiếng Việt cố định. Mã lạ rơi về câu chung, không bao giờ hiện nguyên
 * văn mã hay thân lỗi.
 */
export const AUTO_TEXT: Record<string, string> = {
  invalid: "Thông tin chưa hợp lệ. Kiểm tra địa chỉ AI, token, model và hồ sơ rồi thử lại.",
  auto_off: "Tính năng Tự động chưa được bật trên server này.",
  full: "Tự động đã đủ người dùng. Thử lại sau.",
  slow_down: "Bạn thao tác hơi nhanh. Chờ một chút.",
  too_large: "Dữ liệu gửi đi quá lớn. Rút gọn hồ sơ rồi thử lại.",
  // `last_error` do server đặt (luôn là một trong các mã này):
  kek: "Server không mở được dữ liệu đã lưu. Tắt rồi bật lại Tự động.",
  tampered: "Dữ liệu Tự động trên server không khớp. Tắt rồi bật lại Tự động.",
  bad_secret: "Dữ liệu Tự động trên server không dùng được. Tắt rồi bật lại Tự động.",
  ai_auth: "AI từ chối token này. Kiểm tra token rồi bật lại Tự động.",
  invalid_url: "Địa chỉ AI chưa đúng. Kiểm tra rồi bật lại Tự động.",
  ai_busy: "AI đang bận hoặc hết hạn mức. Server sẽ thử lại vào ngày mai.",
  ai_failed: "AI trả lời không dùng được. Server sẽ thử lại vào ngày mai.",
  ai_timeout: "AI trả lời quá lâu. Server sẽ thử lại vào ngày mai.",
  ai_too_big: "AI trả lời không dùng được. Server sẽ thử lại vào ngày mai.",
  ai_bad_reply: "AI trả lời không đúng khuôn. Server sẽ thử lại vào ngày mai.",
  source_down: "Nguồn tin đang lỗi. Server sẽ thử lại vào ngày mai.",
  internal: "Có lỗi bất ngờ khi chạy. Server sẽ thử lại vào ngày mai.",
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Lỗi nào cũng ra câu cố định. Chỉ nhìn `code` của ApiError (do server đặt, tra bảng); không bao giờ đọc `message`. */
function fail(error: unknown): Error {
  if (error instanceof ApiError) {
    if (error.code === "unauthorized") return userError(errorText(error));
    return userError(Object.hasOwn(AUTO_TEXT, error.code) ? AUTO_TEXT[error.code]! : FALLBACK);
  }
  // Lỗi đã là câu của ta (ví dụ khóa Tìm việc đang ở máy khác): giữ nguyên, vì do chính code của app đặt.
  if (error instanceof Error && error.name === "UserError") return error;
  return userError(FALLBACK);
}

async function boxKeys() {
  try {
    return await jobBoxKeys(await ensureJobKey());
  } catch (error) {
    if (error instanceof Error && error.name === "UserError") throw error;
    throw userError("Không lấy được khóa Tìm việc. Kiểm tra mạng rồi thử lại.");
  }
}

/** Trạng thái do server trả cũng không đáng tin: sai khuôn thì báo lỗi, không đoán. `lastError` chỉ nhận mã ngắn chữ thường. */
export async function getAutoStatus(): Promise<AutoStatus> {
  let reply: unknown;
  try {
    reply = await api("GET", "/jobs/auto");
  } catch (error) {
    throw fail(error);
  }
  if (!isObject(reply) || typeof reply.available !== "boolean") throw userError(BAD_REPLY);
  // Công tắc server tắt: `enabled` cho biết người này còn dữ liệu trên server không, để giao diện vẫn hiện "Tắt Tự động" (DELETE chạy được cả
  // khi tắt). Không có trường (server cũ) thì coi như không có hàng; sai kiểu thì báo lỗi chứ không đoán, và không bao giờ nhận thêm trạng thái.
  if (!reply.available) {
    if (reply.enabled !== undefined && typeof reply.enabled !== "boolean") throw userError(BAD_REPLY);
    return { available: false, enabled: reply.enabled === true };
  }
  if (reply.enabled !== true) return { available: true, enabled: false };

  const { status, dailyCap, lastRunAt, lastCount, lastError } = reply;
  if (status !== "on" && status !== "paused") throw userError(BAD_REPLY);
  if (typeof dailyCap !== "number" || !Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > 30) throw userError(BAD_REPLY);
  if (lastRunAt !== null && !(typeof lastRunAt === "number" && Number.isFinite(lastRunAt))) throw userError(BAD_REPLY);
  if (typeof lastCount !== "number" || !Number.isInteger(lastCount) || lastCount < 0) throw userError(BAD_REPLY);
  if (lastError !== null && !(typeof lastError === "string" && /^[a-z_]{1,32}$/.test(lastError))) throw userError(BAD_REPLY);
  return { available: true, enabled: true, status, dailyCap, lastRunAt, lastCount, lastError };
}

/**
 * Bật (hay sửa) Tự động. Thân gửi đi có đúng sáu khóa, dựng lại từ đầu (một trường thừa trên đầu vào không đi được). Hồ sơ phải qua
 * `parseLeanProfile`: nếu người gọi đưa nhầm một đối tượng có thêm tóm tắt hay CV, hồ sơ bị từ chối và KHÔNG gọi mạng (không âm
 * thầm lọc, để không gì lạ đi tiếp). Khóa công khai của hộp sinh từ `jobKey` (khôi phục khóa là có lại hộp).
 */
export async function enableAuto(input: { ai: AiConfig; profile: LeanProfile; dailyCap: number }): Promise<void> {
  const profile = parseLeanProfile(input.profile);
  if (!profile) throw userError("Hồ sơ chưa gọn đúng khuôn nên không gửi đi. Phân tích lại CV rồi thử lại.");
  const { dailyCap } = input;
  if (typeof dailyCap !== "number" || !Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > 30) throw userError("Số tin mỗi ngày cần từ 1 đến 30.");
  const { url, token, model } = input.ai;
  if (typeof url !== "string" || typeof token !== "string" || typeof model !== "string" || !url || !token || !model) {
    throw userError("Cần đủ địa chỉ AI, token và model.");
  }
  const { publicKey } = await boxKeys();
  try {
    await api("PUT", "/jobs/auto", { aiUrl: url, aiToken: token, model, profile, boxPublicKey: toBase64Url(publicKey), dailyCap });
  } catch (error) {
    throw fail(error);
  }
}

/** Tắt: server xóa token, hồ sơ gọn và mọi hộp. Gọi khi chưa bật vẫn thành công. */
export async function disableAuto(): Promise<void> {
  try {
    await api("DELETE", "/jobs/auto");
  } catch (error) {
    throw fail(error);
  }
}

const BOX_ID = /^[\w-]{16,32}$/;
/** Hộp tối đa 11.100 ký tự (docs/protocol.md): dài hơn thì bỏ trước khi giải mã, khỏi cấp phát bộ nhớ theo ý server. */
const MAX_BOX_CHARS = 11_100;
const MAX_ROWS = 200;
const MAX_DELETE = 50;

/**
 * Mở hộp "Việc mới". `userId` vào AAD của từng hộp, nên hộp của người khác hay hộp bị tráo id không mở được. Hộp nào hỏng (không
 * mở được, sai khuôn, link `javascript:` hay host lạ, điểm ngoài 0 đến 100, lý do có ký tự ẩn) thì bị BỎ và đếm vào `dropped`;
 * một hộp xấu không làm mất các hộp tốt. Thứ tự giữ như server (mới trước).
 */
export async function loadInbox(userId: string): Promise<{ jobs: InboxJob[]; dropped: number }> {
  const { secret, publicKey } = await boxKeys();
  let reply: unknown;
  try {
    reply = await api("GET", "/jobs/inbox");
  } catch (error) {
    throw fail(error);
  }
  if (!isObject(reply) || !Array.isArray(reply.boxes)) throw userError(BAD_REPLY);

  const jobs: InboxJob[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const row of reply.boxes.slice(0, MAX_ROWS)) {
    if (!isObject(row) || typeof row.id !== "string" || !BOX_ID.test(row.id) || seen.has(row.id)
      || typeof row.box !== "string" || row.box.length > MAX_BOX_CHARS
      || typeof row.createdAt !== "number" || !Number.isFinite(row.createdAt)) {
      dropped++;
      continue;
    }
    seen.add(row.id);
    try {
      const payload = parseInboxPayload(JSON.parse(fromUtf8(await openInbox(secret, publicKey, userId, row.id, row.box))));
      // Giải nén có trần (chống bom nén) rồi kiểm chữ; hỏng thì bỏ cả hộp như mọi sai khuôn khác.
      const full = payload?.z === undefined ? undefined : await inflateText(payload.z);
      if (!payload || full === null) {
        dropped++;
        continue;
      }
      jobs.push({ id: row.id, ad: payload.ad, score: payload.score, reasons: payload.reasons, createdAt: row.createdAt, ...(full !== undefined && { full }) });
    } catch {
      dropped++; // không mở được (sai khóa, sai người, bị sửa, sai đệm) hay không phải JSON: bỏ, không ghi lý do
    }
  }
  if (reply.boxes.length > MAX_ROWS) dropped += reply.boxes.length - MAX_ROWS;
  return { jobs, dropped };
}

/** Xóa hộp đã xem trên server (từng đợt ≤ 50, đúng trần của API). Id sai khuôn bị lọc trước: một id xấu không làm hỏng cả đợt. */
export async function dismissInbox(ids: string[]): Promise<void> {
  const valid = [...new Set(ids.filter((id) => typeof id === "string" && BOX_ID.test(id)))];
  try {
    for (let i = 0; i < valid.length; i += MAX_DELETE) {
      await api("POST", "/jobs/inbox/delete", { ids: valid.slice(i, i + MAX_DELETE) });
    }
  } catch (error) {
    throw fail(error);
  }
}
