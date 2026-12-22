import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { parseKek, sealAuto, sealInbox } from "../crypto/autoBox";
import { type Bytes, fromBase64Url, toBase64Url, utf8 } from "../crypto/encoding";
import { parseLeanProfile } from "../jobs/profile";
import { queryPairs } from "../jobs/search";
import { isAllowedAiUrl } from "./ai";
import { dayOf } from "./autoSchedule";
import { matches, PATTERN, readBody } from "./input";
import { autoLimit, inboxLimit } from "./security";
import { requireUser } from "./session";
import type { AppEnv, Bindings } from "./types";

/**
 * API Tự động: người dùng bật thì mỗi ngày server tự tìm tin, nhờ AI CỦA HỌ chấm, niêm phong kết quả vào hộp "Việc mới"
 * (xem docs/protocol.md, mục "Tự động"). Đây là chỗ DUY NHẤT server giữ bí mật (token AI, URL, hồ sơ gọn) lâu hơn một request,
 * nên mọi chỗ ở đây xoay quanh ba việc: bí mật chỉ ở dạng bản mã `sealed` (khóa dẫn xuất từ Worker secret JOBS_KEK),
 * không bao giờ quay lại trong phản hồi hay log, và mọi truy vấn đều có `user_id` lấy từ phiên.
 *
 * Thứ tự là luật: đăng nhập, rồi hạn mức theo người dùng, rồi trần thân, rồi mới kiểm khuôn và chạm D1.
 */
const MAX_BODY = 4 * 1024;
export const MAX_CAP = 30;
const MAX_INBOX = 100;
const MAX_DELETE = 50;
const KEYS = ["aiUrl", "aiToken", "model", "profile", "boxPublicKey", "dailyCap"];
const TOKEN = /^[\x21-\x7E]{8,512}$/; // cùng luật với POST /api/ai
const MODEL = /^[\w.:\/-]{1,100}$/; // cùng luật với POST /api/ai
const BOX_ID = /^[\w-]{16,32}$/;

/**
 * Tính năng bật khi và chỉ khi có đủ ba thứ: trần số người > 0 (mặc định "0" = tắt, chủ dự án đo rồi mới bật), KEK đúng 32 byte,
 * và phiên bản KEK là số nguyên >= 1. Thiếu hay hỏng bất kỳ thứ nào thì tắt, không đoán giá trị thay thế (KEK hỏng mà vẫn
 * mã hóa thì bí mật của người dùng nằm dưới một khóa yếu).
 */
export function autoConfig(env: Bindings): { max: number; kek: Bytes; version: number } | null {
  const count = (v: unknown) => (typeof v === "string" && /^\d{1,6}$/.test(v) ? Number(v) : 0);
  const max = count(env.JOBS_AUTO_MAX), version = count(env.JOBS_KEK_VERSION), kek = parseKek(env.JOBS_KEK);
  return max >= 1 && version >= 1 && kek ? { max, kek, version } : null;
}

