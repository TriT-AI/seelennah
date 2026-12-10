import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "./types";

/** API chỉ trả JSON, nên cấm trình duyệt chạy, nhúng hay lưu đệm câu trả lời. */
export const apiHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  if (c.res.webSocket) return; // câu trả lời mở WebSocket không sửa header được
  c.header("Cache-Control", "no-store");
  c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Strict-Transport-Security", "max-age=31536000");
  c.header("X-Content-Type-Options", "nosniff");
};

/**
 * Chặn trang web khác mượn trình duyệt của người dùng để gửi lệnh (CSRF).
 * WebSocket mở bằng GET nhưng vẫn phải kiểm tra, vì trình duyệt không tự chặn giúp.
 */
export const requireSameOrigin: MiddlewareHandler = async (c, next) => {
  const isSocket = c.req.header("Upgrade") !== undefined;
  const readOnly = (c.req.method === "GET" || c.req.method === "HEAD") && !isSocket;
  if (!readOnly && c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "bad_origin" }, 403);
  }
  await next();
};

/** Giới hạn tần suất theo địa chỉ mạng; phần đăng nhập chặt hơn. */
export const rateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const limiter = c.req.path.startsWith("/api/auth/") ? c.env.AUTH_LIMIT : c.env.API_LIMIT;
  const { success } = await limiter.limit({ key: c.req.header("CF-Connecting-IP") ?? "local" });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};
