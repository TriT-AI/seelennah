import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { Momo, useMomo, useSmallMomo } from "../Momo";
import { PAGES, type Page, found } from "../momoBook";
import { Sheet } from "../Sheet";
import { type Song, voice } from "../sounds";
import { sing } from "../momoPlay";

const LIVE_MS = 3200; // đủ đọc nghĩa

/** Nút mở sổ, chỉ có khi theme có Momo. */
export function BookButton() {
  const [open, setOpen] = useState(false);
  if (!useMomo()) return null;
  return (
    <>
      <button type="button" className="icon" aria-label="Sổ Momo" onClick={() => setOpen(true)}><Icon name="book" /></button>
      {open && <MomoBook onClose={() => setOpen(false)} />}
    </>
  );
}

function MomoBook({ onClose }: { onClose: () => void }) {
  const [have] = useState(found);
  const [playing, setPlaying] = useState<{ page: Page; turn: number } | null>(null);
  const sung = useRef<Song | null>(null);
  const ready = useSmallMomo();
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => setPlaying(null), Math.max(playing.page.act.ms, LIVE_MS));
    return () => clearTimeout(timer);
  }, [playing]);

  const replay = (page: Page) => {
    if (page.act.tone) voice(sung.current = sing(page.act.tone, sung.current));
    setPlaying((old) => ({ page, turn: (old?.turn ?? 0) + 1 }));
  };
  return (
    <Sheet title="Sổ Momo" onClose={onClose}>
      <p className="muted">{have.size === PAGES.length ? "Đủ bộ rồi! Bạn hiểu Momo nhất nhà." : `Đã gặp ${have.size}/${PAGES.length} kiểu. Chạm để xem nghĩa.`}</p>
      <ul className="book">
        {PAGES.map((page) => {
          const live = playing?.page === page;
          return (
            <li key={page.id}>
              {have.has(page.id)
                ? <button type="button" className="book__page" onClick={() => replay(page)}>
                    <span className="book__art">{ready && <Momo key={live ? playing.turn : "still"} size="mini" live={live} mood={page.act.mood} />}</span>
                    <b>{page.name}</b>
                    <span className="book__line" lang={live ? undefined : "de"} aria-live="polite">{live ? page.de.meaning : page.de.text}</span>
                  </button>
                : <div className="book__page book__page--new"><span className="book__art" aria-hidden="true">?</span><span className="visually-hidden">Chưa gặp: </span>{page.hint}</div>}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
