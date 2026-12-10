import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";
import { newUser, request } from "./helpers";

test("health trả ok", async () => {
  const res = await app.request("https://app.test/api/health", {}, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("API lạ trả JSON 404, và 401 khi chưa đăng nhập", async () => {
  expect((await request("GET", "/api/khong-co")).status).toBe(401);
  const res = await request("GET", "/api/khong-co", { user: await newUser() });
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});
