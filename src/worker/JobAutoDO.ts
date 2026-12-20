import { DurableObject } from "cloudflare:workers";
import { type RunDeps, runAuto } from "./autoRun";
import { nextRunAt } from "./autoSchedule";
import type { Bindings } from "./types";

/** Chỉ tên lỗi: thông báo lỗi có thể chứa URL, token hay một phần câu trả lời của AI. */
const warn = (tag: string, err: unknown) => console.warn(tag, err instanceof Error ? err.name : "Error");

/**
 * Báo thức hằng ngày của Tự động: mỗi người một instance, tên = `userId` (`ctx.id.name`). Instance này giữ DUY NHẤT bảng `seen`
 * (băm cắt ngắn của mã tin đã chấm) trong `ctx.storage.sql`, và một báo thức. Mọi bí mật nằm ở D1 `jobs_auto.sealed` dạng bản mã.
 *
 * Luật số một: `alarm()` KHÔNG BAO GIỜ ném. Durable Object tự thử lại báo thức khi `alarm()` ném lỗi, mà mỗi lần thử lại có thể là
 * một lượt gọi AI nữa, tính vào tiền của người dùng. Việc "mỗi ngày tối đa một lượt" nằm ở `runAuto` (nhận phần ngày bằng một câu
 * UPDATE trước khi gọi AI); ở đây chỉ bảo đảm không ném và báo thức luôn được đặt lại cho ngày kế (trừ khi đã tạm dừng hay đã tắt).
 */
export class JobAutoDO extends DurableObject<Bindings> {
  // Hai chỗ này chỉ để test thay thế (test/worker/job-auto-run.test.ts): bình thường là hàm thật, không có đường nào từ ngoài vào.
  private runner: typeof runAuto = runAuto;
  private overrides: Pick<RunDeps, "callAi" | "adsFor"> = {};

  /**
   * Tên người dùng của instance này. Bình thường là `ctx.id.name` (tên = `userId`). Nhưng chưa ai xác nhận trên Cloudflare thật rằng `name` còn đó khi một
   * BÁO THỨC đánh thức DO (không có request nào mang tên); nếu nó là `undefined` thì `alarm()` không làm gì và tính năng chết lặng lẽ. Nên `arm()` cất
   * `userId` vào storage lúc còn biết tên, và đây là chỗ đọc lại. Tên đọc từ storage phải khớp với CHÍNH instance này (`idFromName(tên).equals(id)`): một
   * giá trị bị ghi nhầm chỗ không khiến instance này chạy thay người khác (hàng D1 và hộp luôn theo `userId` này).
   */
  private async userId(): Promise<string | null> {
    if (this.ctx.id.name) return this.ctx.id.name;
    const stored = await this.ctx.storage.get<unknown>("userId");
    if (typeof stored !== "string" || stored === "") return null;
    return this.env.JOB_AUTO.idFromName(stored).equals(this.ctx.id) ? stored : null;
  }

  /**
   * Đặt báo thức theo `nextRunAt` và ghi giờ thật vào `jobs_auto.next_run_at` (route PUT chỉ ghi giờ tạm). Gọi khi bật hay sửa, và sau mỗi lượt chạy.
   * Không có hàng hay hàng đã tạm dừng thì gỡ báo thức thay vì đặt: tắt giữa chừng không để lại báo thức mồ côi.
   */
  async arm(): Promise<void> {
    const userId = await this.userId();
    if (!userId) return;
    let row: { status: string } | null | undefined;
    try {
      row = await this.env.DB.prepare("SELECT status FROM jobs_auto WHERE user_id = ?").bind(userId).first<{ status: string }>();
    } catch (err) {
      // D1 hỏng thì vẫn đặt báo thức (không biết hàng còn hay không): runAuto kiểm lại hàng, nên báo thức thừa chỉ là một lần không làm gì.
      warn("auto_arm_read", err);
    }
    if (row === null) {
      // Hàng đã mất (tắt mà `disarm` hỏng lúc đó, route nuốt lỗi): dọn nốt cả storage chứ không chỉ gỡ báo thức, kẻo bảng `seen` mồ côi mãi.
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      return;
    }
    if (row && row.status !== "on") {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const at = nextRunAt(userId, Date.now());
    await this.ctx.storage.put("userId", userId); // xem `userId()`: để `alarm()` không phải trông vào `ctx.id.name`
    await this.ctx.storage.setAlarm(at);
    try {
      await this.env.DB.prepare("UPDATE jobs_auto SET next_run_at = ? WHERE user_id = ?").bind(at, userId).run();
    } catch (err) {
      warn("auto_arm_write", err);
    }
  }

  /** Tắt: gỡ báo thức và xóa sạch storage (bảng `seen`). Hàng D1 và hộp do route xóa trước. */
  async disarm(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    try {
      const userId = await this.userId();
      if (userId) {
        await this.runner(userId, { env: this.env, now: Date.now(), sql: this.ctx.storage.sql, ...this.overrides });
      }
    } catch (err) {
      warn("auto_alarm", err);
    }
    // Đặt lại cho ngày kế (arm tự bỏ qua khi đã tắt hay tạm dừng). Báo thức mất thì cron tuần (`scheduled.ts`) dựng lại.
    try {
      await this.arm();
    } catch (err) {
      warn("auto_alarm_rearm", err);
    }
  }
}
