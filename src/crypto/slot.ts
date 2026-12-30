import sodium from "libsodium-wrappers";
import { open, seal } from "./aead";
import { type Bytes, fromUtf8, utf8 } from "./encoding";

const BLOCK = 1024;
export const MAX_JSON_BYTES = 32_000;

/**
 * Một ô dữ liệu riêng của một người (Tìm việc, tiến độ học). `aad` phải có nhãn của loại ô, `userId` và `slot`:
 * thiếu cái nào thì server tráo được hộp theo cái đó mà máy không biết.
 */
export async function sealSlot(key: Bytes, aad: string, value: unknown): Promise<string> {
  await sodium.ready;
  // undefined, hàm, symbol: JSON.stringify trả undefined, hộp sẽ rỗng và không bao giờ mở lại được. Từ chối.
  const text = JSON.stringify(value) as string | undefined;
  if (text === undefined) throw new Error("no_value");
  const json = utf8(text);
  if (json.length > MAX_JSON_BYTES) throw new Error("too_big");
  return seal(key, sodium.pad(json, BLOCK), aad);
}

export async function openSlot(key: Bytes, aad: string, box: string): Promise<unknown> {
  await sodium.ready;
  return JSON.parse(fromUtf8(sodium.unpad(await open(key, box, aad), BLOCK)));
}
