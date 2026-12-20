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
 * Gói miễn phí cho tối đa 50 lệnh gọi (subrequest) mỗi lượt cron, và mỗi `arm()` là một lệnh gọi Durable Object. Dừng ở 40 (còn dư cho
 * hai câu D1): người cũ nhất làm trước, mỗi lượt đẩy `next_run_at` của họ lên nên lượt sau (tuần sau) thấy những người còn lại.
 */
const MAX_REARM = 40;

/** Chỉ tên lỗi: thông báo lỗi có thể chứa mã người dùng hay một phần dữ liệu. */
const warn = (tag: string, err: unknown) => console.warn(tag, err instanceof Error ? err.name : "Error");

/**
 * Việc hằng tuần. Chạy KHÔNG có người dùng, nên nó chỉ được thấy phần nó cần:
 *  - SQL KHÔNG BAO GIỜ chọn cột `sealed` (bản mã token AI và hồ sơ gọn) hay các cột khóa/host: một đường đọc bí mật không ai cần là
 *    một đường tấn công thừa. Cron chỉ cần `user_id` để gọi `arm()`, và `arm()` tự đọc `status` rồi đặt giờ.
 *  - Không bao giờ mở `sealed`, không gọi AI, không đụng hàng `paused` (người dùng đã bị dừng không được tự bật lại mà họ không biết).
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

  // 2) Dựng lại báo thức mất.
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
