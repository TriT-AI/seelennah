import { Hono } from "hono";
import { requireUser } from "./session";
import { listSlots, putSlot } from "./slots";
import type { AppEnv } from "./types";

/**
 * Bản sao tiến độ học (docs/protocol.md, "Tiến độ học"). Server chỉ giữ bản mã, không có khóa.
 * Trần mỗi người: học hết 7 chủ đề hiện có mất khoảng 100.000 ký tự trong 8 ô. Trần nhân số tài khoản là chỗ một kẻ
 * phá có thể chiếm trong 500 MB của D1, nên đừng nới khi chưa cần.
 */
const LIMITS = { slots: 32, chars: 200_000 };

export const study = new Hono<AppEnv>()
  .use("/study/*", requireUser)
  .get("/study", (c) => listSlots(c, "study_slot"))
  .put("/study/:slot", (c) => putSlot(c, "study_slot", LIMITS))
  .delete("/study", async (c) => {
    await c.env.DB.prepare("DELETE FROM study_slot WHERE user_id = ?").bind(c.get("userId")).run();
    return c.json({ ok: true });
  });
