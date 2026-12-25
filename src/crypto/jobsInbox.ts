// Phía MÁY NGƯỜI DÙNG của hộp "Việc mới" (docs/protocol.md, mục "Tự động"). Chỉ chạy ở trình duyệt/Node,
// KHÔNG chạy trong Worker: ở đây dùng libsodium cho X25519, mà libsodium lỗi trong workerd.
import sodium from "libsodium-wrappers";
import { boxAad, boxKey, gcmOpen, INBOX_TAG, RUN_TAG, unpadInbox, unpadRun } from "./autoBox";
import { type Bytes, fromBase64Url, hkdf } from "./encoding";

/**
 * Khóa hộp sinh từ `jobKey` (không cất khóa bí mật riêng): có lại `jobKey` khi khôi phục là có lại hộp.
 * `secret` là 32 byte HKDF; libsodium tự "kẹp" (clamp) khi nhân điểm, nên 32 byte bất kỳ đều dùng được.
 */
export const jobBoxKeys = (jobKey: Bytes): Promise<BoxKeys> => boxKeys(jobKey, "seelennah/jobs-box/v1");

/** Khóa nhận kết quả lượt AI. Chuỗi `info` riêng: khóa công khai này gửi kèm mỗi lượt AI, không dùng chung với hộp "Việc mới". */
export const runBoxKeys = (jobKey: Bytes): Promise<BoxKeys> => boxKeys(jobKey, "seelennah/ai-run-box/v1");

export type BoxKeys = { secret: Bytes; publicKey: Bytes };
async function boxKeys(jobKey: Bytes, info: string): Promise<BoxKeys> {
  await sodium.ready;
  const secret = await hkdf(jobKey, info, 32);
  return { secret, publicKey: sodium.crypto_scalarmult_base(secret) as Bytes };
}

/** Ném nếu sai khóa, sai người, sai id, hộp bị sửa, hay đệm sai. Trả nội dung đã bỏ đệm. */
export const openInbox = async (secret: Bytes, publicKey: Bytes, userId: string, id: string, box: string): Promise<Uint8Array> =>
  unpadInbox(await openBox(INBOX_TAG, secret, publicKey, userId, id, box));

export const openRun = async ({ secret, publicKey }: BoxKeys, userId: string, id: string, box: string): Promise<Uint8Array> =>
  unpadRun(await openBox(RUN_TAG, secret, publicKey, userId, id, box));

async function openBox(tag: string, secret: Bytes, publicKey: Bytes, userId: string, id: string, box: string): Promise<Bytes> {
  await sodium.ready;
  const bytes = fromBase64Url(box);
  if (bytes.length < 32) throw new Error("box_too_short");
  const ephPub = bytes.slice(0, 32);
  // crypto_scalarmult ném nếu kết quả toàn 0 (điểm bậc thấp).
  const shared = sodium.crypto_scalarmult(secret, ephPub) as Bytes;
  return gcmOpen(await boxKey(tag, shared, ephPub, publicKey), bytes.subarray(32), boxAad(tag, userId, id));
}
