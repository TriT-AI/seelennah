// Bí mật PRF lấy ngay lúc tạo passkey. Kẻ tấn công: server (hoặc log của nó), và người chiếm được iCloud khi chủ máy CHƯA bấm "Bật".
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const lib = vi.hoisted(() => ({ startAuthentication: vi.fn(), startRegistration: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => ({ ...lib, WebAuthnAbortService: { cancelCeremony: () => {} } }));
const box = vi.hoisted(() => ({ vault: null as any }));
vi.mock("../../src/client/vault", () => ({
  loadVault: async () => box.vault,
  saveVault: async (v: unknown) => { box.vault = v; },
  updateVault: async (f: (v: any) => any) => (box.vault = f(box.vault)),
}));
const push = vi.hoisted(() => ({ syncPush: vi.fn(async () => false) }));
vi.mock("../../src/client/push", () => push);

const { enableFaceId, forgetFreshPrf, signUp } = await import("../../src/client/account");
const { unwrapBackupKey, PRF_INPUT } = await import("../../src/crypto/wrap");
const { fromBase64Url, toBase64Url } = await import("../../src/crypto/encoding");

const SECRET = 7;
const secret = () => new Uint8Array(32).fill(SECRET);
let created: Uint8Array;
let sent: { path: string; body: string }[];
let answers: Record<string, () => Response>;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const passkeyAnswer = (first?: unknown) => ({ id: "pk", response: {}, clientExtensionResults: first ? { prf: { enabled: true, results: { first } } } : {} });
const wrapped = () => sent.filter((r) => r.path.endsWith("/passkeys/key")).map((r) => JSON.parse(r.body));

beforeEach(() => {
  forgetFreshPrf();
  box.vault = null;
  sent = [];
  created = secret();
  answers = {};
  push.syncPush.mockClear();
  lib.startRegistration.mockReset().mockImplementation(async () => passkeyAnswer(created.buffer));
  lib.startAuthentication.mockReset().mockImplementation(async () => passkeyAnswer(secret().buffer));
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    sent.push({ path, body: String(init.body ?? "") });
    const own = Object.entries(answers).find(([end]) => path.endsWith(end));
    if (own) return own[1]();
    if (path.endsWith("/options")) return json({ flowId: "f", options: { user: {} } });
    if (path.endsWith("/me")) return json({ userId: "u", backup: "", backupVersion: 1, passkeys: [{ id: "pk", hasKey: false }], room: null, frozen: [] });
    return json({ userId: "u", wrappedKey: null });
  });
});
afterEach(() => vi.unstubAllGlobals());

const leaks = () => {
  const all = sent.map((r) => r.body).join();
  return all.includes('"prf"') || all.includes(toBase64Url(secret())) || all.includes(Array(8).fill(SECRET).join(",")) || all.includes(`"0":${SECRET}`);
};

test("tạo tài khoản: xin PRF ngay lúc tạo, đầu vào do app đặt, và không request nào chứa nó", async () => {
  // Uint8Array thành JSON là đọc được từng byte, nên lộ là thấy ngay.
  lib.startRegistration.mockImplementation(async () => passkeyAnswer(created));
  await signUp("An");
  const { overrideCreateOptions } = lib.startRegistration.mock.calls[0]![0];
  const changed = overrideCreateOptions({ publicKey: { extensions: { prf: { eval: { first: "server chọn" } } } } });
  expect(changed.publicKey.extensions).toEqual({ prf: { eval: { first: PRF_INPUT } } });
  expect(sent.map((r) => r.path)).toEqual(["/api/auth/signup/options", "/api/auth/signup/verify"]);
  expect(leaks()).toBe(false);
});

test("chưa bấm Bật: server không nhận bản khóa nào, vault không cất bí mật", async () => {
  await signUp("An");
  expect(wrapped()).toEqual([]);
  expect(JSON.stringify(box.vault)).not.toContain(toBase64Url(secret()));
  expect(Object.keys(box.vault).sort()).toEqual(["backupKey", "backupVersion", "codeConfirmed", "name", "rooms", "seen", "userId"]);
});

