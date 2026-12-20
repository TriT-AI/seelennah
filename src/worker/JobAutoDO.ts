import { DurableObject } from "cloudflare:workers";
import type { Bindings } from "./types";

/**
 * Báo thức hằng ngày của Tự động: mỗi người một instance, tên = `userId`.
 *
 * Task 3 chỉ dựng cái khung để route `/api/jobs/auto` gọi được `arm()` (khi bật hay sửa) và `disarm()` (khi tắt, xóa ô,
 * xóa tài khoản). Hai hàm này RỖNG có chủ ý: Task 4 bổ sung (đặt báo thức theo `nextRunAt`, `alarm()` gọi `runAuto`,
 * `disarm()` xóa báo thức và `deleteAll`). Rỗng thì an toàn: không có báo thức nên không gọi AI, không giữ gì.
 */
export class JobAutoDO extends DurableObject<Bindings> {
  /** Task 4 bổ sung. */
  async arm(): Promise<void> {}

  /** Task 4 bổ sung. */
  async disarm(): Promise<void> {}
}
