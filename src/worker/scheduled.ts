import { refreshSources } from "./refreshSources";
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
 * Gói miễn phí cho tối đa 50 lệnh gọi (subrequest) mỗi lượt cron; mỗi câu D1 (hay mỗi `batch`) là một lệnh gọi, mỗi `arm()`/`disarm()` là một lệnh gọi
 * Durable Object. Ngân sách một lượt: 1 câu dọn hộp quá hạn + 1 câu chọn hàng paused quá hạn + tối đa MAX_PURGE (5) lần `disarm()` + 1 batch xóa hộp và hàng
 * + 1 câu quét + tối đa MAX_REARM (40) lần dựng lại = 49.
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
/**
 * Số hàng `paused` quá hạn được dọn MỖI LƯỢT cron (mỗi người một lần `disarm()` = một lệnh gọi trong 50 của gói miễn phí). Người thứ 6 trở đi không bị
 * bỏ sót: họ vẫn còn hàng nên lượt tuần sau chọn tiếp, người cũ nhất trước.
 */
const MAX_PURGE = 5;

/** Chỉ tên lỗi: thông báo lỗi có thể chứa mã người dùng hay một phần dữ liệu. */
const warn = (tag: string, err: unknown) => console.warn(tag, err instanceof Error ? err.name : "Error");

/**
 * Việc hằng tuần. Chạy KHÔNG có người dùng, nên nó chỉ được thấy phần nó cần:
 *  - SQL KHÔNG BAO GIỜ chọn cột `sealed` (bản mã token AI và hồ sơ gọn) hay các cột khóa/host: một đường đọc bí mật không ai cần là
 *    một đường tấn công thừa. Cron chỉ cần `user_id` để gọi `arm()`, và `arm()` tự đọc `status` rồi đặt giờ.
 *  - Không bao giờ mở `sealed`, không gọi AI, không dựng lại hàng `paused` (người dùng đã bị dừng không được tự bật lại mà họ không biết); chỉ xóa hàng `paused` quá hạn (cùng hộp và storage DO của họ).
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

  // 2) Xóa hàng `paused` quá hạn, từng đợt tối đa MAX_PURGE người, cũ nhất trước. Mỗi người: `disarm()` (xóa bảng `seen` và báo thức trong storage của DO)
  //    TRƯỚC, rồi mới xóa hộp và hàng trong MỘT batch (một giao dịch). Vì sao thứ tự này: hàng D1 là thứ duy nhất cho cron biết người này còn storage cần dọn;
  //    xóa hàng trước thì `disarm()` hỏng để lại storage mồ côi mà không ai (kể cả `DELETE /account`, vì `changes === 0`) tìm thấy nữa. `disarm()` hỏng thì GIỮ hàng
  //    (và hộp), tuần sau thử lại. Hộp xóa cùng hàng: hộp không còn đường vào từ giao diện (nút "Việc mới" chỉ hiện khi đang bật), nằm lại tới 30 ngày thì vô ích.
  //    Câu SELECT chỉ lấy `user_id`, không đọc `sealed`. Hai câu xóa lặp lại điều kiện `paused` quá hạn: người bật lại giữa chừng (`PUT` đặt `on`) thì không bị xóa.
  try {
    const cutoff = now - PAUSE_KEEP;
    const { results } = await env.DB.prepare(
      "SELECT user_id FROM jobs_auto WHERE status = 'paused' AND COALESCE(last_run_at, created_at) < ?1 ORDER BY COALESCE(last_run_at, created_at), user_id LIMIT ?2",
    ).bind(cutoff, MAX_PURGE).all<{ user_id: string }>();
    const cleaned: string[] = [];
    for (const { user_id } of results) {
      try {
        await env.JOB_AUTO.getByName(user_id).disarm();
        cleaned.push(user_id);
      } catch (err) {
        warn("auto_cron_purge_disarm", err);
      }
    }
    if (cleaned.length > 0) {
      const marks = cleaned.map((_, i) => `?${i + 2}`).join(",");
      await env.DB.batch([
        env.DB.prepare(
          `DELETE FROM jobs_inbox WHERE user_id IN (SELECT user_id FROM jobs_auto WHERE status = 'paused' AND COALESCE(last_run_at, created_at) < ?1 AND user_id IN (${marks}))`,
        ).bind(cutoff, ...cleaned),
        env.DB.prepare(
          `DELETE FROM jobs_auto WHERE status = 'paused' AND COALESCE(last_run_at, created_at) < ?1 AND user_id IN (${marks})`,
        ).bind(cutoff, ...cleaned),
      ]);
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

/** Cron tải tin công ty; phải đúng từng chữ với `triggers.crons` trong wrangler.jsonc (có test). */
export const SOURCES_CRON = "23 */6 * * *";

/** Hai cron (`triggers.crons` trong wrangler.jsonc): việc hằng tuần, và tải tin công ty. Mỗi cron một lượt riêng, không chung hạn mức. Không bao giờ ném: cron ném lỗi thì chỉ phí một lần ghi log lỗi, không ai sửa gì được. */
export async function scheduled(controller: ScheduledController, env: Bindings, _ctx?: ExecutionContext): Promise<void> {
  if (controller.cron === SOURCES_CRON) return refreshSources(env);
  try {
    await runWeekly(env, controller.scheduledTime);
  } catch (err) {
    warn("auto_cron", err);
  }
}
