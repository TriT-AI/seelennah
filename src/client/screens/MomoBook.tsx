import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { Momo, useMomo, useSmallMomo } from "../Momo";
import { PAGES, type Page, found } from "../momoBook";
import { Sheet } from "../Sheet";
import { clipMs, soundOn, voice } from "../sounds";
import type { Speech } from "../speech";

const LIVE_MS = 3200; // đủ nghe câu tiếng Đức và đọc nghĩa

/** Nút mở sổ, chỉ có khi theme có Momo. */
export function BookButton({ speech }: { speech: Speech }) {
  const [open, setOpen] = useState(false);
  if (!useMomo()) return null;
  return (
    <>
      <button type="button" className="icon" aria-label="Sổ Momo" onClick={() => setOpen(true)}><Icon name="book" /></button>
      {open && <MomoBook speech={speech} onClose={() => setOpen(false)} />}
    </>
  );
}

function MomoBook({ speech, onClose }: { speech: Speech; onClose: () => void }) {
  const [have] = useState(found);
  const [playing, setPlaying] = useState<{ page: Page; turn: number } | null>(null);
  const ready = useSmallMomo();
  useEffect(() => {
    if (!playing) return;
    const { act, de } = playing.page, sound = act.sound && clipMs(act.sound, act.rate);
    if (act.sound) voice(act.sound, { rate: act.rate });
    const talk = window.setTimeout(() => { if (soundOn()) speech.say(de.text); }, sound);
    const timer = window.setTimeout(() => setPlaying(null), Math.max(act.ms, LIVE_MS));
    return () => { clearTimeout(talk); clearTimeout(timer); };
  }, [playing]);

  const replay = (page: Page) => {
    speech.hush();
    setPlaying((old) => ({ page, turn: (old?.turn ?? 0) + 1 }));
  };
  return (
    <Sheet title="Sổ Momo" onClose={onClose}>
      <p className="muted">{have.size === PAGES.length ? "Đủ bộ rồi! Bạn hiểu Momo nhất nhà." : `Đã gặp ${have.size}/${PAGES.length} kiểu. Chạm để nghe và xem nghĩa.`}</p>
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
