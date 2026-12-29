import { newStudyKey } from "../crypto/study";
import { ownKey } from "./ownKey";

export const STUDY_KEY_ELSEWHERE = "Khóa bản sao đang ở máy khác. Mở Học trên máy đó một lần.";

/** Khóa tiến độ học của người dùng. */
export const { ensure: ensureStudyKey, forget: forgetStudyKey } = ownKey({ field: "studyKey", create: newStudyKey, slotsPath: "/study", elsewhere: STUDY_KEY_ELSEWHERE });
