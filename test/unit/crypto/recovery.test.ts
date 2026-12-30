import { expect, test } from "vitest";
import { openBackup, sealBackup } from "../../../src/crypto/backup";
import { deriveRecovery, generateRecoveryCode, parseRecoveryCode, signRecovery } from "../../../src/crypto/recovery";

test("mã gồm 9 nhóm 4 ký tự và đọc lại được", async () => {
  const code = await generateRecoveryCode();
  expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){8}[0-9A-HJKMNP-TV-Z]{4}$/);
  expect((await parseRecoveryCode(code)).length).toBe(20);
});

test("mã không lặp lại", async () => {
  const codes = await Promise.all(Array.from({ length: 50 }, generateRecoveryCode));
  expect(new Set(codes).size).toBe(50);
});

test("chấp nhận chữ thường, khoảng trắng và chữ dễ nhầm", async () => {
  const code = await generateRecoveryCode();
  const messy = ` ${code.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l")} `;
  expect(await parseRecoveryCode(messy)).toEqual(await parseRecoveryCode(code));
});

test("gõ sai một ký tự bị phát hiện", async () => {
  const code = await generateRecoveryCode();
  const wrong = (code[0] === "A" ? "B" : "A") + code.slice(1);
  await expect(parseRecoveryCode(wrong)).rejects.toThrow();
});

test.each(["", "ABCD", "!!!!", "U".repeat(36)])("mã rác %j bị từ chối", async (code) =>
  await expect(parseRecoveryCode(code)).rejects.toThrow());

test("khóa sao lưu khác khóa ký, và ổn định", async () => {
  const seed = await parseRecoveryCode(await generateRecoveryCode());
  const a = await deriveRecovery(seed), b = await deriveRecovery(seed);
  expect(a).toEqual(b);
  expect(a.signSeed).not.toEqual(a.backupKey);
  expect(a.publicKey).toMatch(/^[\w-]{43}$/);
});

test("chữ ký khôi phục kiểm tra được bằng WebCrypto như trên server", async () => {
  const keys = await deriveRecovery(await parseRecoveryCode(await generateRecoveryCode()));
  const sig = await signRecovery(keys, "https://app.test", "abc");
  const raw = (v: string) => Uint8Array.from(Buffer.from(v, "base64url"));
  const pub = await crypto.subtle.importKey("raw", raw(keys.publicKey), "Ed25519", false, ["verify"]);
  const msg = (origin: string) => new TextEncoder().encode(`seelennah/recover/v1:${origin}:abc`);
  expect(await crypto.subtle.verify("Ed25519", pub, raw(sig), msg("https://app.test"))).toBe(true);
  expect(await crypto.subtle.verify("Ed25519", pub, raw(sig), msg("https://evil.test"))).toBe(false);
});

test("bản sao mở được bằng đúng khóa, không lộ nội dung", async () => {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const data = { name: "Linh", rooms: { r1: { key: "bí-mật" } } };
  const box = await sealBackup(data, key);
  expect(Buffer.from(box, "base64url").toString("latin1")).not.toContain("Linh");
  expect(await openBackup(box, key)).toEqual(data);
  await expect(openBackup(box, new Uint8Array(32))).rejects.toThrow();
});

// Kiểm tra sâu 2026-W52: kẻ đã thấy một chữ ký khôi phục (ví dụ trong log của proxy) không dùng nó cho challenge khác được.
test("chữ ký khôi phục chỉ đúng với challenge đã ký", async () => {
  const keys = await deriveRecovery(await parseRecoveryCode(await generateRecoveryCode()));
  const sig = Uint8Array.from(Buffer.from(await signRecovery(keys, "https://app.test", "abc"), "base64url"));
  const pub = await crypto.subtle.importKey("raw", Buffer.from(keys.publicKey, "base64url"), "Ed25519", false, ["verify"]);
  const msg = (challenge: string) => new TextEncoder().encode(`seelennah/recover/v1:https://app.test:${challenge}`);
  expect(await crypto.subtle.verify("Ed25519", pub, sig, msg("abc"))).toBe(true);
  expect(await crypto.subtle.verify("Ed25519", pub, sig, msg("abd"))).toBe(false);
});

test("mã khôi phục khác cho khóa ký khác: chữ ký của mã này không qua được khóa của mã kia", async () => {
  const one = await deriveRecovery(await parseRecoveryCode(await generateRecoveryCode()));
  const two = await deriveRecovery(await parseRecoveryCode(await generateRecoveryCode()));
  const sig = Uint8Array.from(Buffer.from(await signRecovery(one, "https://app.test", "abc"), "base64url"));
  const pub = await crypto.subtle.importKey("raw", Buffer.from(two.publicKey, "base64url"), "Ed25519", false, ["verify"]);
  expect(await crypto.subtle.verify("Ed25519", pub, sig, new TextEncoder().encode("seelennah/recover/v1:https://app.test:abc"))).toBe(false);
});
