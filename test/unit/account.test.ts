import { expect, test } from "vitest";
import { syncWithBackup } from "../../src/client/account";
import { sealBackup } from "../../src/crypto/backup";
import { randomBytes, toBase64Url } from "../../src/crypto/encoding";

const key = randomBytes(32);
const vault = { userId: "u", name: "An", backupKey: toBase64Url(key), backupVersion: 1, rooms: { cu: { key: "k1", savedAt: 1 } }, seen: {}, codeConfirmed: true };

test("bản sao không đổi thì giữ nguyên", async () =>
  expect(await syncWithBackup(vault, { backup: "x", backupVersion: 1 })).toBe(vault));

test("máy khác vừa ghép cặp: lấy thêm khóa mới, không mất khóa cũ", async () => {
  const backup = await sealBackup({ name: "An", rooms: { moi: { key: "k2" } } }, key);
  const merged = await syncWithBackup(vault, { backup, backupVersion: 2 });
  expect(Object.keys(merged!.rooms).sort()).toEqual(["cu", "moi"]);
  expect(merged!.backupVersion).toBe(2);
});

test("máy khác đã đổi mã khôi phục: bắt mở khóa lại, không ghi đè", async () => {
  const backup = await sealBackup({ name: "An", rooms: {} }, randomBytes(32));
  expect(await syncWithBackup(vault, { backup, backupVersion: 2 })).toBeNull();
});

test("đổi mã mà app bị tắt giữa chừng: vẫn mở được bằng khóa đang chờ", async () => {
  const next = randomBytes(32);
  const backup = await sealBackup({ name: "An", rooms: {} }, next);
  const synced = await syncWithBackup({ ...vault, pendingBackupKey: toBase64Url(next), codeConfirmed: false }, { backup, backupVersion: 2 });
  expect(synced).toMatchObject({ backupKey: toBase64Url(next), codeConfirmed: false });
});
