import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { ai } from "./ai";
import { auth } from "./auth";
import { jobSearch } from "./jobSearch";
import { jobsAuto } from "./jobsAuto";
import { jobs } from "./jobs";
import { linkPreview } from "./linkPreview";
import { pairs } from "./pairs";
import { photos } from "./photos";
import { push } from "./push";
import { study } from "./study";
import { apiHeaders, rateLimit, requireSameOrigin } from "./security";
import type { AppEnv } from "./types";

export const app = new Hono<AppEnv>();

app.use("/api/*", apiHeaders, requireSameOrigin);
app.get("/api/health", (c) => c.json({ ok: true }));
const smallBody = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) });
// Hai đường nhận thân lớn hơn, đặt trần ở ai.ts và photos.ts SAU khi đã đăng nhập. So đúng cả đường dẫn: mọi đường khác giữ 64 KB.
const ownLimit = (path: string) => path === "/api/ai" || path === "/api/room/photos";
app.use("/api/*", rateLimit, (c, next) => (ownLimit(c.req.path) ? next() : smallBody(c, next)));

app.route("/api", ai);
app.route("/api", auth);
app.route("/api", push);
app.route("/api", jobSearch); // trước `jobs`: đường /jobs/search có hạn mức riêng và trần thân riêng
app.route("/api", jobsAuto); // trước `jobs`: các đường /jobs/auto và /jobs/inbox có hạn mức và trần thân riêng
app.route("/api", jobs);
app.route("/api", study);
app.route("/api", linkPreview);
app.route("/api", photos);
app.route("/api", pairs);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
  console.error(err.name); // không ghi nội dung lỗi, có thể chứa dữ liệu người dùng
  return c.json({ error: "internal" }, 500);
});
