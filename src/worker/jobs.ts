import { Hono } from "hono";
import { wipeRuns } from "./aiRuns";
import { matches, PATTERN, readBody } from "./input";
import { disableAuto } from "./jobsAuto";
import { requireUser } from "./session";
import { listSlots, putSlot } from "./slots";
import type { AppEnv } from "./types";

/**
 * Hai trần, đều tính riêng từng người. D1 gói miễn phí chỉ 500 MB cho cả database, và khi đầy thì
 * mọi lần ghi của mọi người đều hỏng (đăng nhập, đăng ký, ghép cặp). Đăng ký mở (50 tài khoản/ngày),
 * nên kẻ tấn công có thể lấp từng tài khoản: 32 ô x 45.000 ký tự = 1,4 MB, tối đa 400.000 ký tự (400 KB) mỗi người.
 * App dùng 9 ô cố định (ai, cv, answers, profile, settings, contact, drafts, tracker, written) và tối đa 20 bản soạn (draft:<id>): 29 trong 32 ô.
 * Còn 3 ô trống cho các ô sau này; thêm ô cố định mới thì phải tính lại với MAX_DRAFTS (src/jobs/draft.ts).
 */
const LIMITS = { slots: 32, chars: 400_000 };

export const jobs = new Hono<AppEnv>()
  .use("/jobs/*", requireUser)

  .get("/jobs/slots", (c) => listSlots(c, "jobs_slot"))

  .put("/jobs/slots/:slot", (c) => putSlot(c, "jobs_slot", LIMITS))

  /**
   * Xóa MỘT ô, đúng `version`. Một câu SQL có `user_id` từ phiên: biết `slot` của người khác cũng không chạm được ô của họ
   * (câu không khớp hàng nào). `version` bắt buộc khớp, để máy cũ không xóa bản mà máy kia vừa sửa.
   * Ô đã không còn thì coi là xong (xóa lặp lại không lỗi); ô còn mà `version` khác thì `stale`.
   */
  .delete("/jobs/slots/:slot", async (c) => {
    const slot = c.req.param("slot"), { version } = await readBody(c);
    if (!matches(slot, PATTERN.jobSlot) || typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
      return c.json({ error: "invalid" }, 400);
    }
    const userId = c.get("userId");
    const { meta } = await c.env.DB.prepare("DELETE FROM jobs_slot WHERE user_id = ?1 AND slot = ?2 AND version = ?3").bind(userId, slot, version).run();
    if (meta.changes > 0) return c.json({ ok: true });
    const current = await c.env.DB.prepare("SELECT version FROM jobs_slot WHERE user_id = ? AND slot = ?").bind(userId, slot).first<{ version: number }>();
    return current ? c.json({ error: "stale" }, 409) : c.json({ ok: true });
  })

  /** Xóa hết ô thì không còn hồ sơ nào để chạy tự động: tắt Tự động và xóa hộp "Việc mới" của người này luôn. */
  .delete("/jobs/slots", async (c) => {
    await c.env.DB.prepare("DELETE FROM jobs_slot WHERE user_id = ?").bind(c.get("userId")).run();
    await disableAuto(c.env, c.get("userId"));
    // Đường này chỉ có hạn mức theo IP, mà mỗi lần dọn là một request Durable Object. Hết hạn mức thì thôi: hộp là bản mã, tự hết hạn sau một giờ.
    if ((await c.env.RUN_LIMIT.limit({ key: c.get("userId") })).success) await wipeRuns(c.env, c.get("userId"));
    return c.json({ ok: true });
  });
