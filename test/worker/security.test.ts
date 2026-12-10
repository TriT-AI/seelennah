import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";

const post = (headers: Record<string, string>) =>
  app.request("https://app.test/api/health", { method: "POST", headers }, env);

test.each([
  ["trang lạ", { Origin: "https://evil.test" }],
  ["tên miền gần giống", { Origin: "https://app.test.evil.test" }],
  ["origin null", { Origin: "null" }],
  ["thiếu origin", {}],
])("chặn POST: %s", async (_name, headers) => {
  expect((await post(headers as Record<string, string>)).status).toBe(403);
});

test("POST cùng origin đi tiếp", async () => {
  expect((await post({ Origin: "https://app.test" })).status).not.toBe(403);
});

test("API có header an toàn", async () => {
  const res = await app.request("https://app.test/api/health", {}, env);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
});
