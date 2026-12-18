import { open, seal } from "./aead";
import { fromUtf8, utf8 } from "./encoding";

export type RoomKey = { key: string; partnerName?: string };
/** `jobKey`: khóa Tìm việc (base64url). Bản sao cũ không có thì vẫn mở được. */
export type BackupData = { name: string; rooms: Record<string, RoomKey>; jobKey?: string };

const AAD = "seelennah/backup/v1";

export const sealBackup = (data: BackupData, key: Uint8Array): Promise<string> =>
  seal(key, utf8(JSON.stringify(data)), AAD);

export const openBackup = async (box: string, key: Uint8Array): Promise<BackupData> =>
  JSON.parse(fromUtf8(await open(key, box, AAD)));
