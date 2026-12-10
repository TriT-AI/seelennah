import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { ORIGIN, b64, newUser, pairUp, request, Socket } from "./helpers";

const post = (path: string, body: unknown, user?: any, e?: object) => request("POST", path, { body, user, env: e });

test("đăng ký đóng: thiếu hoặc sai mã thì bị chặn", async () => {
  expect((await post("/api/auth/signup/options", {})).status).toBe(403);
  expect((await post("/api/auth/signup/options", { code: "sai" })).status).toBe(403);
  expect((await post("/api/auth/signup/options", { code: "" }, undefined, { SIGNUP_CODE: "" })).status).toBe(403);
  expect((await post("/api/auth/signup/options", {}, undefined, { SIGNUP_CODE: undefined })).status).toBe(403);
});

test("đăng ký đúng mã: passkey bắt buộc Face ID", async () => {
  const res = await post("/api/auth/signup/options", { code: "ma-dang-ky" });
  const { options } = await res.json<any>();
  expect(options.authenticatorSelection).toMatchObject({ userVerification: "required", residentKey: "required" });
  expect(options.rp.id).toBe("app.test");
});

test("đăng ký mở thì không cần mã", async () =>
  expect((await post("/api/auth/signup/options", {}, undefined, { SIGNUP_OPEN: "true" })).status).toBe(200));

test("hết hạn mức đăng ký trong ngày", async () =>
  expect((await post("/api/auth/signup/options", {}, undefined, { SIGNUP_OPEN: "true", DAILY_SIGNUPS: "0" })).status).toBe(429));

test.each([{}, null, [], { flowId: "bịa", response: {} }, { flowId: 1 }, { flowId: crypto.randomUUID(), response: { id: "x" } }])(
  "dữ liệu rác %j bị từ chối", async (body) => {
    for (const path of ["signup", "login", "recover"]) expect((await post(`/api/auth/${path}/verify`, body)).status).toBe(400);
  });

test.each(["/api/me", "/api/room/ws", "/api/push/key"])("chưa đăng nhập không vào được %s", async (path) =>
  expect((await request("GET", path)).status).toBe(401));

test("cookie bịa bị từ chối", async () =>
  expect((await request("GET", "/api/me", { user: { id: "", cookie: `__Host-session=${b64(32)}` } })).status).toBe(401));

test("phiên hết hạn bị từ chối", async () => {
  const u = await newUser();
  await env.DB.prepare("UPDATE sessions SET expires_at=1 WHERE user_id=?").bind(u.id).run();
  expect((await request("GET", "/api/me", { user: u })).status).toBe(401);
});

test("database không lưu token đọc được", async () => {
  const u = await newUser();
  const row = await env.DB.prepare("SELECT * FROM sessions WHERE user_id=?").bind(u.id).first();
  expect(JSON.stringify(row)).not.toContain(u.cookie.split("=")[1]);
});

// workerd không cho chạy libsodium, nên test dùng WebCrypto. Phần libsodium đã có test riêng.
type Keys = { publicKey: string; privateKey: CryptoKey };
async function recoveryKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]) as CryptoKeyPair;
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey) as ArrayBuffer;
  return { publicKey: Buffer.from(raw).toString("base64url"), privateKey: pair.privateKey };
}
async function signRecovery(keys: Keys, origin: string, challenge: string) {
  const message = new TextEncoder().encode(`seelennah/recover/v1:${origin}:${challenge}`);
  return Buffer.from(await crypto.subtle.sign("Ed25519", keys.privateKey, message)).toString("base64url");
}

async function recoverable() {
  const keys = await recoveryKeys();
  const user = await newUser();
  await env.DB.prepare("UPDATE users SET recovery_public_key=? WHERE id=?").bind(keys.publicKey, user.id).run();
  const { flowId, challenge } = await (await post("/api/auth/recover/options", {})).json<any>();
  return { keys, user, flowId, challenge };
}

