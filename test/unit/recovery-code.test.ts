import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Vault } from "../../src/client/vault";

const scan = vi.hoisted(() => vi.fn());
const disk = vi.hoisted(() => ({ vault: null as Vault | null }));
vi.mock("@simplewebauthn/browser", () => ({ startAuthentication: scan, startRegistration: vi.fn() }));
vi.mock("../../src/client/vault", () => ({
  loadVault: async () => disk.vault,
  saveVault: async (vault: Vault) => void (disk.vault = vault),
  updateVault: async (change: (vault: Vault) => Vault) => (disk.vault = change(disk.vault!)),
}));
const { newRecoveryCode, syncWithBackup } = await import("../../src/client/account");

const me = { userId: "u", backup: "x", backupVersion: 1, room: null, frozen: [] };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const server = (recovery: () => Response) => vi.stubGlobal("fetch", async (path: string) =>
  path.endsWith("/me") ? reply(200, me) : path.endsWith("/options") ? reply(200, { flowId: "f", options: {} }) : recovery());

beforeEach(() => {
  disk.vault = { userId: "u", name: "An", backupKey: "A".repeat(43), backupVersion: 1, rooms: {}, seen: {}, codeConfirmed: true };
});
afterEach(() => vi.unstubAllGlobals());

/** Mở lại app: mã cũ vẫn đúng thì không được chặn người dùng ở màn tạo mã. */
const letIn = async () => (await syncWithBackup(disk.vault!, me))!.codeConfirmed;

test("hủy Face ID lúc đổi mã: mã cũ vẫn dùng được, không bị chặn", async () => {
  server(() => reply(403, { error: "reauth" }));
  scan.mockRejectedValue(Object.assign(new Error(), { name: "NotAllowedError" }));
  await expect(newRecoveryCode()).rejects.toMatchObject({ name: "NotAllowedError" });
  expect(await letIn()).toBe(true);
});

test("rớt mạng lúc đổi mã, server chưa nhận: không bị chặn", async () => {
  server(() => { throw new TypeError("Failed to fetch"); });
  await expect(newRecoveryCode()).rejects.toThrow(TypeError);
  expect(await letIn()).toBe(true);
});

test("đổi mã xong: phải cất mã mới rồi mới dùng tiếp", async () => {
  server(() => reply(200, { version: 2 }));
  const { vault } = await newRecoveryCode();
  expect(vault.codeConfirmed).toBe(false);
  expect(disk.vault!.backupVersion).toBe(2);
});

test("server nhận mã mới nhưng app tắt trước khi kịp hiện: vẫn bắt cất mã mới", async () => {
  let backup = "";
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path.endsWith("/me")) return reply(200, me);
    backup = JSON.parse(init.body as string).backup;
    throw new TypeError("app bị tắt");
  });
  await expect(newRecoveryCode()).rejects.toThrow();
  expect((await syncWithBackup(disk.vault!, { backup, backupVersion: 2 }))!.codeConfirmed).toBe(false);
});
