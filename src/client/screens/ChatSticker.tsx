import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { STICKERS, suggest } from "../../chat/stickers";
import { Sheet } from "../Sheet";
import { useStickerPack } from "../stickerPack";

const SETTLE_MS = 250; // từ khóa phải đứng yên chừng này mới hiện dải: gõ "hiểu" đi ngang qua "hi" thì không nháy

const calmQuery = () => matchMedia("(prefers-reduced-motion: reduce)");
const watchCalm = (listener: () => void) => {
  const query = calmQuery();
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/** `emoji` phải nằm trong bảng STICKERS. Gói chưa tải xong thì hiện emoji của máy, nên không bao giờ trống. */
export function StickerArt({ emoji, moving = false }: { emoji: string; moving?: boolean }) {
  const art = useStickerPack()?.get(emoji);
  const calm = useSyncExternalStore(watchCalm, () => calmQuery().matches);
  if (!art) return <span className="sticker">{emoji}</span>;
  const live = moving && !calm;
  return <img className="sticker" src={live ? art.moving : art.still} alt={emoji} data-moving={live || undefined} draggable={false} />;
}

function StickerButton({ emoji, moving, onSend }: { emoji: string; moving?: boolean; onSend: (emoji: string) => void }) {
  return (
    // Như nút Gửi: chặn ở đây đủ cho Android và máy tính. iPhone vẫn đóng bàn phím, nên Chat.tsx còn gọi focus() sau khi gửi từ dải.
    <button type="button" className="sticker-btn" aria-label={`Gửi sticker ${STICKERS[emoji]}`} onPointerDown={(e) => e.preventDefault()} onClick={() => onSend(emoji)}>
      <StickerArt emoji={emoji} moving={moving} />
    </button>
  );
}

/** Dải trên ô soạn. `whole`: cả ô chỉ có đúng từ khóa, gửi xong thì xóa được. */
export function StickerStrip({ text, onSend }: { text: string; onSend: (emoji: string, whole: boolean) => void }) {
  const found = useMemo(() => suggest(text), [text]);
  const now = found.list.join(" ");
  const [settled, setSettled] = useState("");
  useEffect(() => {
    if (!now) return setSettled("");
    const timer = window.setTimeout(() => setSettled(now), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [now]);
  if (!now || !settled) return null;
  return (
    <div className="sticker-strip" role="group" aria-label="Gợi ý sticker">
      {settled.split(" ").map((emoji) => <StickerButton key={emoji} emoji={emoji} moving onSend={(e) => onSend(e, found.whole)} />)}
    </div>
  );
}

export function StickerSheet({ onSend, onClose }: { onSend: (emoji: string) => void; onClose: () => void }) {
  return (
    <Sheet title="Sticker" onClose={onClose}>
      <div className="sticker-grid">{Object.keys(STICKERS).map((emoji) => <StickerButton key={emoji} emoji={emoji} onSend={onSend} />)}</div>
    </Sheet>
  );
}
