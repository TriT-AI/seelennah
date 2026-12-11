import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { ORIGIN, type User, b64, newUser, request } from "./helpers";

const bytes = (...parts: (ArrayBuffer | Uint8Array | number[])[]) => Buffer.concat(parts.map((p) => Buffer.from(p as Uint8Array)));
const sha = (data: Uint8Array) => crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>);

/** Passkey bằng phần mềm, ký thật như điện thoại. */
async function passkey(user: User, wrapped: string | null = null) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey) as ArrayBuffer);
  // Khóa công khai dạng COSE: {1: 2, 3: -7, -1: 1, -2: x, -3: y}
  const cose = bytes([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21, 0x58, 32], raw.slice(1, 33), [0x22, 0x58, 32], raw.slice(33));
  const id = b64(16);
  await env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter, wrapped_key) VALUES (?,?,?,0,?)")
    .bind(id, user.id, cose.toString("base64url"), wrapped).run();

  const integer = (n: Uint8Array) => {
    let at = 0;
    while (at < n.length - 1 && n[at] === 0) at++;
    const trimmed = n.slice(at);
    const body = trimmed[0]! & 0x80 ? bytes([0], trimmed) : trimmed;
    return bytes([2, body.length], body);
  };
  const sign = async (challenge: string, key = pair.privateKey) => {
    const clientData = new TextEncoder().encode(JSON.stringify({ type: "webauthn.get", challenge, origin: ORIGIN }));
    const authData = bytes(await sha(new TextEncoder().encode("app.test")), [0x05, 0, 0, 0, 0]);
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, bytes(authData, await sha(clientData)) as never));
    const r = integer(sig.slice(0, 32)), s = integer(sig.slice(32));
    return {
      id, rawId: id, type: "public-key", clientExtensionResults: {},
      response: {
        authenticatorData: authData.toString("base64url"),
        clientDataJSON: Buffer.from(clientData).toString("base64url"),
        signature: bytes([0x30, r.length + s.length], r, s).toString("base64url"),
      },
    };
  };
  return { id, sign };
}

const options = async () => (await request("POST", "/api/auth/login/options", {})).json<any>();
const put = (id: string, opts: { user?: User; wrappedKey?: unknown; version?: unknown } = {}) =>
  request("PUT", "/api/passkeys/key", { user: opts.user, body: { id, wrappedKey: opts.wrappedKey ?? b64(72), version: opts.version ?? 1 } });
const stored = async (id: string) =>
  (await env.DB.prepare("SELECT wrapped_key FROM passkeys WHERE id=?").bind(id).first<{ wrapped_key: string | null }>())!.wrapped_key;

test("đúng passkey mới nhận được khóa bọc", async () => {
  const wrapped = b64(72);
  const me = await passkey(await newUser(), wrapped), thief = await passkey(await newUser());

  const bad = await options();
  const forged = { ...(await thief.sign(bad.options.challenge)), id: me.id, rawId: me.id };
  const refused = await request("POST", "/api/auth/login/verify", { body: { flowId: bad.flowId, response: forged } });
  expect(refused.status).toBe(400);
  expect(await refused.text()).not.toContain(wrapped);

  const good = await options();
  const res = await request("POST", "/api/auth/login/verify", { body: { flowId: good.flowId, response: await me.sign(good.options.challenge) } });
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ wrappedKey: wrapped });
});

test("lưu khóa bọc; /me chỉ báo có hay chưa", async () => {
  const user = await newUser(), { id } = await passkey(user), wrappedKey = b64(72);
  const passkeys = async () => (await (await request("GET", "/api/me", { user })).json<any>()).passkeys;
  expect(await passkeys()).toEqual([{ id, hasKey: false }]);
  expect((await put(id, { user, wrappedKey })).status).toBe(200);
  expect(await stored(id)).toBe(wrappedKey);
  expect(await passkeys()).toEqual([{ id, hasKey: true }]);
});

test("chưa đăng nhập hoặc phiên cũ thì không ghi được", async () => {
  const user = await newUser(6 * 60_000), { id } = await passkey(user);
  expect((await put(id)).status).toBe(401);
  const res = await put(id, { user });
  expect([res.status, await res.json()]).toEqual([403, { error: "reauth" }]);
  expect(await stored(id)).toBeNull();
});

test("không ghi đè được khóa bọc của người khác", async () => {
  const wrapped = b64(72), victim = await passkey(await newUser(), wrapped);
  expect((await put(victim.id, { user: await newUser() })).status).toBe(409);
  expect(await stored(victim.id)).toBe(wrapped);
});

test("mã khôi phục vừa đổi ở máy khác: không nhận khóa cũ", async () => {
  const user = await newUser(), { id } = await passkey(user);
  await env.DB.prepare("UPDATE users SET backup_version=2 WHERE id=?").bind(user.id).run();
  expect((await put(id, { user, version: 1 })).status).toBe(409);
  expect(await stored(id)).toBeNull();
});

test.each(["", b64(71), b64(73), "!".repeat(96), 1, null])("khóa bọc rác %j bị từ chối", async (wrappedKey) => {
  const user = await newUser(), { id } = await passkey(user);
  expect((await request("PUT", "/api/passkeys/key", { user, body: { id, wrappedKey, version: 1 } })).status).toBe(400);
});

test("đổi mã khôi phục xóa khóa bọc; đổi hỏng thì giữ nguyên", async () => {
  const user = await newUser(), { id } = await passkey(user, b64(72));
  const other = await passkey(await newUser(), b64(72));
  const change = (version: number) => request("PUT", "/api/recovery", { user, body: { recoveryPublicKey: b64(32), backup: b64(60), version } });
  expect((await change(0)).status).toBe(409);
  expect(await stored(id)).not.toBeNull();
  expect((await change(1)).status).toBe(200);
  expect(await stored(id)).toBeNull();
  expect(await stored(other.id)).not.toBeNull();
});
