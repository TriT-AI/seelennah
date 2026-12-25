// Hộp kín cho "Tự động" (docs/protocol.md, mục "Tự động"). File này chạy TRONG Cloudflare Worker.
//
// Quy tắc cứng: KHÔNG import libsodium. Trong workerd, libsodium lỗi
//   "WebAssembly.instantiate(): Wasm code generation disallowed by embedder".
// Nên chỉ dùng crypto.subtle (HKDF, AES-GCM, X25519), những nguyên thủy chuẩn đã có sẵn trong Worker.
// Không có thuật toán tự chế: chỉ ghép các nguyên thủy đó theo tinh thần ECIES (giống HPKE ở ý tưởng, nhưng không phải HPKE RFC 9180).
// (test/worker/auto-box.test.ts đọc file này và fail nếu thấy chữ "sodium" trong import.)
import { type Bytes, concat, fromBase64Url, fromUtf8, hkdf, randomBytes, toBase64Url, utf8 } from "./encoding";
// Chỉ lấy kiểu (bị xóa lúc biên dịch), không kéo code của src/jobs vào src/crypto.
import type { LeanProfile } from "../jobs/profile";

/**
 * Bí mật VÀ cấu hình của người bật Tự động, tất cả nằm trong `sealed` (được AES-GCM xác thực).
 * `boxPublicKey`, `ownHost`, `dailyCap` cũng có cột dạng rõ ở D1 để hiển thị, nhưng cột đó KHÔNG xác thực:
 * kẻ chỉ có quyền ghi D1 đổi `box_public_key` thành khóa của mình thì kết quả chấm đi về khóa đó. Nên lúc chạy
 * chỉ tin bản trong `sealed`, và cột lệch với nó là dấu hiệu hàng bị sửa (xem autoRun).
 */
export type AutoSecrets = {
  aiUrl: string; aiToken: string; model: string; profile: LeanProfile;
  boxPublicKey: string; ownHost: string; dailyCap: number;
};

const NONCE = 12;
const KEY = 32;
const TAG = 16;
const AUTO_TAG = "seelennah/jobs-auto/v1";
export const INBOX_TAG = "seelennah/jobs-inbox/v1";
/** Kết quả một lượt AI mà server giữ hộ (docs/protocol.md, "Giữ hộ lượt AI"). Nhãn riêng: hộp loại này không mở được như hộp loại kia. */
export const RUN_TAG = "seelennah/ai-run/v1";
/**
 * Nội dung hộp được đệm tới đúng cỡ này trước khi mã hóa. Không đệm thì độ dài hộp rò độ dài `score` và `reasons`,
 * và ai chỉ ĐỌC D1 (có sẵn `job_cache` công khai) thu hẹp được tin nào đã khớp. Mọi hộp dài đúng 8.252 byte = 11.003 ký tự (< trần 11.100).
 */
export const INBOX_PLAIN = 8192;
/** Cỡ của hộp ghi trước khi hộp mang mô tả đầy đủ: chỉ còn để mở hộp cũ (chúng hết hạn sau 30 ngày). */
const INBOX_PLAIN_OLD = 2048;

/** AAD của `sealed`: gắn bản mã với đúng người và đúng phiên bản KEK. */
const autoAad = (userId: string, version: number) => JSON.stringify([AUTO_TAG, userId, version]);
/** AAD của hộp: gắn bản mã với đúng loại hộp, đúng người và đúng id hộp. */
export const boxAad = (tag: string, userId: string, id: string) => JSON.stringify([tag, userId, id]);

/**
 * Đệm ISO/IEC 7816-4: nội dung, `0x80`, rồi `0x00` cho đủ `INBOX_PLAIN`. Đây chỉ là cách định khuôn dữ liệu, không phải thuật toán mã hóa.
 * Cần ít nhất 1 byte cho `0x80`, nên nội dung tối đa `INBOX_PLAIN - 1`. Quá cỡ thì ném, không cắt (cắt là mất tin âm thầm).
 */
export function padInbox(plain: Uint8Array): Bytes {
  if (plain.length > INBOX_PLAIN - 1) throw new Error("payload_too_big");
  const out = new Uint8Array(INBOX_PLAIN);
  out.set(plain);
  out[plain.length] = 0x80;
  return out;
}

/** Ngược của `padInbox`. Nghiêm ngặt: sai cỡ hay sai dấu `0x80` là hộp hỏng, không đoán. */
export function unpadInbox(padded: Uint8Array): Bytes {
  if (padded.length !== INBOX_PLAIN && padded.length !== INBOX_PLAIN_OLD) throw new Error("bad_padding");
  return strip(padded);
}

function strip(padded: Uint8Array): Bytes {
  let end = padded.length;
  while (end > 0 && padded[end - 1] === 0) end--;
  if (end === 0 || padded[end - 1] !== 0x80) throw new Error("bad_padding");
  return padded.slice(0, end - 1);
}

const RUN_MIN = 8192;
/** Trần chữ của một lượt AI (cùng số với MAX_TEXT ở aiStream.ts) cộng chỗ cho dấu đệm. */
const RUN_MAX = 512 * 1024;

