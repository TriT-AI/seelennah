import { useState } from "react";
import { REACTIONS, UNDO_MS } from "../../chat/marks";
import { PHOTO_TEXT, VOICE_TEXT, clock, tidyLine } from "../../chat/media";
import { Icon } from "../Icon";
import type { Message } from "../room";
import { Sheet } from "../Sheet";

const NAMES: Record<string, string> = { "❤️": "Thương", "😂": "Cười", "😮": "Ngạc nhiên", "😢": "Buồn", "😡": "Giận", "👍": "Thích" };
export const WITHDRAWN = "Tin đã thu hồi";

/** Một dòng của tin gốc, luôn lấy từ bản trong máy này. */
export const excerpt = (m: Message): string =>
  m.withdrawn ? WITHDRAWN : m.text === null ? "Tin không đọc được" : m.photo ? PHOTO_TEXT : m.voice ? `${VOICE_TEXT} ${clock(m.voice.s)}` : tidyLine(m.text, 80) || "…";

/** Bản nháp, ảnh và tin thoại thì chữ của tin chỉ là lời giới thiệu, chép ra không có ích. */
const canCopy = (m: Message) => m.text !== null && !m.photo && !m.voice && !m.draft;

/** Server và máy kia tự xét lại hạn 24 giờ; ở đây chỉ để không mời bấm một nút vô ích. */
const canUndo = (m: Message, me: string) => m.from === me && m.state === "sent" && !m.undoing && Date.now() - m.at < UNDO_MS;

/** Tin chưa tới server thì chưa có gì để trỏ tới. */
export const canReplyTo = (m: Message) => m.state === "sent" && !m.withdrawn && m.text !== null;

type MenuProps = { m: Message; me: string; onReact: (e: string) => void; onReply: () => void; onCopy: () => void; onUndo: () => void; onClose: () => void };

export function MessageMenu({ m, me, onReact, onReply, onCopy, onUndo, onClose }: MenuProps) {
  const [sure, setSure] = useState(false);
  const now = m.reactions?.find((r) => r.from === me)?.e;
  if (sure) {
    return (
      <Sheet title="Thu hồi tin này?" onClose={onClose}>
        <p>Tin biến mất ở cả hai máy. Người ấy có thể đã đọc.</p>
        <button type="button" className="danger" onClick={onUndo}><Icon name="trash" />Thu hồi</button>
        <button type="button" className="plain" onClick={() => setSure(false)}>Giữ lại</button>
      </Sheet>
    );
  }
  return (
    <Sheet title="Tin nhắn" onClose={onClose}>
      {m.state === "sent" && (
        <div className="react" role="group" aria-label="Thả biểu tượng">
          {REACTIONS.map((e) => <button key={e} type="button" className="plain" aria-label={NAMES[e]} aria-pressed={e === now} onClick={() => onReact(e === now ? "" : e)}>{e}</button>)}
        </div>
      )}
      <div className="more">
        {canReplyTo(m) && <button type="button" className="row" onClick={onReply}><Icon name="reply" />Trả lời</button>}
        {canCopy(m) && <button type="button" className="row" onClick={onCopy}><Icon name="copy" />Sao chép</button>}
        {canUndo(m, me) && <button type="button" className="row row--danger" onClick={() => setSure(true)}><Icon name="trash" />Thu hồi</button>}
      </div>
    </Sheet>
  );
}

export function Reactions({ list, me, partner }: { list: NonNullable<Message["reactions"]>; me: string; partner: string }) {
  const kinds = [...new Set(list.map((r) => r.e))];
  return (
    <span className="reactions">
      <span className="visually-hidden">{list.map((r) => `${r.from === me ? "Bạn" : partner} thả ${NAMES[r.e]}`).join(", ")}</span>
      <span aria-hidden="true">{kinds.join("")}{kinds.length < list.length && ` ${list.length}`}</span>
    </span>
  );
}

export function ReplyBar({ to, me, partner, onCancel }: { to: Message; me: string; partner: string; onCancel: () => void }) {
  return (
    <div className="replying">
      <p><b>{to.from === me ? "Trả lời tin của bạn" : `Trả lời ${partner}`}</b><span>{excerpt(to)}</span></p>
      <button type="button" className="icon" aria-label="Bỏ trả lời" onPointerDown={(e) => e.preventDefault()} onClick={onCancel}><Icon name="close" /></button>
    </div>
  );
}

type QuoteProps = { mine: boolean; m: Message; target: Message | undefined; hasMore: boolean; me: string; partner: string; onJump: () => void };

/** Khung trích trên tin trả lời. Tin gốc phải đứng trước: mã trỏ tới tin mới hơn là bịa. */
export function Quote({ mine, m, target, hasMore, me, partner, onJump }: QuoteProps) {
  const found = target && (target.seq ?? Infinity) < (m.seq ?? Infinity) ? target : undefined;
  const older = !target && hasMore;
  return (
    <button type="button" className={mine ? "quote quote--mine" : "quote"} disabled={!found && !older} onClick={onJump}>
      <span className="visually-hidden">Trả lời: </span>
      {found && <b>{found.from === me ? "Bạn" : partner}</b>}
      <span>{found ? excerpt(found) : older ? "Tin cũ hơn" : "Không tìm thấy tin"}</span>
    </button>
  );
}
