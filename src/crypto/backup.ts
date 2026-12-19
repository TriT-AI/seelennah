import { open, seal } from "./aead";
import { fromUtf8, utf8 } from "./encoding";

export type RoomKey = { key: string; partnerName?: string };
/** `jobKey`: khóa Tìm việc (base64url). Bản sao cũ không có thì vẫn mở được. */
export type BackupData = { name: string; rooms: Record<string, RoomKey>; jobKey?: string };

const AAD = "seelennah/backup/v1";

/** Trường mà bản app này hiểu. Thêm trường mới vào BackupData thì phải thêm vào đây. */
const KNOWN: readonly string[] = ["name", "rooms", "jobKey"] satisfies (keyof BackupData)[];

/**
 * Trường ở cấp ngoài cùng mà bản này không biết (của bản app mới hơn). Trả undefined nếu không có.
 * Bỏ trường đã biết và `__proto__`: trường lạ không bao giờ được thay trường đã biết.
 */
export function unknownFields(data: object): Record<string, unknown> | undefined {
  const extra = Object.entries(data).filter(([name]) => !KNOWN.includes(name) && name !== "__proto__");
  return extra.length > 0 ? Object.fromEntries(extra) : undefined;
}

/** `extra`: trường lạ đã giữ lại từ bản sao trước, ghi lại nguyên vẹn. Trường đã biết luôn lấy từ `data`. */
export const sealBackup = (data: BackupData, key: Uint8Array, extra?: Record<string, unknown>): Promise<string> =>
  seal(key, utf8(JSON.stringify({ ...(extra && unknownFields(extra)), ...data })), AAD);

export const openBackup = async (box: string, key: Uint8Array): Promise<BackupData> =>
  JSON.parse(fromUtf8(await open(key, box, AAD)));
