// Phía MÁY NGƯỜI DÙNG của hộp "Việc mới" (docs/protocol.md, mục "Tự động"). Chỉ chạy ở trình duyệt/Node,
// KHÔNG chạy trong Worker: ở đây dùng libsodium cho X25519, mà libsodium lỗi trong workerd.
import sodium from "libsodium-wrappers";
import { gcmOpen, inboxAad, inboxKey, unpadInbox } from "./autoBox";
import { type Bytes, fromBase64Url, hkdf } from "./encoding";

/**
 * Khóa hộp sinh từ `jobKey` (không cất khóa bí mật riêng): có lại `jobKey` khi khôi phục là có lại hộp.
 * `secret` là 32 byte HKDF; libsodium tự "kẹp" (clamp) khi nhân điểm, nên 32 byte bất kỳ đều dùng được.
 */
export async function jobBoxKeys(jobKey: Bytes): Promise<{ secret: Bytes; publicKey: Bytes }> {
  await sodium.ready;
  const secret = await hkdf(jobKey, "seelennah/jobs-box/v1", 32);
  return { secret, publicKey: sodium.crypto_scalarmult_base(secret) as Bytes };
}

/** Ném nếu sai khóa, sai người, sai id, hộp bị sửa, hay đệm sai. Trả nội dung đã bỏ đệm. */
export async function openInbox(
  secret: Bytes, publicKey: Bytes, userId: string, id: string, box: string,
): Promise<Uint8Array> {
  await sodium.ready;
  const bytes = fromBase64Url(box);
  if (bytes.length < 32) throw new Error("box_too_short");
  const ephPub = bytes.slice(0, 32);
  // crypto_scalarmult ném nếu kết quả toàn 0 (điểm bậc thấp).
  const shared = sodium.crypto_scalarmult(secret, ephPub) as Bytes;
  return unpadInbox(await gcmOpen(await inboxKey(shared, ephPub, publicKey), bytes.subarray(32), inboxAad(userId, id)));
}
