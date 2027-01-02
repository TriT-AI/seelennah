import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { fakeRegistration } from "../support/fake-passkey";
import { ORIGIN, b64, request } from "./helpers";

/*
 * Đăng ký đi trọn luồng, bằng một passkey giả tạo bằng WebCrypto (test/support/fake-passkey.ts). Kẻ tấn công làm được y như vậy, không cần
 * iPhone: attestation là "none", nên server không biết (và không cần biết) passkey nằm trên máy gì. Mọi kiểm tra phải đứng được khi đó.
 */
const post = (path: string, body: unknown, e?: object) => request("POST", path, { body, env: e });
const signupsToday = async () =>
  (await env.DB.prepare("SELECT count(*) AS n FROM users WHERE created_at > ?").bind(Date.now() - 86_400_000).first<{ n: number }>())!.n;
const start = async (e?: object) => (await post("/api/auth/signup/options", {}, e)).json<{ flowId: string; options: any }>();

async function finish(flow: { flowId: string; options: any }, e?: object, { origin = ORIGIN, flags = 0x45 } = {}) {
  return post("/api/auth/signup/verify", {
    flowId: flow.flowId, recoveryPublicKey: b64(32), backup: b64(60), response: await fakeRegistration(flow.options, origin, flags),
  }, e);
}

test("bộ xác thực giả đi trọn được luồng đăng ký (để các test dưới có nghĩa)", async () => {
  const res = await finish(await start());
  expect(res.status).toBe(200);
  expect(res.headers.get("Set-Cookie")).toContain("__Host-session=");
});

// Kẻ muốn lấp D1 hay giữ chỗ Tự động: xin trước nhiều challenge lúc còn dưới trần, rồi mới hoàn tất cả. Trước đây trần chỉ kiểm ở bước xin.
test("tấn công: xin trước nhiều challenge rồi hoàn tất hết, không vượt được trần đăng ký trong ngày", async () => {
  const cap = (await signupsToday()) + 2;
  const e = { DAILY_SIGNUPS: String(cap) };
  const flows = await Promise.all(Array.from({ length: 5 }, () => start(e)));
  expect(flows.every((f) => typeof f.flowId === "string")).toBe(true); // còn dưới trần nên cả 5 đều xin được
  const statuses = [];
  for (const flow of flows) statuses.push((await finish(flow, e)).status);
  expect(await signupsToday()).toBe(cap);
  expect(statuses).toEqual([200, 200, 429, 429, 429]);
});

test("tấn công: hoàn tất song song cũng không lọt quá trần", async () => {
  const cap = (await signupsToday()) + 1;
  const e = { DAILY_SIGNUPS: String(cap) };
  const flows = await Promise.all(Array.from({ length: 4 }, () => start(e)));
  const statuses = (await Promise.all(flows.map((f) => finish(f, e)))).map((r) => r.status).sort();
  expect(statuses).toEqual([200, 429, 429, 429]);
  expect(await signupsToday()).toBe(cap);
});

test("bị từ chối vì đủ trần thì không để lại passkey mồ côi", async () => {
  const before = (await env.DB.prepare("SELECT count(*) AS n FROM passkeys").first<{ n: number }>())!.n;
  const e = { DAILY_SIGNUPS: String(await signupsToday()) };
  const flow = await start(); // xin lúc còn chỗ, hoàn tất lúc đã đủ
  expect((await finish(flow, e)).status).toBe(429);
  expect((await env.DB.prepare("SELECT count(*) AS n FROM passkeys").first<{ n: number }>())!.n).toBe(before);
});

test("đóng đăng ký thì challenge đã phát trước đó cũng không dùng được", async () => {
  const flow = await start();
  const before = await signupsToday();
  expect((await finish(flow, { SIGNUP_OPEN: "false" })).status).toBe(403);
  expect(await signupsToday()).toBe(before);
});

test("tấn công: dùng lại challenge đăng ký thì bị từ chối", async () => {
  const flow = await start();
  expect((await finish(flow)).status).toBe(200);
  expect((await finish(flow)).status).toBe(400);
});

test("tấn công: passkey không xác minh người dùng (không Face ID) bị từ chối", async () => {
  const before = await signupsToday();
  expect((await finish(await start(), undefined, { flags: 0x41 })).status).toBe(400);
  expect(await signupsToday()).toBe(before);
});

test("tấn công: passkey tạo cho trang khác không đăng ký được ở đây", async () => {
  expect((await finish(await start(), undefined, { origin: "https://evil.test" })).status).toBe(400);
});
