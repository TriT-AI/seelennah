// Hộp kín cho "Tự động" (docs/protocol.md, mục "Tự động"). File này chạy TRONG Cloudflare Worker.
//
// Quy tắc cứng: KHÔNG import libsodium. Trong workerd, libsodium lỗi
//   "WebAssembly.instantiate(): Wasm code generation disallowed by embedder".
// Nên chỉ dùng crypto.subtle (HKDF, AES-GCM, X25519), những nguyên thủy chuẩn đã có sẵn trong Worker.
// Không có thuật toán tự chế: chỉ ghép các nguyên thủy đó đúng khuôn ECIES/HPKE.
// (test/worker/auto-box.test.ts đọc file này và fail nếu thấy chữ "sodium" trong import.)
import { type Bytes, concat, fromBase64Url, fromUtf8, hkdf, randomBytes, toBase64Url, utf8 } from "./encoding";
// Chỉ lấy kiểu (bị xóa lúc biên dịch), không kéo code của src/jobs vào src/crypto.
import type { LeanProfile } from "../jobs/profile";

export type AutoSecrets = { aiUrl: string; aiToken: string; model: string; profile: LeanProfile };

const NONCE = 12;
const KEY = 32;
const TAG = 16;
const AUTO_TAG = "seelennah/jobs-auto/v1";
export const INBOX_TAG = "seelennah/jobs-inbox/v1";

/** AAD của `sealed`: gắn bản mã với đúng người và đúng phiên bản KEK. */
const autoAad = (userId: string, version: number) => JSON.stringify([AUTO_TAG, userId, version]);
/** AAD của hộp: gắn bản mã với đúng người và đúng id hộp. */
export const inboxAad = (userId: string, id: string) => JSON.stringify([INBOX_TAG, userId, id]);

const aesKey = (raw: Bytes, usage: "encrypt" | "decrypt") =>
  crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [usage]);

async function gcmSeal(key: Bytes, plain: Uint8Array, aad: string): Promise<Bytes> {
  const nonce = randomBytes(NONCE);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: utf8(aad) }, await aesKey(key, "encrypt"), plain as Bytes,
  );
  return concat(nonce, new Uint8Array(cipher));
}

/** Ném nếu sai khóa, sai AAD, hay bản mã bị sửa (AES-GCM kiểm thẻ xác thực). */
export async function gcmOpen(key: Bytes, nonceAndCipher: Uint8Array, aad: string): Promise<Bytes> {
  if (nonceAndCipher.length < NONCE + TAG) throw new Error("box_too_short");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: nonceAndCipher.slice(0, NONCE), additionalData: utf8(aad) },
    await aesKey(key, "decrypt"), nonceAndCipher.slice(NONCE),
  );
  return new Uint8Array(plain);
}

/** Khóa AES của hộp: HKDF(shared, salt = ephPub || recipientPub, info). Máy người dùng dùng đúng hàm này. */
export const inboxKey = (shared: Bytes, ephPub: Bytes, recipientPub: Bytes): Promise<Bytes> =>
  hkdf(shared, INBOX_TAG, KEY, concat(ephPub, recipientPub));

// --- sealed: bí mật của người bật Tự động, mã hóa bằng khóa dẫn xuất từ KEK ---

const checkKek = (kek: Bytes) => {
  if (kek.length !== KEY) throw new Error("bad_kek");
};
const checkVersion = (version: number) => {
  if (!Number.isInteger(version) || version < 1) throw new Error("bad_version");
};

/**
 * Khóa riêng cho từng (người, phiên bản KEK): lộ khóa của một hàng không mở được hàng khác,
 * và đổi KEK thì mọi khóa đổi theo.
 */
const autoKey = (kek: Bytes, userId: string, version: number) => hkdf(kek, `${AUTO_TAG}:${userId}:${version}`, KEY);

/** Trả `nonce(12) || bản mã`, base64url. */
export async function sealAuto(kek: Bytes, userId: string, version: number, secrets: AutoSecrets): Promise<string> {
  checkKek(kek);
  checkVersion(version);
  const plain = utf8(JSON.stringify(secrets));
  return toBase64Url(await gcmSeal(await autoKey(kek, userId, version), plain, autoAad(userId, version)));
}

/** Ném nếu sai khóa/người/phiên bản, bản mã bị sửa, hay nội dung không đúng khuôn. */
export async function openAuto(kek: Bytes, userId: string, version: number, sealed: string): Promise<AutoSecrets> {
  checkKek(kek);
  checkVersion(version);
  const plain = await gcmOpen(await autoKey(kek, userId, version), fromBase64Url(sealed), autoAad(userId, version));
  const value = JSON.parse(fromUtf8(plain)) as Record<string, unknown> | null;
  // Chỉ kiểm hình dạng ngoài; hồ sơ gọn được kiểm kỹ bằng parseLeanProfile ở nơi dùng (autoRun).
  if (
    typeof value !== "object" || value === null ||
    typeof value.aiUrl !== "string" || typeof value.aiToken !== "string" || typeof value.model !== "string" ||
    typeof value.profile !== "object" || value.profile === null
  ) throw new Error("bad_shape");
  return value as unknown as AutoSecrets;
}

// --- hộp "Việc mới": ECIES (X25519 + HKDF + AES-256-GCM) ---

/** Server chỉ cần khóa CÔNG KHAI để niêm phong, nên ghi được hộp mà không đọc lại được. */
export async function sealInbox(recipientPublic: Bytes, userId: string, id: string, plain: Uint8Array): Promise<string> {
  if (recipientPublic.length !== KEY) throw new Error("bad_public_key");
  const recipient = await crypto.subtle.importKey("raw", recipientPublic, { name: "X25519" }, false, []);
  // Cặp khóa tạm mới cho mỗi hộp; khóa bí mật tạm bị bỏ ngay khi hàm xong (không xuất ra, không cất).
  const eph = (await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"])) as CryptoKeyPair;
  const ephPub = new Uint8Array((await crypto.subtle.exportKey("raw", eph.publicKey)) as ArrayBuffer) as Bytes;
  // Tên trường ở runtime là `public`; kiểu của workers-types gọi nó `$public` (tránh từ khóa), nên ép kiểu để cả hai cấu hình tsc đều nhận.
  const params = { name: "X25519", public: recipient } as never;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(params, eph.privateKey, KEY * 8)) as Bytes;
  // Điểm bậc thấp (toàn 0, phần tử đơn vị...) cho bí mật chung toàn 0, nên ai cũng đoán được khóa. Từ chối.
  if (shared.every((b) => b === 0)) throw new Error("low_order_point");
  const key = await inboxKey(shared, ephPub, recipientPublic);
  return toBase64Url(concat(ephPub, await gcmSeal(key, plain, inboxAad(userId, id))));
}

// --- KEK ---

/** Worker secret `JOBS_KEK`: base64url đúng 32 byte (43 ký tự), dạng chuẩn duy nhất. Không thì null (Tự động tắt). */
export function parseKek(secret: unknown): Bytes | null {
  if (typeof secret !== "string" || !/^[\w-]{43}$/.test(secret)) return null;
  const bytes = fromBase64Url(secret);
  // Từ chối cách viết khác của cùng 32 byte (bit thừa ở ký tự cuối khác 0).
  return bytes.length === KEY && toBase64Url(bytes) === secret ? bytes : null;
}