/**
 * Một câu SQL duy nhất vừa kiểm trần số người, vừa ghi. Không đếm trước rồi mới chèn, nên hai người bật cùng lúc khi chỉ còn
 * một chỗ không thể cùng thắng (D1 chạy từng câu nguyên vẹn).
 *
 * - SELECT chỉ ra hàng khi: người này đã có hàng (được sửa dù trần đã đầy hay đã bị hạ), hoặc tổng số hàng còn dưới `?8`.
 *   Không ra hàng thì không ghi gì: `changes = 0`, route trả 409 `full`.
 * - Hàng ra rồi mà trùng `user_id` thì rơi vào DO UPDATE: đặt lại bí mật, khóa, trần ngày, trạng thái `on`, xóa lỗi và số lần lỗi.
 *   KHÔNG đụng `last_run_day`, `last_run_at`, `last_count`, `created_at`: bật/sửa lại trong ngày không được mở thêm một lượt gọi AI
 *   (mỗi lượt tốn tiền người dùng; mỗi ngày tối đa một lần chạy, xem protocol.md).
 * - Hàng MỚI nhận sẵn `last_run_day` = hôm nay (UTC, `?9`): xóa rồi bật lại trong ngày làm mất hàng cũ và `last_run_day` của nó, nên nếu hàng mới
 *   để rỗng thì mỗi lần bật/tắt/bật mở thêm một lượt AI (tiền của người dùng) bất cứ khi nào có đường gọi `runAuto` sớm hơn giờ báo thức.
 *   Hệ quả: lượt chạy đầu tiên luôn là ngày mai (người bật lúc 01:00 UTC không nhận lượt 03:00 hôm nay); chấp nhận, đổi lấy một luật đơn giản.
 * - `next_run_at`: hàng MỚI nhận giờ ghi tạm (`?7`), rồi `JobAutoDO.arm()` đặt giờ báo thức thật và cập nhật lại. Hàng đã có thì GIỮ nguyên giờ của nó:
 *   route chỉ `arm()` khi hàng mới hay vừa từ `paused` sang `on` (xem dưới), nên nếu DO UPDATE ghi đè bằng giờ tạm thì giờ thật mất mà không ai đặt lại.
 * - `user_id` là `?1` lấy từ phiên.
 */
const WRITE = `
INSERT INTO jobs_auto (user_id, sealed, kek_version, box_public_key, own_host, daily_cap, status, next_run_at, created_at, last_run_day)
SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'on', ?7, ?7, ?9
WHERE EXISTS (SELECT 1 FROM jobs_auto WHERE user_id = ?1)
   OR (SELECT COUNT(*) FROM jobs_auto) < ?8
ON CONFLICT (user_id) DO UPDATE SET
  sealed = excluded.sealed, kek_version = excluded.kek_version, box_public_key = excluded.box_public_key,
  own_host = excluded.own_host, daily_cap = excluded.daily_cap, status = 'on', last_error = NULL, fail_count = 0`;

/** Khóa công khai đúng 32 byte, đúng cách viết duy nhất, và niêm phong thử được (từ chối điểm bậc thấp, nơi mọi người đoán được khóa hộp). */
export async function validBoxKey(value: unknown, userId: string): Promise<Bytes | null> {
  if (!matches(value, PATTERN.key)) return null;
  const bytes = fromBase64Url(value);
  if (bytes.length !== 32 || toBase64Url(bytes) !== value) return null;
  try {
    await sealInbox(bytes, userId, "probe-0123456789ab", utf8("x"));
  } catch {
    return null;
  }
  return bytes;
}

/**
 * Tắt Tự động của MỘT người: xóa hàng và mọi hộp, rồi gỡ báo thức. Dùng chung cho `DELETE /jobs/auto`, `DELETE /jobs/slots` (xóa hết
 * ô thì không còn hồ sơ để chạy) và `DELETE /account`. Xóa D1 trước, gỡ báo thức sau: nếu bước sau hỏng, báo thức còn sót chỉ
 * thấy không còn hàng và bỏ qua (`arm()` dọn nốt storage), nên không gọi AI. Chỉ log `err.name`.
 *
 * Chỉ gọi Durable Object khi THẬT SỰ có hàng để tắt. Mỗi lần gọi là một request DO (gói miễn phí: 100.000 mỗi ngày, dùng chung với chat),
 * mà `DELETE /jobs/slots` chỉ có hạn mức theo IP: nếu mọi lần gọi đều đánh thức một DO thì một tài khoản chưa từng bật Tự động cũng đốt được
 * hạn mức chung. Người chưa bật thì không có báo thức hay `seen` nào để dọn.
 */
