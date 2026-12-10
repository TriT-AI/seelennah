import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";

test("health trả ok", async () => {
  const res = await app.request("https://app.test/api/health", {}, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("API lạ trả JSON 404", async () => {
  const res = await app.request("https://app.test/api/khong-co", {}, env);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});
