import { expect, test } from "vitest";
import { app } from "../../src/worker/app";
import { request } from "./helpers";

/**
 * Luật "API mới mặc định phải đăng nhập": thay vì tin là ai cũng nhớ gắn requireUser,
 * duyệt MỌI route đã đăng ký và gọi không cookie. Route nào không nằm trong danh sách
 * công khai mà không trả 401 là đã bị hở.
 */
const PUBLIC = new Set([
  "GET /api/health",
  "POST /api/auth/signup/options",
  "POST /api/auth/signup/verify",
  "POST /api/auth/login/options",
  "POST /api/auth/login/verify",
  "POST /api/auth/recover/options",
  "POST /api/auth/recover/verify",
]);

const routes = [...new Map(
  app.routes.filter((r) => r.method !== "ALL" && r.path.startsWith("/api/")).map((r) => [`${r.method} ${r.path}`, r]),
).values()];

test("có route để duyệt", () => {
  expect(routes.length).toBeGreaterThan(15);
  for (const key of PUBLIC) expect(routes.map((r) => `${r.method} ${r.path}`)).toContain(key);
});

test.each(routes.map((r) => [`${r.method} ${r.path}`, r] as const))("chưa đăng nhập: %s", async (key, route) => {
  const res = await request(route.method, route.path.replace(/:\w+/g, "x").replace(/\*/g, "x"), { body: route.method === "GET" ? undefined : {} });
  if (PUBLIC.has(key)) expect(res.status).not.toBe(401);
  else expect(res.status, key).toBe(401);
});