test("khôi phục bằng mã: phiên mới, phiên cũ mất, cookie an toàn", async () => {
  const { keys, user, flowId, challenge } = await recoverable();
  const res = await post("/api/auth/recover/verify", { flowId, publicKey: keys.publicKey, signature: await signRecovery(keys, ORIGIN, challenge) });
  expect(res.status).toBe(200);
  const cookie = res.headers.get("set-cookie")!;
  for (const flag of ["__Host-session=", "HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(cookie).toContain(flag);
  expect((await request("GET", "/api/me", { user })).status).toBe(401);
  expect((await request("GET", "/api/me", { user: { id: user.id, cookie: cookie.split(";")[0]! } })).status).toBe(200);
});

test("challenge khôi phục chỉ dùng một lần", async () => {
  const { keys, flowId, challenge } = await recoverable();
  const body = { flowId, publicKey: keys.publicKey, signature: await signRecovery(keys, ORIGIN, challenge) };
  expect((await post("/api/auth/recover/verify", body)).status).toBe(200);
  expect((await post("/api/auth/recover/verify", body)).status).toBe(400);
});

test("chữ ký cho trang khác không dùng được ở đây", async () => {
  const { keys, flowId, challenge } = await recoverable();
  expect((await post("/api/auth/recover/verify", { flowId, publicKey: keys.publicKey, signature: await signRecovery(keys, "https://evil.test", challenge) })).status).toBe(400);
});

test("chữ ký của người khác không vào được tài khoản này", async () => {
  const { keys, flowId, challenge } = await recoverable();
  const evil = await recoveryKeys();
  expect((await post("/api/auth/recover/verify", { flowId, publicKey: keys.publicKey, signature: await signRecovery(evil, ORIGIN, challenge) })).status).toBe(400);
});

test("challenge quá hạn bị từ chối", async () => {
  const { keys, flowId, challenge } = await recoverable();
  await env.DB.prepare("UPDATE challenges SET expires_at=1 WHERE id=?").bind(flowId).run();
  expect((await post("/api/auth/recover/verify", { flowId, publicKey: keys.publicKey, signature: await signRecovery(keys, ORIGIN, challenge) })).status).toBe(400);
});

test("việc nhạy cảm cần đăng nhập trong 5 phút gần nhất", async () => {
  const old = await newUser(6 * 60_000);
  for (const [method, path] of [["PUT", "/api/recovery"], ["POST", "/api/passkeys/options"], ["DELETE", "/api/account"]] as const) {
    const res = await request(method, path, { user: old, body: {} });
    expect([path, res.status, await res.json()]).toEqual([path, 403, { error: "reauth" }]);
  }
});

test("bản sao khóa: không ghi đè bản mới hơn", async () => {
  const u = await newUser();
  const put = (version: number) => request("PUT", "/api/backup", { user: u, body: { backup: b64(60), version } });
  expect((await put(1)).status).toBe(200);
  expect((await put(1)).status).toBe(409);
  expect((await put(2)).status).toBe(200);
});

test("đăng xuất ngắt luôn phòng chat đang mở", async () => {
  const a = await newUser(), b = await newUser();
  await pairUp(a, b);
  const ws = await Socket.open(a);
  expect((await post("/api/auth/logout", {}, a)).status).toBe(200);
  await ws.waitClosed();
  expect((await request("GET", "/api/me", { user: a })).status).toBe(401);
});

test("xóa tài khoản xóa sạch và giải phóng người kia", async () => {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  expect((await request("DELETE", "/api/account", { user: a })).status).toBe(200);
  for (const [table, column] of [["users", "id"], ["sessions", "user_id"], ["pair_members", "user_id"], ["active_members", "user_id"]])
    expect(await env.DB.prepare(`SELECT 1 FROM ${table} WHERE ${column}=?`).bind(a.id).first()).toBeNull();
  expect(await env.DB.prepare("SELECT 1 FROM pairs WHERE room_id=?").bind(room).first()).toBeNull();
  expect(await (await request("GET", "/api/me", { user: b })).json()).toMatchObject({ room: null, frozen: [] });
});

test("gửi quá nhiều thì bị chặn", async () => {
  const full = { limit: async () => ({ success: false }) };
  expect((await post("/api/auth/login/options", {}, undefined, { AUTH_LIMIT: full })).status).toBe(429);
  expect((await request("GET", "/api/me", { user: await newUser(), env: { API_LIMIT: full } })).status).toBe(429);
});

test("xác nhận lại chỉ chấp nhận passkey của chính mình", async () => {
  const a = await newUser(), b = await newUser();
  for (const u of [a, b]) await env.DB.prepare("INSERT INTO passkeys VALUES (?,?,?,0)").bind(`pk-${u.id}`, u.id, b64(60)).run();
  expect((await post("/api/auth/reauth/options", {})).status).toBe(401);
  const { options } = await (await post("/api/auth/reauth/options", {}, a)).json<any>();
  expect(options.allowCredentials.map((c: any) => c.id)).toEqual([`pk-${a.id}`]);
});

test("đổi mã khôi phục không ghi đè bản sao mới hơn", async () => {
  const u = await newUser();
  const put = (version: number) => request("PUT", "/api/recovery", { user: u, body: { recoveryPublicKey: b64(32), backup: b64(60), version } });
  expect((await put(0)).status).toBe(409);
  expect((await put(1)).status).toBe(200);
});
