import type { Bindings } from "./types";

const DAY = 86_400_000;
/** Hộp "Việc mới" giữ tối đa 30 ngày (cùng con số `autoRun` dùng khi ghi hộp). */
const INBOX_TTL = 30 * DAY;
/**
 * Báo thức hằng ngày bình thường đẩy `next_run_at` lên mỗi ngày một lần. Hàng `on` mà `next_run_at` đã quá 2 ngày nghĩa là
 * báo thức đã mất (DO bị đẩy ra, `arm()` hỏng lúc bật, D1 lỗi lúc ghi): hai ngày là đủ dư để ngày trễ vì lệch giờ không bị tính nhầm.
 */
const STALE_AFTER = 2 * DAY;
/**
 * Gói miễn phí cho tối đa 50 lệnh gọi (subrequest) mỗi lượt cron, và mỗi `arm()` là một lệnh gọi Durable Object. Ngân sách một lượt:
 * 1 câu dọn hộp + 1 câu xóa hàng paused + 1 câu quét + tối đa MAX_PURGE_DISARM (5) lần dọn DO + MAX_REARM (40) lần dựng lại = 48.
 * `JOBS_AUTO_MAX` không có trần cứng nên có thể có hơn 40 hàng cần dựng lại; vì vậy phải xử lý theo vòng: người cũ nhất làm trước, `arm()` đẩy
 * `next_run_at` của họ lên tương lai nên lượt sau (tuần sau) thấy những người còn lại. Báo thức mất hàng loạt thì dọn dần 40 người mỗi tuần.
 */
const MAX_REARM = 40;

/**
 * Hàng `paused` giữ tối đa 14 ngày kể từ lúc tạm dừng. Vì sao: (1) trần `JOBS_AUTO_MAX` đếm mọi hàng, nên hàng `paused` bị bỏ rơi (tài khoản rác
 * hay người đã bỏ app) giữ chỗ vĩnh viễn và khóa tính năng của người thật; (2) hàng `paused` không chạy nên không được niêm phong lại khi xoay KEK,
 * bản mã cũ nằm đó mãi. Xóa sau 14 ngày thì cả hai chỉ kéo dài 14 ngày (xem protocol.md: giữ `JOBS_KEK_OLD` ít nhất 14 ngày sau khi xoay).
 * Giờ tạm dừng chính là `last_run_at` (mọi đường tạm dừng của `autoRun` đều ghi nó, và hàng `paused` không chạy lại nên nó không đổi nữa);
 * chưa có thì lấy `created_at`. Người bật lại trước hạn thì `PUT` đặt `status = 'on'` nên không còn bị xóa.
 */
const PAUSE_KEEP = 14 * DAY;
/** Số Durable Object tối đa được dọn storage (bảng `seen`) mỗi lượt cron: mỗi lần là một lệnh gọi trong 50 lệnh của gói miễn phí. */
const MAX_PURGE_DISARM = 5;

/** Chỉ tên lỗi: thông báo lỗi có thể chứa mã người dùng hay một phần dữ liệu. */
const warn = (tag: string, err: unknown) => console.warn(tag, err instanceof Error ? err.name : "Error");

/**
 * Việc hằng tuần. Chạy KHÔNG có người dùng, nên nó chỉ được thấy phần nó cần:
 *  - SQL KHÔNG BAO GIỜ chọn cột `sealed` (bản mã token AI và hồ sơ gọn) hay các cột khóa/host: một đường đọc bí mật không ai cần là
 *    một đường tấn công thừa. Cron chỉ cần `user_id` để gọi `arm()`, và `arm()` tự đọc `status` rồi đặt giờ.
 *  - Không bao giờ mở `sealed`, không gọi AI, không dựng lại hàng `paused` (người dùng đã bị dừng không được tự bật lại mà họ không biết); chỉ xóa hàng `paused` quá hạn.
 * Mỗi bước tự bắt lỗi: một bước hỏng (hay một người hỏng) không chặn phần còn lại, và lỗi chỉ ghi `err.name`.
 */
export async function runWeekly(env: Bindings, now: number): Promise<{ rearmed: number; failed: number }> {
  // 1) Dọn hộp quá hạn của MỌI người (kể cả người đã tạm dừng hay đã mất hàng jobs_auto): `autoRun` chỉ dọn khi ghi hộp mới,
  //    mà người không còn chạy thì không bao giờ ghi nữa.
  try {
    await env.DB.prepare("DELETE FROM jobs_inbox WHERE created_at < ?").bind(now - INBOX_TTL).run();
  } catch (err) {
    warn("auto_cron_prune", err);
  }

  // 2) Xóa hàng `paused` quá hạn: MỘT câu SQL (RETURNING chỉ lấy `user_id`, không đọc `sealed`), không giới hạn số hàng vì chỉ tốn một lần gọi.
  //    Hộp của họ không bị xóa theo: hộp có hạn 30 ngày riêng ở bước 1. Báo thức đã được gỡ từ lúc tạm dừng (`arm()` gỡ báo thức hàng không `on`);
  //    phần còn sót là bảng `seen` trong storage của DO, dọn cho tối đa MAX_PURGE_DISARM người (phần còn lại chỉ là vài băm cắt ngắn, hết hạn riêng).
  try {
    const { results } = await env.DB.prepare(
      "DELETE FROM jobs_auto WHERE status = 'paused' AND COALESCE(last_run_at, created_at) < ? RETURNING user_id",
    ).bind(now - PAUSE_KEEP).all<{ user_id: string }>();
    for (const { user_id } of results.slice(0, MAX_PURGE_DISARM)) {
      try {
        await env.JOB_AUTO.getByName(user_id).disarm();
      } catch (err) {
        warn("auto_cron_purge_disarm", err);
      }
    }
  } catch (err) {
    warn("auto_cron_purge", err);
  }

  // 3) Dựng lại báo thức mất.
  let rearmed = 0, failed = 0;
  let ids: string[] = [];
  try {
    const { results } = await env.DB.prepare("SELECT user_id FROM jobs_auto WHERE status = 'on' AND next_run_at < ? ORDER BY next_run_at LIMIT ?")
      .bind(now - STALE_AFTER, MAX_REARM).all<{ user_id: string }>();
    ids = results.map((row) => row.user_id);
  } catch (err) {
    warn("auto_cron_scan", err);
  }
  for (const userId of ids) {
    try {
      await env.JOB_AUTO.getByName(userId).arm();
      rearmed++;
    } catch (err) {
      failed++;
      warn("auto_cron_arm", err);
    }
  }
  return { rearmed, failed };
}

/** Cron tuần (`triggers.crons` trong wrangler.jsonc). Không bao giờ ném: cron ném lỗi thì chỉ phí một lần ghi log lỗi, không ai sửa gì được. */
export async function scheduled(controller: ScheduledController, env: Bindings, _ctx?: ExecutionContext): Promise<void> {
  try {
    await runWeekly(env, controller.scheduledTime);
  } catch (err) {
    warn("auto_cron", err);
  }
}
