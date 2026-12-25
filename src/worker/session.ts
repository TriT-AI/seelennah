import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { randomBytes, sha256, toBase64Url, utf8 } from "../crypto/encoding";
import { wipeRuns } from "./aiRuns";
import type { AppEnv } from "./types";

const COOKIE = "__Host-session";
const LIFETIME_S = 30 * 86_400;
const RECENT_MS = 5 * 60_000;

const cookieOptions = { path: "/", secure: true, httpOnly: true, sameSite: "Strict" } as const;

/** Database chỉ lưu hash: ai lấy được database cũng không đăng nhập được. */
export const hashToken = async (token: string) => toBase64Url(await sha256(utf8(token)));

/** Đăng nhập. Mỗi tài khoản một phiên, nên phiên và kết nối của máy cũ bị ngắt. */
export async function startSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const token = toBase64Url(randomBytes(32));
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT OR REPLACE INTO sessions (user_id, token_hash, created_at, expires_at) VALUES (?,?,?,?)")
      .bind(userId, await hashToken(token), now, now + LIFETIME_S * 1000),
    c.env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").bind(userId),
  ]);
  await disconnect(c, userId);
  setCookie(c, COOKIE, token, { ...cookieOptions, maxAge: LIFETIME_S });
}

export async function endSession(c: Context<AppEnv>, userId: string): Promise<void> {
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId),
    c.env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").bind(userId),
  ]);
  await disconnect(c, userId);
  await wipeRuns(c.env, userId); // lượt AI đang giữ hộ không được chạy tiếp cho người đã đăng xuất
  clearSessionCookie(c);
}

export const clearSessionCookie = (c: Context) => setCookie(c, COOKIE, "", { ...cookieOptions, maxAge: 0 });

async function disconnect(c: Context<AppEnv>, userId: string) {
  const row = await c.env.DB.prepare("SELECT room_id FROM active_members WHERE user_id = ?")
    .bind(userId).first<{ room_id: string }>();
  if (row) await c.env.ROOMS.getByName(row.room_id).kick(userId);
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, COOKIE);
  const row = token && (await c.env.DB
    .prepare("SELECT user_id, created_at FROM sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await hashToken(token), Date.now())
    .first<{ user_id: string; created_at: number }>());
  if (!row) return c.json({ error: "unauthorized" }, 401);
  c.set("userId", row.user_id);
  c.set("signedInAt", row.created_at);
  await next();
};

/** Việc nhạy cảm phải vừa đăng nhập xong, để kẻ nhặt được phiên cũ không chiếm được tài khoản. */
export const requireRecent: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("signedInAt") < Date.now() - RECENT_MS) return c.json({ error: "reauth" }, 403);
  await next();
};
