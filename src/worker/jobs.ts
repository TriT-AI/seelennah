import { Hono } from "hono";
import { matches, PATTERN, readBody } from "./input";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

const MAX_SLOTS = 200;

/**
 * Một câu SQL duy nhất vừa kiểm `version`, vừa áp trần 200 ô, vừa ghi. Không đọc trước rồi mới ghi,
 * nên hai máy ghi cùng lúc không thể cùng thắng (lost update), và nhiều request "ô mới" song song
 * không thể cùng lọt qua trần.
 *
 * - SELECT chỉ ra hàng khi: ô đã có (để ghi đè), hoặc ô mới (`version` = 0) mà người này còn dưới 200 ô.
 *   Ô chưa có mà `version` khác 0 thì không ra hàng, nên không bao giờ tạo ô.
 * - Hàng ra rồi mà trùng khóa (ô đã có) thì rơi vào DO UPDATE, và chỉ ghi khi `version` còn khớp.
 * - `user_id` luôn là tham số ?1 lấy từ phiên: đếm ô, tìm ô và ghi đều giới hạn trong ô của người gọi.
 */
const WRITE = `
INSERT INTO jobs_slot (user_id, slot, box, version)
SELECT ?1, ?2, ?3, ?4 + 1
WHERE EXISTS (SELECT 1 FROM jobs_slot WHERE user_id = ?1 AND slot = ?2)
   OR (?4 = 0 AND (SELECT COUNT(*) FROM jobs_slot WHERE user_id = ?1) < ?5)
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
    const { meta } = await c.env.DB.prepare(WRITE).bind(userId, slot, box, version, MAX_SLOTS).run();
    if (meta.changes > 0) return c.json({ version: version + 1 });

    // Không ghi được. Chỉ để chọn đúng lý do trả về: ô đã có hoặc version khác 0 thì là stale;
    // ô chưa có, version 0 mà vẫn bị từ chối thì chỉ còn do đủ 200 ô. Việc ghi đã bị từ chối nên đọc thêm ở đây vô hại.
    const exists = await c.env.DB.prepare("SELECT 1 AS x FROM jobs_slot WHERE user_id = ? AND slot = ?").bind(userId, slot).first();
    return c.json({ error: exists || version !== 0 ? "stale" : "full" }, 409);
  })

  .delete("/jobs/slots", async (c) => {
    await c.env.DB.prepare("DELETE FROM jobs_slot WHERE user_id = ?").bind(c.get("userId")).run();
    return c.json({ ok: true });
  });
