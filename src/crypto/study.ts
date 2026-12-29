import { type Bytes, hkdf, randomBytes, toBase64Url } from "./encoding";
import { openSlot, sealSlot } from "./slot";

/** `days`: ngày đã học. `grammar`: các điểm ngữ pháp. `plan`: lộ trình và cách học có tác dụng tới đâu. `lesson:<mã chủ đề>`: các từ của một chủ đề. Tên chỉ nằm trong máy, server chỉ thấy `slot` đã băm. */
export type StudySlotName = "days" | "grammar" | "plan" | `lesson:${string}`;

/** Mã chủ đề là `<ngôn ngữ>-<mã>` (src/study/parse.ts). Không kiểm thì hai chỗ trong code có thể vô tình dùng chung một ô. */
const LESSON_NAME = /^lesson:[a-z]{2}-[\w-]{1,40}$/;

const aad = (userId: string, slot: string) => JSON.stringify(["seelennah/study/v1", userId, slot]);

/** Khóa tiến độ học: 32 byte ngẫu nhiên, tạo một lần cho mỗi người. */
export const newStudyKey = (): Bytes => randomBytes(32);

/** Định danh ô gửi lên server: 16 byte HKDF, 22 ký tự base64url. */
export async function studySlot(key: Bytes, name: StudySlotName): Promise<string> {
  if (name !== "days" && name !== "grammar" && name !== "plan" && !LESSON_NAME.test(name)) throw new Error("bad_slot_name");
  return toBase64Url(await hkdf(key, `seelennah/study-slot/v1:${name}`, 16));
}

export const sealStudySlot = (key: Bytes, userId: string, slot: string, value: unknown): Promise<string> => sealSlot(key, aad(userId, slot), value);
export const openStudySlot = (key: Bytes, userId: string, slot: string, box: string): Promise<unknown> => openSlot(key, aad(userId, slot), box);
