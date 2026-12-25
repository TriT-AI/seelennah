import { useState } from "react";
import { CHEERS, type CheerKind, type DraftShare, type Win, cheerText, winText } from "../../jobs/share";
import { cheerMessage, draftTitle, shareFailText } from "../companion";
import { Icon } from "../Icon";
import { localDay } from "../jobsList";
import { cleanPhrase } from "../miss";
import type { Prank } from "../prank";
import type { Message } from "../room";
import { Sheet } from "../Sheet";
import { Linked } from "./ChatMedia";

/**
 * Nội dung bubble cho tin có thẻ. Mọi chữ hiện bằng JSX thường (văn bản thuần, `white-space: pre-wrap`), không có HTML nào
 * được diễn giải. Chữ của win và cheer dựng từ trường có cấu trúc đã qua kiểm khuôn ở room.ts, không lấy `text` của máy kia.
 * Tin không có thẻ thì hiện `text` như thường.
 */
export function ShareBody({ m, mine, cheered, onFeedback, onCheer, onPrank }: {
  m: Message; mine: boolean; cheered: Set<string>;
  onFeedback: (share: DraftShare) => void; onCheer: (win: Win) => void; onPrank: (prank: Prank) => void;
}) {
  if (m.draft) return <DraftCard share={m.draft} onFeedback={mine ? undefined : () => onFeedback(m.draft!)} />;
  if (m.win) {
    const win = m.win;
    return (
      <>
        <p data-testid="win-line">{winText(win, localDay(new Date()))}</p>
        {!mine && (cheered.has(win.day)
          ? <p className="share__done">Bạn đã động viên rồi ✓</p>
          : <button type="button" className="share__btn" onClick={() => onCheer(win)}><Icon name="heart" />Động viên</button>)}
      </>
    );
  }
  if (m.cheer) return <p data-testid="cheer-line">{cheerText(m.cheer, m.text ?? "")}</p>;
  if (m.prank && !mine) {
    const prank = m.prank;
    return <><p>{m.text}</p><button type="button" className="share__btn" onClick={() => onPrank(prank)}>Bày ra xem</button></>;
  }
  return <p>{m.text === null ? "Không giải mã được tin này." : <Linked text={m.text} />}</p>;
}

function DraftCard({ share, onFeedback }: { share: DraftShare; onFeedback?: () => void }) {
  return (
    <div className="share" data-testid="draft-card">
      <p className="share__title"><strong>{draftTitle(share)}</strong>{share.role ? ` · ${share.role}` : ""}</p>
      <details>
        <summary>Mở ra đọc</summary>
        <p className="share__body" data-testid="draft-body">{share.body}</p>
      </details>
      {onFeedback && <button type="button" className="share__btn" onClick={onFeedback}><Icon name="pen" />Góp ý</button>}
    </div>
  );
}

const PICKS = Object.entries(CHEERS) as [Exclude<CheerKind, "rieng">, string][];

/** Giống bảng Lời nhớ: câu chọn sẵn và một ô tự viết. Chỉ gửi khi bấm một nút trong bảng. */
export function CheerSheet({ win, onSend, onClose }: { win: Win; onSend: (made: { text: string; cheer: { kind: CheerKind; day: string } }) => Promise<void>; onClose: () => void }) {
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = cleanPhrase(custom);
  const send = async (kind: CheerKind) => {
    const made = cheerMessage(kind, custom, win.day);
    if (!made || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(made);
    } catch (e) {
      setError(shareFailText(e));
      setBusy(false);
    }
  };
  return (
    <Sheet title="Động viên" onClose={onClose}>
      <p className="hint">{winText(win, localDay(new Date()))}</p>
      {PICKS.map(([kind, text]) => (
        <button key={kind} type="button" className="secondary choice" disabled={busy} onClick={() => void send(kind)}>{text}</button>
      ))}
      <label>Hoặc tự viết
        <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={120} placeholder="Giỏi quá đi" autoComplete="off" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={busy || !clean} onClick={() => void send("rieng")}><Icon name="send" />Gửi lời này</button>
    </Sheet>
  );
}
