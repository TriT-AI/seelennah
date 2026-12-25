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

/**
 * Hạn mức gọi AI theo NGƯỜI DÙNG (không theo địa chỉ mạng), để một tài khoản không biến server thành máy gọi AI
 * hộ không giới hạn. Phải đặt sau `requireUser`, và chặn trước khi có bất kỳ lệnh gọi ra ngoài nào.
 */
export const aiLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.AI_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/**
 * Hạn mức nối lại và xóa lượt AI đang giữ hộ, theo NGƯỜI DÙNG. Tách khỏi `aiLimit`: mạng chập chờn thì máy nối lại nhiều lần, và việc đó
 * không được ăn vào phần gọi AI. Vẫn phải có trần, vì mỗi lần là một request Durable Object, chung hạn mức 100.000/ngày với chat.
 */
export const runLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.RUN_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/**
 * Hạn mức tìm tin theo NGƯỜI DÙNG, cùng khuôn `aiLimit`. Đặt sau `requireUser`, trước mọi lệnh gọi ra ngoài. Khóa là
 * `userId` (không phải truy vấn, không phải IP): bộ đếm không bao giờ nhìn thấy người đó tìm gì.
 */
export const searchLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.SEARCH_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/**
 * Hạn mức Tự động theo NGƯỜI DÙNG (bật, tắt, đọc trạng thái, hộp "Việc mới"), cùng khuôn `searchLimit`. Mỗi lần bật hay tắt là một
 * request Durable Object (`arm`/`disarm`) và một lần mã hóa, mà hạn mức DO 100.000 request/ngày dùng chung với chat. Đặt sau
 * `requireUser`: khóa là `userId`, không phải IP.
 */
export const autoLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.AUTO_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/**
 * Hạn mức XÓA hộp "Việc mới" theo NGƯỜI DÙNG, cùng khuôn `autoLimit` nhưng rộng hơn: một câu DELETE theo id, không chạm Durable Object, và
 * bấm "Quan tâm" hay "Bỏ qua" liên tiếp là chuyện thường. ĐỌC hộp thì KHÔNG dùng hạn mức này: mỗi lần đọc tới 200 hàng D1, nên dùng `autoLimit`.
 */
export const inboxLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.INBOX_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/**
 * Hạn mức tìm tin TOÀN CỤC (mọi người cộng lại), chạy SAU `searchLimit` và trước Durable Object. Hạn mức theo người chặn một tài khoản,
 * nhưng nhiều tài khoản cộng lại vẫn dồn vào một `JobSourceDO` mà hạn mức 100.000 request/ngày dùng chung với chat. Khóa là hằng số
 * "all": bộ đếm không bao giờ thấy ai tìm hay tìm gì. Chạy sau `searchLimit` để người đã bị chặn riêng không tiêu phần của cả nhóm.
 * Đánh đổi (chấp nhận): ai đó mở nhiều tài khoản có thể làm cạn phần chung và khiến mọi người bị 429 một lúc; lúc ấy chỉ Tìm việc
 * chậm lại, chat không bị ảnh hưởng.
 */
export const searchGlobalLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.SEARCH_GLOBAL_LIMIT.limit({ key: "all" });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/**
 * Hạn mức xem trước link theo NGƯỜI DÙNG: mỗi lượt là vài lần gọi ra ngoài tới trang do người dùng chọn. Không có nó thì một tài khoản
 * biến server thành máy dội request vào trang của người khác. Một link tốn hai lượt (chữ, rồi ảnh).
 */
export const linkLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.LINK_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};

/** Hạn mức gửi, tải và xóa ảnh theo NGƯỜI DÙNG: mỗi lượt là một request Durable Object, chung 100.000 lượt/ngày với chat. */
export const photoLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const { success } = await c.env.PHOTO_LIMIT.limit({ key: c.get("userId") });
  if (!success) return c.json({ error: "slow_down" }, 429);
  await next();
};