export async function disableAuto(env: Bindings, userId: string): Promise<void> {
  const [, removed] = await env.DB.batch([
    env.DB.prepare("DELETE FROM jobs_inbox WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM jobs_auto WHERE user_id = ?").bind(userId),
  ]);
  if (removed!.meta.changes === 0) return;
  try {
    await env.JOB_AUTO.getByName(userId).disarm();
  } catch (err) {
    console.error(err instanceof Error ? err.name : "disarm_failed");
  }
}

const tooLarge = bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: "too_large" }, 413) });

export const jobsAuto = new Hono<AppEnv>()
  .use("/jobs/auto", requireUser, autoLimit, tooLarge)
  // ĐỌC hộp (tới 100 hàng D1 mỗi lần) dùng hạn mức hẹp `autoLimit`; chỉ XÓA hộp (một câu DELETE theo id) dùng hạn mức rộng `inboxLimit`.
  // Số liệu ở docs/protocol.md, "Giới hạn đã biết": 200 hàng (trần cũ) x 60 lần/phút x 1440 phút = 17,3 triệu hàng đọc mỗi ngày, gấp ba lần gói miễn phí.
  .use("/jobs/inbox", requireUser, autoLimit, tooLarge)
  .use("/jobs/inbox/delete", requireUser, inboxLimit, tooLarge)

  /**
   * Không bao giờ trả token, URL, model hay hồ sơ: chỉ trạng thái. `last_error` do server đặt, luôn là mã cố định.
   * Công tắc tắt thì chỉ nói `{available:false, enabled:<người này còn hàng không>}`, không phơi trạng thái. Vì sao vẫn phải nói `enabled`:
   * lúc chủ dự án tắt vì sự cố là lúc người dùng muốn rút token về; nếu GET chỉ trả "không có" thì giao diện ẩn hẳn mục Tự động và không ai
   * bấm được "Tắt" (DELETE vẫn chạy khi tắt, nhưng không còn nút để gọi). Chỉ biết "có hàng hay không" của CHÍNH mình, nên không rò gì.
   */
  .get("/jobs/auto", async (c) => {
    if (!autoConfig(c.env)) {
      const has = await c.env.DB.prepare("SELECT 1 AS one FROM jobs_auto WHERE user_id = ?").bind(c.get("userId")).first();
      return c.json({ available: false, enabled: has !== null });
    }
    const row = await c.env.DB.prepare("SELECT status, daily_cap, last_run_at, last_count, last_error FROM jobs_auto WHERE user_id = ?")
      .bind(c.get("userId")).first<{ status: "on" | "paused"; daily_cap: number; last_run_at: number | null; last_count: number; last_error: string | null }>();
    if (!row) return c.json({ available: true, enabled: false });
    return c.json({
      available: true, enabled: true, status: row.status, dailyCap: row.daily_cap,
      lastRunAt: row.last_run_at, lastCount: row.last_count, lastError: row.last_error,
    });
  })

  .put("/jobs/auto", async (c) => {
    const cfg = autoConfig(c.env);
    if (!cfg) return c.json({ error: "auto_off" }, 503);

    const body = await readBody(c), userId = c.get("userId");
    const { aiUrl, aiToken, model, dailyCap } = body;
    // Trường lạ thì từ chối cả thân: không âm thầm bỏ, để không gì lạ đi tiếp vào bản mã.
    const profile = parseLeanProfile(body.profile);
    const ownHost = new URL(c.req.url).hostname;
    if (
      Object.keys(body).some((key) => !KEYS.includes(key))
      || typeof aiUrl !== "string" || !isAllowedAiUrl(aiUrl, ownHost)
      || !matches(aiToken, TOKEN) || !matches(model, MODEL) || !profile
      // Hồ sơ không ra cặp truy vấn nào (không chức danh) thì không bao giờ có gì để chạy, không bao giờ lỗi, nên không bao giờ bị cron xóa:
      // một hàng `on` như vậy giữ chỗ JOBS_AUTO_MAX vĩnh viễn với giá 0. Từ chối ngay ở cổng vào.
      || queryPairs(profile).length === 0
      || typeof dailyCap !== "number" || !Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > MAX_CAP
    ) return c.json({ error: "invalid" }, 400);
    if (!(await validBoxKey(body.boxPublicKey, userId))) return c.json({ error: "invalid" }, 400);

    // Niêm phong hồ sơ ĐÃ CHUẨN HÓA (không phải bản thô của máy gửi). Từ đây token và URL chỉ còn trong `sealed`.
    // `boxPublicKey`, `ownHost`, `dailyCap` cũng vào đó (AES-GCM xác thực): các cột cùng tên ở D1 chỉ là bản sao dạng rõ, ai chỉ có quyền
    // ghi D1 sửa chúng thì autoRun thấy lệch và tạm dừng (docs/protocol.md, "Vì sao boxPublicKey, ownHost, dailyCap nằm TRONG sealed").
    const sealed = await sealAuto(cfg.kek, userId, cfg.version, {
      aiUrl, aiToken, model, profile, boxPublicKey: body.boxPublicKey as string, ownHost, dailyCap,
    });
    const now = Date.now();
    // Đọc trạng thái CŨ trước khi ghi: chỉ hàng mới hay hàng vừa `paused` -> `on` cần đặt báo thức. Hàng `on` đã có báo thức (giờ cố định theo userId),
    // sửa cấu hình không đổi giờ; nếu mọi PUT đều `arm()` thì mỗi lần là một request Durable Object (kèm 2 lần ghi D1) mà `AUTO_LIMIT` cho 10 lần mỗi phút.
    const before = await c.env.DB.prepare("SELECT status FROM jobs_auto WHERE user_id = ?").bind(userId).first<{ status: string }>();
    const { meta } = await c.env.DB.prepare(WRITE)
      .bind(userId, sealed, cfg.version, body.boxPublicKey, ownHost, dailyCap, now, cfg.max, dayOf(now)).run();
    if (meta.changes === 0) return c.json({ error: "full" }, 409);

    // Hàng đã ghi. Đặt báo thức hỏng thì vẫn coi là bật: cron tuần (`scheduled.ts`) dựng lại báo thức bị mất. Chỉ log `err.name`.
    if (before?.status !== "on") {
      try {
        await c.env.JOB_AUTO.getByName(userId).arm();
      } catch (err) {
        console.error(err instanceof Error ? err.name : "arm_failed");
      }
    }
    return c.json({ ok: true });
  })

  /** Luôn chạy được, kể cả khi tính năng đã tắt: người dùng phải xóa được dữ liệu của mình. Chưa bật cũng 200. */
  .delete("/jobs/auto", async (c) => {
    await disableAuto(c.env, c.get("userId"));
    return c.json({ ok: true });
  })

  .get("/jobs/inbox", async (c) => {
    const { results } = await c.env.DB.prepare(
      "SELECT id, sealed AS box, created_at AS createdAt FROM jobs_inbox WHERE user_id = ? ORDER BY created_at DESC, id LIMIT ?",
    ).bind(c.get("userId"), MAX_INBOX).all<{ id: string; box: string; createdAt: number }>();
    return c.json({ boxes: results });
  })

  /** Chỉ xóa hàng của mình: `user_id` từ phiên nằm trong câu SQL, biết `id` của người khác cũng không xóa được gì. */
  .post("/jobs/inbox/delete", async (c) => {
    const { ids } = await readBody(c);
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_DELETE || !ids.every((id) => matches(id, BOX_ID))) {
      return c.json({ error: "invalid" }, 400);
    }
    const marks = ids.map((_, i) => `?${i + 2}`).join(",");
    await c.env.DB.prepare(`DELETE FROM jobs_inbox WHERE user_id = ?1 AND id IN (${marks})`).bind(c.get("userId"), ...ids).run();
    return c.json({ ok: true });
  });
