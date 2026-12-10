import sodium from "libsodium-wrappers";
import { type Bytes, concat, fromBase64Url, randomBytes, toBase64Url } from "./encoding";

const NONCE = 24;

/** Mã hóa XChaCha20-Poly1305. `aad` không được giấu, nhưng sửa nó thì không giải mã được. */
export async function seal(key: Uint8Array, plain: Uint8Array, aad: string): Promise<string> {
  await sodium.ready;
  const nonce = randomBytes(NONCE);
  const cipher = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, aad, null, nonce, key);
  return toBase64Url(concat(nonce, cipher));
}

/** Ném lỗi nếu sai khóa, sai `aad`, hoặc dữ liệu bị sửa. */
export async function open(key: Uint8Array, box: string, aad: string): Promise<Bytes> {
  await sodium.ready;
  const bytes = fromBase64Url(box);
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null, bytes.subarray(NONCE), aad, bytes.subarray(0, NONCE), key,
  ) as Bytes;
}
