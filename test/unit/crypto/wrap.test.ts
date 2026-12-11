import { expect, test } from "vitest";
import { randomBytes } from "../../../src/crypto/encoding";
import { unwrapBackupKey, wrapBackupKey } from "../../../src/crypto/wrap";

const prf = randomBytes(32), key = randomBytes(32);

test("đúng passkey thì mở được, dài đúng 96 ký tự", async () => {
  const box = await wrapBackupKey(prf, key, "an", "pk");
  expect(box).toMatch(/^[\w-]{96}$/);
  expect(await unwrapBackupKey(prf, box, "an", "pk")).toEqual(key);
});

test("sai PRF, sai người, sai passkey: không mở được", async () => {
  const box = await wrapBackupKey(prf, key, "an", "pk");
  await expect(unwrapBackupKey(randomBytes(32), box, "an", "pk")).rejects.toThrow();
  await expect(unwrapBackupKey(prf, box, "binh", "pk")).rejects.toThrow();
  await expect(unwrapBackupKey(prf, box, "an", "pk2")).rejects.toThrow();
});

test("server sửa một byte: không mở được", async () => {
  const box = await wrapBackupKey(prf, key, "an", "pk");
  const bad = box.slice(0, 50) + (box[50] === "A" ? "B" : "A") + box.slice(51);
  await expect(unwrapBackupKey(prf, bad, "an", "pk")).rejects.toThrow();
});
