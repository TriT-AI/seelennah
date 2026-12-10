import type { MiddlewareHandler } from "hono";

/** API chỉ trả JSON, nên cấm trình duyệt chạy, nhúng hay lưu đệm câu trả lời. */
export const apiHeaders: MiddlewareHandler = async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
  c.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Strict-Transport-Security", "max-age=31536000");
  c.header("X-Content-Type-Options", "nosniff");
};

/** Chặn trang web khác mượn trình duyệt của người dùng để gửi lệnh thay đổi dữ liệu (CSRF). */
export const requireSameOrigin: MiddlewareHandler = async (c, next) => {
  const readOnly = c.req.method === "GET" || c.req.method === "HEAD";
  if (!readOnly && c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "bad_origin" }, 403);
  }
  await next();
};