test("bấm Bật: không quét lần hai, bản khóa mở được bằng đúng passkey đó, rồi bí mật bị ghi đè", async () => {
  await signUp("An");
  await enableFaceId();
  expect(lib.startAuthentication).not.toHaveBeenCalled();
  const [body] = wrapped();
  expect(body).toMatchObject({ id: "pk", version: 1 });
  expect(await unwrapBackupKey(secret(), body.wrappedKey, "u", "pk")).toEqual(fromBase64Url(box.vault.backupKey));
  expect(created).toEqual(new Uint8Array(32));
  expect(leaks()).toBe(false);
  // Dùng một lần: lần sau phải quét lại như thường.
  await enableFaceId();
  expect(lib.startAuthentication).toHaveBeenCalledTimes(1);
});

test("bấm Để sau: bí mật bị ghi đè, không gửi gì; bật sau này phải quét", async () => {
  await signUp("An");
  forgetFreshPrf();
  expect(created).toEqual(new Uint8Array(32));
  expect(wrapped()).toEqual([]);
  await enableFaceId();
  expect(lib.startAuthentication).toHaveBeenCalledTimes(1);
});

test("app bị khóa giữa chừng: bí mật mất theo", async () => {
  await signUp("An");
  const { lockNow } = await import("../../src/client/lock");
  lockNow();
  expect(created).toEqual(new Uint8Array(32));
});

test("máy không trả PRF lúc tạo: quét như cách cũ", async () => {
  lib.startRegistration.mockImplementation(async () => passkeyAnswer());
  await signUp("An");
  await enableFaceId();
  expect(lib.startAuthentication).toHaveBeenCalledTimes(1);
  expect(wrapped()).toHaveLength(1);
});

test("để quá lâu, server đòi xác nhận lại: quét rồi bật tiếp, không bắt bấm lần nữa", async () => {
  await signUp("An");
  let refused = false;
  answers["/passkeys/key"] = () => (refused ? json({ ok: true }) : (refused = true, json({ error: "reauth" }, 403)));
  await enableFaceId();
  expect(lib.startAuthentication).toHaveBeenCalledTimes(1);
  expect(wrapped()).toHaveLength(2);
  expect(created).toEqual(new Uint8Array(32));
});

test("server nói đang là người khác: không khóa bản sao bằng bí mật của tài khoản vừa tạo", async () => {
  await signUp("An");
  answers["/me"] = () => json({ userId: "ke-khac", backup: "", backupVersion: 1, passkeys: [], room: null, frozen: [] });
  await enableFaceId().catch(() => undefined);
  expect(lib.startAuthentication).toHaveBeenCalledTimes(1);
  expect(created).toEqual(new Uint8Array(32));
});

test("mất mạng lúc bấm Bật: thử lại không phải quét", async () => {
  await signUp("An");
  answers["/me"] = () => { throw new TypeError("offline"); };
  await expect(enableFaceId()).rejects.toThrow();
  delete answers["/me"];
  await enableFaceId();
  expect(lib.startAuthentication).not.toHaveBeenCalled();
  expect(wrapped()).toHaveLength(1);
});

test("khóa đúng lúc đang gửi: không bao giờ khóa bản sao bằng 32 byte 0", async () => {
  // Bí mật bị ghi đè bằng 0 trong khi "Bật" còn chạy. Khóa bằng 0 thì ai cũng mở được bản sao.
  const { lockNow, unlocked } = await import("../../src/client/lock");
  for (const at of ["/me", "/passkeys/key"]) {
    forgetFreshPrf();
    box.vault = null;
    sent = [];
    created = secret();
    answers = {};
    await signUp("An");
    const me = json({ userId: "u", backup: "", backupVersion: 1, passkeys: [], room: null, frozen: [] });
    answers[at] = () => { lockNow(); unlocked(); return at === "/me" ? me.clone() : json({ ok: true }); };
    await enableFaceId();
    for (const body of wrapped()) await expect(unwrapBackupKey(new Uint8Array(32), body.wrappedKey, "u", "pk")).rejects.toThrow();
    expect(wrapped().length).toBeGreaterThan(0);
  }
});
