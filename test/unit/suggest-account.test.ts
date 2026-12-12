import { afterEach, beforeEach, expect, test, vi } from "vitest";

const lib = vi.hoisted(() => ({ scan: vi.fn(), cancel: vi.fn() }));
vi.mock("@simplewebauthn/browser", () => ({
  startAuthentication: lib.scan, startRegistration: vi.fn(), WebAuthnAbortService: { cancelCeremony: lib.cancel },
}));
const { suggestAccount } = await import("../../src/client/account");

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const server = (verify: () => Response) =>
  vi.stubGlobal("fetch", async (path: string) => (path.endsWith("/options") ? reply(200, { flowId: "f", options: {} }) : verify()));
const domError = (name: string) => Object.assign(new Error(name), { name });
const never = new AbortController().signal;

beforeEach(() => {
  lib.cancel.mockReset();
  lib.scan.mockReset().mockResolvedValue({ id: "passkey", clientExtensionResults: {} });
  server(() => reply(200, { userId: "u" }));
});
afterEach(() => vi.unstubAllGlobals());

test("người dùng chọn passkey được gợi ý: vào tài khoản cũ", async () => expect(await suggestAccount(never)).toBe(true));

test("chỉ gợi ý, không bao giờ bật bảng quét QR", async () => {
  await suggestAccount(never);
  expect(lib.scan).toHaveBeenCalledOnce();
  expect(lib.scan.mock.calls[0]![0]).toMatchObject({ useBrowserAutofill: true });
  // Phần app tự thêm (PRF) không được làm mất chế độ gợi ý.
  const { overrideGetOptions } = lib.scan.mock.calls[0]![0];
  expect(overrideGetOptions({ mediation: "conditional", publicKey: {} }).mediation).toBe("conditional");
});

test.each(["NotAllowedError", "AbortError", "Error"])("%s: im lặng, cứ tạo tài khoản mới", async (name) => {
  lib.scan.mockRejectedValue(domError(name));
  expect(await suggestAccount(never)).toBe(false);
});

test("mất mạng lúc xin gợi ý: im lặng, chưa ai bấm gì cả", async () => {
  vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
  expect(await suggestAccount(never)).toBe(false);
});

test("bấm Tạo khi gợi ý còn đang tải: không được chen ngang việc tạo", async () => {
  const stop = new AbortController();
  const done = suggestAccount(stop.signal);
  stop.abort();
  expect(await done).toBe(false);
  expect(lib.scan).not.toHaveBeenCalled();
});

test("bấm Tạo hoặc Quay lại khi gợi ý đang chờ: dừng gợi ý", async () => {
  let fail!: (error: Error) => void;
  lib.scan.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
  lib.cancel.mockImplementation(() => fail(domError("AbortError")));
  const stop = new AbortController();
  const done = suggestAccount(stop.signal);
  await vi.waitFor(() => expect(lib.scan).toHaveBeenCalled());
  stop.abort();
  expect(await done).toBe(false);
  expect(lib.cancel).toHaveBeenCalledOnce();
});

test("gợi ý xong rồi mới rời màn: không hủy nhầm lần quét sau", async () => {
  const stop = new AbortController();
  await suggestAccount(stop.signal);
  stop.abort();
  expect(lib.cancel).not.toHaveBeenCalled();
});

test("đã chọn passkey mà server không nhận: phải nói ra", async () => {
  server(() => reply(400, { error: "invalid" }));
  await expect(suggestAccount(never)).rejects.toMatchObject({ name: "UserError", message: expect.stringContaining("Tôi đã có tài khoản") });
});

test("đã chọn passkey rồi mất mạng: phải nói ra", async () => {
  server(() => { throw new TypeError("Failed to fetch"); });
  await expect(suggestAccount(never)).rejects.toThrow(TypeError);
});

test("đường gợi ý cũng không gửi PRF lên server", async () => {
  lib.scan.mockResolvedValue({ id: "passkey", clientExtensionResults: { prf: { results: { first: new Uint8Array(32).fill(7) } } } });
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    sent.push(String(init.body));
    return path.endsWith("/options") ? reply(200, { flowId: "f", options: {} }) : reply(200, { userId: "u", wrappedKey: null });
  });
  await suggestAccount(never);
  expect(sent).toHaveLength(2);
  expect(sent.join()).not.toContain("prf");
});
