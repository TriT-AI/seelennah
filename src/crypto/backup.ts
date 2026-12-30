import { open, seal } from "./aead";
import { fromUtf8, utf8 } from "./encoding";

export type RoomKey = { key: string; partnerName?: string };
/**
 * Khóa riêng của một người, mỗi loại dữ liệu một khóa: Tìm việc, tiến độ học. Mọi chỗ mang khóa qua lại giữa vault và
 * bản sao đều đi theo danh sách này, để thêm khóa mới thì không sót chỗ nào.
 */
export const OWN_KEYS = ["jobKey", "studyKey"] as const;
export type OwnKey = (typeof OWN_KEYS)[number];
/** Khóa riêng ở dạng base64url. Bản sao cũ không có thì vẫn mở được. */
export type OwnKeys = Partial<Record<OwnKey, string>>;
export type BackupData = { name: string; rooms: Record<string, RoomKey> } & OwnKeys;

const AAD = "seelennah/backup/v1";

/** Trường mà bản app này hiểu. Thêm trường mới vào BackupData thì phải thêm vào đây. */
const KNOWN: readonly string[] = ["name", "rooms", ...OWN_KEYS] satisfies (keyof BackupData)[];

/**
 * Trường ở cấp ngoài cùng mà bản này không biết (của bản app mới hơn). Trả undefined nếu không có.
 * Bỏ trường đã biết và `__proto__`: trường lạ không bao giờ được thay trường đã biết.
 */
export function unknownFields(data: object): Record<string, unknown> | undefined {
  const extra = Object.entries(data).filter(([name]) => !KNOWN.includes(name) && name !== "__proto__");
  return extra.length > 0 ? Object.fromEntries(extra) : undefined;
}

/** Khóa riêng tìm được trong các nguồn, nguồn đứng trước thắng. */
export const ownKeysOf = (...sources: (object | undefined)[]): OwnKeys =>
  Object.fromEntries(OWN_KEYS.flatMap((name) => {
    const key = sources.map((source) => (source as Record<string, unknown> | undefined)?.[name]).find((value) => typeof value === "string" && value !== "");
    return key === undefined ? [] : [[name, key]];
  }));

/** `extra`: trường lạ đã giữ lại từ bản sao trước, ghi lại nguyên vẹn. Trường đã biết luôn lấy từ `data`. */
export const sealBackup = (data: BackupData, key: Uint8Array, extra?: Record<string, unknown>): Promise<string> =>
  seal(key, utf8(JSON.stringify({ ...(extra && unknownFields(extra)), ...data })), AAD);

export const openBackup = async (box: string, key: Uint8Array): Promise<BackupData> =>
  JSON.parse(fromUtf8(await open(key, box, AAD)));
