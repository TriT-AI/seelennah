import { fromBase64Url } from "../crypto/encoding";
import { openBox } from "../crypto/message";
import { isMiss, missText } from "./miss";
import type { Vault } from "./vault";

export type LastMessage = { room: string; from: string; id: string; box: string; profile: string | null };
type Notice = { title: string; body: string };

const GENERIC: Notice = { title: "Seelennah", body: "Bạn có tin nhắn mới" };

// Mỗi tin chỉ mang MỘT trong các trường này (docs/protocol.md; room.ts đếm cùng cách). Danh sách chép lại ở đây vì file này chạy
// trong service worker, không nên kéo room.ts vào.
const KINDS = ["miss", "draft", "win", "cheer", "photo", "voice", "link", "prank", "react", "undo"] as const;

/** Màn hình khóa ai cũng nhìn được, nên chỉ lời nhớ mới hiện rõ; tin thường thì không. */
export async function noticeFor(last: LastMessage | null, vault: Pick<Vault, "rooms"> | null): Promise<Notice> {
  const saved = last && vault?.rooms[last.room];
  if (!last || !saved) return GENERIC;
  try {
    const key = fromBase64Url(saved.key);
    const { room, from } = last;
    const content = (await openBox(key, { room, from, id: last.id, kind: "msg" }, last.box)) as Record<string, unknown>;
    // Hai trường trở lên: trong app đây là tin thường, nên màn hình khóa cũng không được hiện lời nhớ.
    if (KINDS.filter((kind) => content[kind] !== undefined).length > 1) return GENERIC;
    const { miss, far } = content;
    if (!isMiss(miss)) return GENERIC;
    const profile = last.profile && (await openBox(key, { room, from, id: "profile", kind: "profile" }, last.profile)
      .catch(() => null) as { name?: unknown } | null);
    const name = profile && typeof profile.name === "string" ? profile.name.slice(0, 40) : "Người ấy";
    return { title: name, body: missText(miss, far) };
  } catch {
    return GENERIC;
  }
}
