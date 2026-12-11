import { env } from "cloudflare:workers";
import { expect, test, vi } from "vitest";
import { createVapidJwt, isAllowedPushEndpoint, notify } from "../../src/worker/push";
import { newUser, request } from "./helpers";

const makeKeys = async () => {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  return { keys, jwk: await crypto.subtle.exportKey("jwk", keys.privateKey) as JsonWebKey };
};

test("chấp nhận Apple", () => expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true));

test("chấp nhận Google, nơi Chrome và Brave nhận thông báo", async () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/cv_x-1:APA91b_Z-9";
  expect(isAllowedPushEndpoint(endpoint)).toBe(true);
  expect((await request("PUT", "/api/push", { user: await newUser(), body: { endpoint } })).status).toBe(200);
});

test.each([
  "http://web.push.apple.com/abc", "https://web.push.apple.com.evil.test/abc", "https://web.push.apple.com@evil.test/abc",
  "https://u:p@web.push.apple.com/abc", "https://web.push.apple.com:8443/abc", "https://127.0.0.1/", "http://169.254.169.254/", "không phải url", "",
  "http://fcm.googleapis.com/fcm/send/a", "https://fcm.googleapis.com.evil.test/fcm/send/a", "https://fcm.googleapis.com@evil.test/fcm/send/a",
  "https://u:p@fcm.googleapis.com/fcm/send/a", "https://fcm.googleapis.com:8443/fcm/send/a", "https://storage.googleapis.com/fcm/send/a",
  "https://fcm.googleapis.com/v1/projects/x/messages:send", "https://fcm.googleapis.com/fcm/send/", "https://fcm.googleapis.com/fcm/send/../../v1/x",
  "https://fcm.googleapis.com/fcm/send/..%2f..%2fv1", "https://fcm.googleapis.com/fcm/send/a?x=1",
])("chặn SSRF %s", async (endpoint) => {
  expect(isAllowedPushEndpoint(endpoint)).toBe(false);
  expect((await request("PUT", "/api/push", { user: await newUser(), body: { endpoint } })).status).toBe(400);
});

test("JWT đúng nội dung và chữ ký", async () => {
  const { keys, jwk } = await makeKeys();
  const jwt = await createVapidJwt("https://web.push.apple.com/abc", "https://app.test", jwk, 1000);
  const [h, p, s] = jwt.split(".");
  expect(JSON.parse(Buffer.from(p!, "base64url").toString())).toEqual({ aud: "https://web.push.apple.com", exp: 44200, sub: "https://app.test" });
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, keys.publicKey, Buffer.from(s!, "base64url"), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
});

test("thông báo không mang nội dung; đăng ký chết thì xóa", async () => {
  const { jwk } = await makeKeys(), user = await newUser();
  const e = { ...env, VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_JWK: JSON.stringify(jwk) } as never;
  await request("PUT", "/api/push", { user, body: { endpoint: "https://web.push.apple.com/abc" } });
  const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 410 }));
  await notify(e, user.id, "https://app.test", send as never);
  const [url, init] = send.mock.calls[0]!;
  expect(url).toBe("https://web.push.apple.com/abc");
  expect(init.body).toBeUndefined();
  expect(init.redirect).toBe("manual");
  await notify(e, user.id, "https://app.test", send as never);
  expect(send).toHaveBeenCalledTimes(1);
});

test("thiếu khóa VAPID thì im lặng bỏ qua", async () => {
  const send = vi.fn();
  await notify(env as never, (await newUser()).id, "https://app.test", send as never);
  expect(send).not.toHaveBeenCalled();
});
