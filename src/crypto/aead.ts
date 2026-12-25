import sodium from "libsodium-wrappers";
import { type Bytes, concat, fromBase64Url, randomBytes, toBase64Url } from "./encoding";

const NONCE = 24;

/** Mã hóa XChaCha20-Poly1305. `aad` không được giấu, nhưng sửa nó thì không giải mã được. */
export const seal = async (key: Uint8Array, plain: Uint8Array, aad: string): Promise<string> => toBase64Url(await sealBytes(key, plain, aad));

/** Như `seal`, giữ nguyên byte (ảnh): không phình thêm 1/3 vì base64. */
export async function sealBytes(key: Uint8Array, plain: Uint8Array, aad: string): Promise<Bytes> {
  await sodium.ready;
  const nonce = randomBytes(NONCE);
  return concat(nonce, sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, aad, null, nonce, key));
}

/** Ném lỗi nếu sai khóa, sai `aad`, hoặc dữ liệu bị sửa. */
export const open = async (key: Uint8Array, box: string, aad: string): Promise<Bytes> => openBytes(key, fromBase64Url(box), aad);

export async function openBytes(key: Uint8Array, bytes: Uint8Array, aad: string): Promise<Bytes> {
  await sodium.ready;
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null, bytes.subarray(NONCE), aad, bytes.subarray(0, NONCE), key,
  ) as Bytes;
}
