// Phần thuần của "Người ấy đồng hành" ở giao diện: câu báo lỗi, chữ gửi kèm, lời động viên dựng đúng khuôn.
// Không đụng React, DOM hay mạng. Mọi thứ gửi đi vẫn phải qua kiểm khuôn của `sendText` (room.ts).
import { cleanChars } from "../jobs/frame";
import { type Cheer, type CheerKind, CHEERS, type DraftShare, cheerText } from "../jobs/share";
import { cleanPhrase } from "./miss";
import type { Extra } from "./room";

/** Cầu nối từ ChatScreen xuống các màn Tìm việc. `null` hay vắng mặt: chưa ghép cặp, không có nút gửi nào. */
export type Companion = {
  partnerName: string;
  send: (text: string, extra: Extra) => Promise<void>;
};

/** `sendText` ném mã lỗi ngắn khi thứ định gửi hỏng khuôn. Người dùng chỉ thấy câu tiếng Việt, không thấy mã. */
export function shareFailText(_error: unknown): string {
  return "Không gửi được. Nội dung này không hợp lệ để gửi, hãy thử lại sau khi sửa.";
}

export const draftTitle = (share: DraftShare): string => (share.kind === "letter" ? "Bản nháp thư" : "Bản nháp CV");

/** Chữ đi kèm để máy cũ vẫn hiện được tin. Máy mới dựng thẻ từ `draft`. Không mang nội dung bản nháp. */
export const draftIntro = (share: DraftShare): string => (share.role ? `${draftTitle(share)}: ${share.role}` : draftTitle(share));

/** Câu mở đầu đưa vào ô soạn tin khi bấm "Góp ý". Người dùng tự viết tiếp rồi tự bấm gửi. */
export const feedbackStart = (share: DraftShare): string => `Góp ý về ${draftTitle(share).toLowerCase()}${share.role ? ` “${share.role}”` : ""}: `;

/** Lời động viên: chữ và trường `cheer`. Câu tự viết rỗng thì `null` (không có gì để gửi). */
export function cheerMessage(kind: CheerKind, custom: string, day: string): { text: string; cheer: Cheer } | null {
  const cheer: Cheer = { kind, day };
  if (kind !== "rieng") return { text: CHEERS[kind], cheer };
  const phrase = cleanPhrase(cleanChars(custom));
  return phrase === "" ? null : { text: cheerText(cheer, phrase), cheer };
}

/** Những ngày mình đã động viên rồi, để không bày thêm nút cho cùng một tin vui. */
export function cheeredDays(messages: readonly { from: string; cheer?: Cheer }[], me: string): Set<string> {
  return new Set(messages.filter((m) => m.from === me && m.cheer).map((m) => m.cheer!.day));
}

