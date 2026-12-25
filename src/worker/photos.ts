import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { MAX_PHOTO_BYTES } from "../chat/media";
import { PATTERN, matches } from "./input";
import { photoLimit } from "./security";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

/** Phòng đang hoạt động của người gọi, lấy từ phiên: máy không được tự khai phòng, nên không hỏi được ảnh của cặp khác. */
async function room(c: Context<AppEnv>) {
  const row = await c.env.DB.prepare("SELECT room_id FROM active_members WHERE user_id = ?").bind(c.get("userId")).first<{ room_id: string }>();
  return row && c.env.ROOMS.getByName(row.room_id);
}

/**
 * Ảnh trong chat. Server chỉ nhận và trả một khối byte đã mã hóa, không biết đó là ảnh gì và không kiểm được: việc kiểm (đúng là JPEG, cỡ
 * hợp lý) là của máy nhận, sau khi mở. Đi qua HTTP chứ không qua WebSocket, để ảnh lớn không chặn tin nhắn xếp sau.
 */
export const photos = new Hono<AppEnv>()
  .post("/room/photos", requireUser, photoLimit, bodyLimit({ maxSize: MAX_PHOTO_BYTES, onError: (c) => c.json({ error: "too_large" }, 413) }), async (c) => {
    const id = c.req.query("id");
    if (!matches(id, PATTERN.photoId)) return c.json({ error: "invalid" }, 400);
    const stub = await room(c);
    if (!stub) return c.json({ error: "not_found" }, 404);
    const data = await c.req.arrayBuffer();
    if (data.byteLength < 40) return c.json({ error: "invalid" }, 400); // ngắn hơn nonce và tag
    const result = await stub.putPhoto(c.get("userId"), id, data);
    if (result === "ok") return c.json({ ok: true });
    if (result === "gone") return c.json({ error: "not_found" }, 404);
    return c.json({ error: result === "quota" ? "photo_quota" : "photo_full" }, 409);
  })

  .get("/room/photos/:id", requireUser, photoLimit, async (c) => {
    const id = c.req.param("id");
    const data = matches(id, PATTERN.photoId) ? await (await room(c))?.getPhoto(id) : null;
    if (!data) return c.json({ error: "not_found" }, 404);
    return c.body(data, 200, { "Content-Type": "application/octet-stream" });
  })

  .delete("/room/photos/:id", requireUser, photoLimit, async (c) => {
    const id = c.req.param("id");
    if (!matches(id, PATTERN.photoId)) return c.json({ error: "invalid" }, 400);
    await (await room(c))?.deletePhoto(c.get("userId"), id);
    return c.json({ ok: true });
  });
