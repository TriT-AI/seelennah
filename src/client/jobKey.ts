import { newJobKey } from "../crypto/jobs";
import { ownKey } from "./ownKey";

/** Màn Tìm việc so đúng câu này để mời xóa dữ liệu, cho người không còn máy cũ. */
export const KEY_ELSEWHERE = "Khóa Tìm việc đang ở máy khác: mở Tìm việc trên máy cũ một lần, rồi bấm Thử lại ở đây.";

/** Khóa Tìm việc của người dùng. */
export const { ensure: ensureJobKey } = ownKey({ field: "jobKey", create: newJobKey, slotsPath: "/jobs/slots", elsewhere: KEY_ELSEWHERE });
