import { Hono } from "hono";
import { wipeRuns } from "./aiRuns";
import { matches, PATTERN, readBody } from "./input";
import { disableAuto } from "./jobsAuto";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

/**
 * Hai trần, đều tính riêng từng người. D1 gói miễn phí chỉ 500 MB cho cả database, và khi đầy thì
 * mọi lần ghi của mọi người đều hỏng (đăng nhập, đăng ký, ghép cặp). Đăng ký mở (50 tài khoản/ngày),
 * nên kẻ tấn công có thể lấp từng tài khoản: 32 ô x 45.000 ký tự = 1,4 MB, tối đa 400.000 ký tự (400 KB) mỗi người.
 * App dùng 9 ô cố định (ai, cv, answers, profile, settings, contact, drafts, tracker, written) và tối đa 20 bản soạn (draft:<id>): 29 trong 32 ô.
 * Còn 3 ô trống cho các ô sau này; thêm ô cố định mới thì phải tính lại với MAX_DRAFTS (src/jobs/draft.ts).
 */
const MAX_SLOTS = 32;
const MAX_USER_CHARS = 400_000;

/**
 * Một câu SQL duy nhất vừa kiểm `version`, vừa áp hai trần (32 ô, 400.000 ký tự), vừa ghi. Không đọc trước
 * rồi mới ghi, nên hai máy ghi cùng lúc không thể cùng thắng (lost update), và nhiều request song song
 * không thể cùng lọt qua trần.
 *
 * - SELECT chỉ ra hàng khi cả hai điều kiện đúng:
 *   (1) ô đã có (để ghi đè), hoặc ô mới (`version` = 0) mà người này còn dưới 32 ô. Ô chưa có mà
 *       `version` khác 0 thì không ra hàng, nên không bao giờ tạo ô.
 *   (2) tổng ký tự của các ô KHÁC của người này, cộng hộp mới, không quá 400.000. Loại chính ô đang ghi
 *       (`slot <> ?2`) để ghi đè cùng cỡ ở sát trần vẫn được, không bị đếm hai lần.
 *   Độ dài do SQLite tính từ chính hộp đã lưu, không tin con số nào máy gửi lên.
 * - Hàng ra rồi mà trùng khóa (ô đã có) thì rơi vào DO UPDATE, và chỉ ghi khi `version` còn khớp.
 * - `user_id` luôn là tham số ?1 lấy từ phiên: đếm ô, cộng ký tự, tìm ô và ghi đều giới hạn trong ô của người gọi.
 */
const WRITE = `
INSERT INTO jobs_slot (user_id, slot, box, version)
SELECT ?1, ?2, ?3, ?4 + 1
WHERE (EXISTS (SELECT 1 FROM jobs_slot WHERE user_id = ?1 AND slot = ?2)
       OR (?4 = 0 AND (SELECT COUNT(*) FROM jobs_slot WHERE user_id = ?1) < ?5))
  AND (SELECT COALESCE(SUM(length(box)), 0) FROM jobs_slot WHERE user_id = ?1 AND slot <> ?2) + length(?3) <= ?6
ON CONFLICT (user_id, slot) DO UPDATE SET box = excluded.box, version = jobs_slot.version + 1
WHERE jobs_slot.version = ?4`;

export const jobs = new Hono<AppEnv>()
  .use("/jobs/*", requireUser)

  .get("/jobs/slots", async (c) => {
    const { results } = await c.env.DB.prepare("SELECT slot, box, version FROM jobs_slot WHERE user_id = ?")
      .bind(c.get("userId")).all<{ slot: string; box: string; version: number }>();
    return c.json({ slots: results });
  })

  .put("/jobs/slots/:slot", async (c) => {
    const slot = c.req.param("slot"), { box, version } = await readBody(c);
    // `version + 1` cũng phải còn là số nguyên an toàn, nếu không số sẽ bị làm tròn và hai bản trùng nhau.
    if (!matches(slot, PATTERN.jobSlot) || !matches(box, PATTERN.jobBox)
      || typeof version !== "number" || !Number.isSafeInteger(version + 1) || version < 0) {
      return c.json({ error: "invalid" }, 400);
    }
    const userId = c.get("userId");
    const { meta } = await c.env.DB.prepare(WRITE).bind(userId, slot, box, version, MAX_SLOTS, MAX_USER_CHARS).run();
    if (meta.changes > 0) return c.json({ version: version + 1 });

    // Không ghi được. Chỉ để chọn đúng lý do trả về; việc ghi đã bị từ chối nên đọc thêm ở đây vô hại.
    // Version không khớp (ô đã có mà khác version, hoặc ô chưa có mà version khác 0) là stale, vì máy phải
    // tải lại trước. Version khớp mà vẫn bị từ chối thì chỉ còn do trần: đủ 32 ô, hoặc quá 400.000 ký tự.
    const current = await c.env.DB.prepare("SELECT version FROM jobs_slot WHERE user_id = ? AND slot = ?").bind(userId, slot).first<{ version: number }>();
    return c.json({ error: (current?.version ?? 0) === version ? "full" : "stale" }, 409);
  })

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
