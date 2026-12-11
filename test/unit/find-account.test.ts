import { afterEach, beforeEach, expect, test, vi } from "vitest";

const scan = vi.hoisted(() => vi.fn());
vi.mock("@simplewebauthn/browser", () => ({ startAuthentication: scan, startRegistration: vi.fn() }));
const { findAccount } = await import("../../src/client/account");

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const server = (verify: () => Response) =>
  vi.stubGlobal("fetch", async (path: string) => (path.endsWith("/options") ? reply(200, { flowId: "f", options: {} }) : verify()));
const domError = (name: string) => Object.assign(new Error(name), { name });

beforeEach(() => {
  scan.mockReset().mockResolvedValue({ id: "passkey", clientExtensionResults: {} });
  server(() => reply(200, { userId: "u" }));
});
afterEach(() => vi.unstubAllGlobals());

test("có passkey thì vào tài khoản cũ", async () => expect(await findAccount()).toBe(true));

test.each(["NotAllowedError", "AbortError"])("%s: hủy hoặc không có passkey, cho tạo mới", async (name) => {
  scan.mockRejectedValue(domError(name));
  expect(await findAccount()).toBe(false);
});

test("tài khoản của passkey đã bị xóa: cho tạo mới", async () => {
  server(() => reply(400, { error: "invalid" }));
  expect(await findAccount()).toBe(false);
});

test("bị giới hạn tần suất: báo lỗi, không xúi tạo tài khoản thứ hai", async () => {
  server(() => reply(429, { error: "slow_down" }));
  await expect(findAccount()).rejects.toMatchObject({ code: "slow_down" });
});

test("mất mạng: báo lỗi, không xúi tạo tài khoản thứ hai", async () => {
  vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
  await expect(findAccount()).rejects.toThrow(TypeError);
});
