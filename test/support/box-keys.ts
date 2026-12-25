// Đóng vai MÁY NGƯỜI DÙNG khi test chạy trong workerd (nơi libsodium không chạy được): sinh khóa hộp từ `jobKey`
// và mở hộp "Việc mới" chỉ bằng WebCrypto. Cùng khuôn với src/crypto/jobsInbox.ts (HKDF(jobKey, "seelennah/jobs-box/v1"),
// rồi ECIES); test/unit/auto-run-payload.test.ts so hai bên với nhau bằng libsodium thật để chắc chúng khớp.
import { boxAad, boxKey, gcmOpen, INBOX_TAG, RUN_TAG, unpadInbox, unpadRun } from "../../src/crypto/autoBox";
import { type Bytes, concat, fromBase64Url, fromUtf8, hkdf } from "../../src/crypto/encoding";

// Tiền tố PKCS#8 của khóa riêng X25519 (RFC 8410): WebCrypto chỉ nhận khóa riêng X25519 ở dạng pkcs8/jwk, không nhận "raw".
const PKCS8 = Uint8Array.from([0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20]);

export type BoxKeys = { privateKey: CryptoKey; publicKey: Bytes };

export async function boxKeysFromJobKey(jobKey: Bytes, info = "seelennah/jobs-box/v1"): Promise<BoxKeys> {
  const secret = await hkdf(jobKey, info, 32);
  const privateKey = await crypto.subtle.importKey("pkcs8", concat(PKCS8, secret), { name: "X25519" }, true, ["deriveBits"]);
  const jwk = await crypto.subtle.exportKey("jwk", privateKey);
  return { privateKey, publicKey: fromBase64Url((jwk as JsonWebKey).x!) };
}

/** Mở hộp và trả JSON đã phân tích. Ném nếu sai khóa, sai người, sai id, hay hộp bị sửa. */
export const openBox = async (keys: BoxKeys, userId: string, id: string, box: string): Promise<unknown> =>
  JSON.parse(fromUtf8(unpadInbox(await open(INBOX_TAG, keys, userId, id, box))));

/** Mở kết quả lượt AI giữ hộ (khóa từ `boxKeysFromJobKey(jobKey, "seelennah/ai-run-box/v1")`). */
export const openRunBox = async (keys: BoxKeys, userId: string, id: string, box: string): Promise<string> =>
  fromUtf8(unpadRun(await open(RUN_TAG, keys, userId, id, box)));

async function open(tag: string, keys: BoxKeys, userId: string, id: string, box: string): Promise<Bytes> {
  const bytes = fromBase64Url(box);
  const ephPub = bytes.slice(0, 32);
  const peer = await crypto.subtle.importKey("raw", ephPub, { name: "X25519" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: peer } as never, keys.privateKey, 256)) as Bytes;
  return gcmOpen(await boxKey(tag, shared, ephPub, keys.publicKey), bytes.subarray(32), boxAad(tag, userId, id));
}
