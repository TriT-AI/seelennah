import type { Context } from "hono";
import { matches, PATTERN, readBody } from "./input";
import type { AppEnv } from "./types";

/**
 * Ô dữ liệu đã mã hóa của từng người, dùng chung cho Tìm việc và tiến độ học. Hai bảng cùng dạng:
 * (user_id, slot, box, version), khóa chính (user_id, slot).
 *
 * Tên bảng ghép thẳng vào câu SQL (D1 không nhận tên bảng làm tham số), nên chỉ được là một trong hai hằng này
 * và không bao giờ lấy từ request.
 */
type SlotTable = "jobs_slot" | "study_slot";
/** Trần mỗi người: số ô, và tổng ký tự của mọi hộp. */
type Limits = { slots: number; chars: number };

/**
 * Một câu SQL duy nhất vừa kiểm `version`, vừa áp hai trần, vừa ghi. Không đọc trước
 * rồi mới ghi, nên hai máy ghi cùng lúc không thể cùng thắng (lost update), và nhiều request song song
 * không thể cùng lọt qua trần.
 *
 * - SELECT chỉ ra hàng khi cả hai điều kiện đúng:
 *   (1) ô đã có (để ghi đè), hoặc ô mới (`version` = 0) mà người này còn dưới trần số ô. Ô chưa có mà
 *       `version` khác 0 thì không ra hàng, nên không bao giờ tạo ô.
 *   (2) tổng ký tự của các ô KHÁC của người này, cộng hộp mới, không quá trần ký tự. Loại chính ô đang ghi
 *       (`slot <> ?2`) để ghi đè cùng cỡ ở sát trần vẫn được, không bị đếm hai lần.
 *   Độ dài do SQLite tính từ chính hộp đã lưu, không tin con số nào máy gửi lên.
 * - Hàng ra rồi mà trùng khóa (ô đã có) thì rơi vào DO UPDATE, và chỉ ghi khi `version` còn khớp.
 * - `user_id` luôn là tham số ?1 lấy từ phiên: đếm ô, cộng ký tự, tìm ô và ghi đều giới hạn trong ô của người gọi.
 */
const write = (table: SlotTable) => `
INSERT INTO ${table} (user_id, slot, box, version)
SELECT ?1, ?2, ?3, ?4 + 1
WHERE (EXISTS (SELECT 1 FROM ${table} WHERE user_id = ?1 AND slot = ?2)
       OR (?4 = 0 AND (SELECT COUNT(*) FROM ${table} WHERE user_id = ?1) < ?5))
  AND (SELECT COALESCE(SUM(length(box)), 0) FROM ${table} WHERE user_id = ?1 AND slot <> ?2) + length(?3) <= ?6
ON CONFLICT (user_id, slot) DO UPDATE SET box = excluded.box, version = ${table}.version + 1
WHERE ${table}.version = ?4`;

/** Mọi ô của người gọi. */
export async function listSlots(c: Context<AppEnv>, table: SlotTable) {
  const { results } = await c.env.DB.prepare(`SELECT slot, box, version FROM ${table} WHERE user_id = ?`)
    .bind(c.get("userId")).all<{ slot: string; box: string; version: number }>();
  return c.json({ slots: results });
}

/** Ghi một ô của người gọi. Route phải có tham số `:slot`. */
export async function putSlot(c: Context<AppEnv>, table: SlotTable, limits: Limits) {
  const slot = c.req.param("slot"), { box, version } = await readBody(c);
  // `version + 1` cũng phải còn là số nguyên an toàn, nếu không số sẽ bị làm tròn và hai bản trùng nhau.
  if (!matches(slot, PATTERN.jobSlot) || !matches(box, PATTERN.jobBox)
    || typeof version !== "number" || !Number.isSafeInteger(version + 1) || version < 0) {
    return c.json({ error: "invalid" }, 400);
  }
  const userId = c.get("userId");
  const { meta } = await c.env.DB.prepare(write(table)).bind(userId, slot, box, version, limits.slots, limits.chars).run();
  if (meta.changes > 0) return c.json({ version: version + 1 });

  // Không ghi được. Chỉ để chọn đúng lý do trả về; việc ghi đã bị từ chối nên đọc thêm ở đây vô hại.
  // Version không khớp (ô đã có mà khác version, hoặc ô chưa có mà version khác 0) là stale, vì máy phải
  // tải lại trước. Version khớp mà vẫn bị từ chối thì chỉ còn do trần.
  const current = await c.env.DB.prepare(`SELECT version FROM ${table} WHERE user_id = ? AND slot = ?`).bind(userId, slot).first<{ version: number }>();
  return c.json({ error: (current?.version ?? 0) === version ? "full" : "stale" }, 409);
}
