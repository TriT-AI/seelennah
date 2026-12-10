import sodium from "libsodium-wrappers";
import { type Bytes, concat, hkdf, randomBytes, sha256, toBase64Url, utf8 } from "./encoding";

// Base32 Crockford: bỏ I, L, O, U vì dễ đọc nhầm.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SEED_BYTES = 20;
const CODE_CHARS = 36;

export type RecoveryKeys = { backupKey: Bytes; signSeed: Bytes; publicKey: string };

const toBits = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(2).padStart(8, "0")).join("");
const toBase32 = (bits: string) => bits.match(/.{5}/g)!.map((b) => ALPHABET[parseInt(b, 2)]).join("");

/** 32 ký tự mã + 4 ký tự kiểm tra, để phát hiện gõ sai. */
async function encode(seed: Bytes): Promise<string> {
  return toBase32(toBits(seed) + toBits(await sha256(seed)).slice(0, 20));
}

export async function generateRecoveryCode(): Promise<string> {
  return (await encode(randomBytes(SEED_BYTES))).match(/.{4}/g)!.join("-");
}

export async function parseRecoveryCode(input: string): Promise<Bytes> {
  const text = input.toUpperCase().replace(/[\s-]/g, "").replaceAll("O", "0").replace(/[IL]/g, "1");
  const values = [...text].map((c) => ALPHABET.indexOf(c));
  if (values.length !== CODE_CHARS || values.includes(-1)) throw new Error("Mã khôi phục không hợp lệ");
  const bits = values.map((v) => v.toString(2).padStart(5, "0")).join("");
  const seed = Uint8Array.from(bits.slice(0, SEED_BYTES * 8).match(/.{8}/g)!, (b) => parseInt(b, 2));
  if ((await encode(seed)) !== text) throw new Error("Mã khôi phục không hợp lệ");
  return seed;
}

export async function deriveRecovery(seed: Bytes): Promise<RecoveryKeys> {
  await sodium.ready;
  const backupKey = await hkdf(seed, "seelennah/backup-key/v1", 32);
  const signSeed = await hkdf(seed, "seelennah/recovery-sign/v1", 32);
  return { backupKey, signSeed, publicKey: toBase64Url(sodium.crypto_sign_seed_keypair(signSeed).publicKey) };
}

export async function signRecovery(keys: RecoveryKeys, origin: string, challenge: string): Promise<string> {
  await sodium.ready;
  const { privateKey } = sodium.crypto_sign_seed_keypair(keys.signSeed);
  return toBase64Url(sodium.crypto_sign_detached(concat(utf8(`seelennah/recover/v1:${origin}:${challenge}`)), privateKey));
}