/**
 * Đệm kết quả lượt AI tới lũy thừa của 2 (nhỏ nhất 8 KB). Chữ AI trả về dài ngắn rất khác nhau nên không đệm về một cỡ duy nhất
 * như hộp "Việc mới"; kẻ đọc được kho của Durable Object chỉ còn biết "trong khoảng 8 KB", "8 tới 16 KB"..., không biết độ dài thật.
 */
export function padRun(plain: Uint8Array): Bytes {
  let size = RUN_MIN;
  while (size < plain.length + 1) size *= 2;
  if (size > RUN_MAX) throw new Error("payload_too_big");
  const out = new Uint8Array(size);
  out.set(plain);
  out[plain.length] = 0x80;
  return out;
}

export function unpadRun(padded: Uint8Array): Bytes {
  const size = padded.length;
  if (size < RUN_MIN || size > RUN_MAX || (size & (size - 1)) !== 0) throw new Error("bad_padding");
  return strip(padded);
}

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
export const boxKey = (tag: string, shared: Bytes, ephPub: Bytes, recipientPub: Bytes): Promise<Bytes> =>
  hkdf(shared, tag, KEY, concat(ephPub, recipientPub));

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
  let value: Record<string, unknown> | null;
  try {
    value = JSON.parse(fromUtf8(plain)) as Record<string, unknown> | null;
  } catch {
    // Thông báo của JSON.parse chép đầu chuỗi đã giải mã (có thể là token) vào lỗi; ném lỗi cố định thay vào.
    throw new Error("bad_shape");
  }
  // Chỉ kiểm hình dạng ngoài; hồ sơ gọn và các giá trị cấu hình được kiểm kỹ ở nơi dùng (autoRun).
  if (
    typeof value !== "object" || value === null ||
    typeof value.aiUrl !== "string" || typeof value.aiToken !== "string" || typeof value.model !== "string" ||
    typeof value.profile !== "object" || value.profile === null ||
    typeof value.boxPublicKey !== "string" || typeof value.ownHost !== "string" || typeof value.dailyCap !== "number"
  ) throw new Error("bad_shape");
  return value as unknown as AutoSecrets;
}

// --- hộp "Việc mới": ECIES (X25519 + HKDF + AES-256-GCM) ---

// Đệm trước: quá cỡ thì ném TRƯỚC khi tốn công ECDH.
export const sealInbox = async (recipientPublic: Bytes, userId: string, id: string, plain: Uint8Array): Promise<string> =>
  sealBox(INBOX_TAG, recipientPublic, userId, id, padInbox(plain));

/** Niêm phong kết quả một lượt AI cho đúng người đã gọi nó. */
export const sealRun = async (recipientPublic: Bytes, userId: string, id: string, plain: Uint8Array): Promise<string> =>
  sealBox(RUN_TAG, recipientPublic, userId, id, padRun(plain));

/** Server chỉ cần khóa CÔNG KHAI để niêm phong, nên ghi được hộp mà không đọc lại được. */
async function sealBox(tag: string, recipientPublic: Bytes, userId: string, id: string, padded: Bytes): Promise<string> {
  if (recipientPublic.length !== KEY) throw new Error("bad_public_key");
  const recipient = await crypto.subtle.importKey("raw", recipientPublic, { name: "X25519" }, false, []);
  // Cặp khóa tạm mới cho mỗi hộp; khóa bí mật tạm bị bỏ ngay khi hàm xong. `extractable: false` để nó không xuất ra được
  // (khóa CÔNG KHAI luôn xuất được bất kể cờ này, nên vẫn lấy `ephPub` ở dưới).
  const eph = (await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"])) as CryptoKeyPair;
  const ephPub = new Uint8Array((await crypto.subtle.exportKey("raw", eph.publicKey)) as ArrayBuffer) as Bytes;
  // Tên trường ở runtime là `public`; kiểu của workers-types gọi nó `$public` (tránh từ khóa), nên ép kiểu để cả hai cấu hình tsc đều nhận.
  const params = { name: "X25519", public: recipient } as never;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(params, eph.privateKey, KEY * 8)) as Bytes;
  // Điểm bậc thấp (u = 0 là điểm bậc 2, u = 1 bậc 4, hai điểm bậc 8, và các cách viết không chuẩn p-1, p, p+1) cho bí mật chung toàn 0,
  // nên ai cũng đoán được khóa. Nền tảng (Node, workerd) thường tự ném ở `deriveBits` trước dòng này; giữ dòng này làm lớp phòng thủ thứ hai
  // phòng nền tảng khác không ném. Từ chối.
  if (shared.every((b) => b === 0)) throw new Error("low_order_point");
  const key = await boxKey(tag, shared, ephPub, recipientPublic);
  return toBase64Url(concat(ephPub, await gcmSeal(key, padded, boxAad(tag, userId, id))));
}

// --- KEK ---

/** Worker secret `JOBS_KEK`: base64url đúng 32 byte (43 ký tự), dạng chuẩn duy nhất. Không thì null (Tự động tắt). */
export function parseKek(secret: unknown): Bytes | null {
  if (typeof secret !== "string" || !/^[\w-]{43}$/.test(secret)) return null;
  const bytes = fromBase64Url(secret);
  // Từ chối cách viết khác của cùng 32 byte (bit thừa ở ký tự cuối khác 0).
  return bytes.length === KEY && toBase64Url(bytes) === secret ? bytes : null;
}
