import { afterEach, beforeEach, expect, test, vi } from "vitest";

const lib = vi.hoisted(() => ({ startAuthentication: vi.fn(), startRegistration: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => lib);
const { createPasskey, scanPasskey } = await import("../../src/client/passkey");
const { signIn } = await import("../../src/client/account");
const { PRF_INPUT } = await import("../../src/crypto/wrap");

const secret = new Uint8Array(32).fill(7);
const answer = (first?: unknown) => ({ id: "pk", response: {}, clientExtensionResults: first ? { prf: { results: { first } } } : {} });

beforeEach(() => {
  lib.startAuthentication.mockReset().mockResolvedValue(answer(secret.buffer));
  lib.startRegistration.mockReset().mockResolvedValue(answer(secret.buffer));
});
afterEach(() => vi.unstubAllGlobals());

test("tách bí mật PRF khỏi phần gửi server", async () => {
  const { response, prf } = await scanPasskey({ challenge: "x" });
  expect(prf).toEqual(secret);
  expect(response.clientExtensionResults).toEqual({});
});

test("lúc tạo passkey cũng tách bí mật PRF khỏi phần gửi server", async () => {
  const { response, prf } = await createPasskey({ user: {} } as never, "An");
  expect(prf).toEqual(secret);
  expect(response.clientExtensionResults).toEqual({});
});

test("đăng nhập: không request nào chứa PRF", async () => {
  // Uint8Array đọc được khi chuyển thành JSON, nên lộ là thấy ngay.
  lib.startAuthentication.mockResolvedValue(answer(secret));
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    sent.push(String(init.body));
    return new Response(JSON.stringify(path.endsWith("/options") ? { flowId: "f", options: {} } : { userId: "u", wrappedKey: null }));
  });
  await signIn();
  expect(sent).toHaveLength(2);
  expect(sent.join()).not.toContain("prf");
});

test("server không được chọn đầu vào PRF", async () => {
  await scanPasskey({ challenge: "x", extensions: { prf: { eval: { first: "server chọn" } } } } as never);
  const { overrideGetOptions } = lib.startAuthentication.mock.calls[0]![0];
  const changed = overrideGetOptions({ publicKey: { extensions: { prf: { eval: { first: "server chọn" } } } } });
  expect(changed.publicKey.extensions).toEqual({ prf: { eval: { first: PRF_INPUT } } });
});

test.each([undefined, new Uint8Array(0), new Uint8Array(16)])("máy không có PRF thì trả về null", async (first) => {
  lib.startAuthentication.mockResolvedValue(answer(first));
  expect((await scanPasskey({ challenge: "x" })).prf).toBeNull();
});
