import sodium from "libsodium-wrappers";
import { open, seal } from "./aead";
import { type Bytes, fromUtf8, hkdf, randomBytes, toBase64Url, utf8 } from "./encoding";

const BLOCK = 1024;
export const MAX_JSON_BYTES = 32_000;

/** Tên ô chỉ nằm trong máy: server chỉ thấy `slot` (đã băm), không thấy tên. */
export type JobSlotName = "ai" | "cv" | "answers" | "profile" | "settings" | "tracker";

const aad = (userId: string, slot: string) => JSON.stringify(["seelennah/jobs/v1", userId, slot]);

/** Khóa hồ sơ Tìm việc: 32 byte ngẫu nhiên, tạo một lần cho mỗi người. */
export const newJobKey = (): Bytes => randomBytes(32);

/** Định danh ô gửi lên server: 16 byte HKDF, 22 ký tự base64url. */
export async function jobSlot(jobKey: Bytes, name: JobSlotName): Promise<string> {
  return toBase64Url(await hkdf(jobKey, `seelennah/jobs-slot/v1:${name}`, 16));
}

export async function sealJobSlot(jobKey: Bytes, userId: string, slot: string, value: unknown): Promise<string> {
  await sodium.ready;
  // undefined, hàm, symbol: JSON.stringify trả undefined, hộp sẽ rỗng và không bao giờ mở lại được. Từ chối.
  const text = JSON.stringify(value) as string | undefined;
  if (text === undefined) throw new Error("no_value");
  const json = utf8(text);
  if (json.length > MAX_JSON_BYTES) throw new Error("too_big");
  return seal(jobKey, sodium.pad(json, BLOCK), aad(userId, slot));
}

export async function openJobSlot(jobKey: Bytes, userId: string, slot: string, box: string): Promise<unknown> {
  await sodium.ready;
  const padded = await open(jobKey, box, aad(userId, slot));
  return JSON.parse(fromUtf8(sodium.unpad(padded, BLOCK)));
}
