import { type CSSProperties, useEffect, useRef, useState } from "react";
import { PrankArt, Cat, Lips, Mosquito, Paw, Splat } from "./PrankArt";
import { LEVELS, type Level, PRANKS, type Prank, type PrankKind, REVENGE, pranksOn, setPranks, stainCount } from "./prank";
import { Sheet } from "./Sheet";
import { play } from "./sounds";

const FULL_MS = 3_200; // giữ bao lâu thì đầy lực
const levelAt = (ms: number): Level => (ms < FULL_MS * 0.3 ? 1 : ms < FULL_MS * 0.8 ? 2 : 3);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

type SheetProps = { partner: string; back?: boolean; fire?: boolean; onSend: (prank: Prank) => void; onClose: () => void };

/** Chọn đòn, giữ nút để nạp lực, thả ra là gửi. */
export function PrankSheet({ partner, back = false, fire = false, onSend, onClose }: SheetProps) {
  const [kind, setKind] = useState<PrankKind>("meo");
  const [level, setLevel] = useState<Level | null>(null); // null: chưa giữ
  const [on, setOn] = useState(pranksOn);
  const from = useRef(0);
  const sent = useRef(false);

  useEffect(() => {
    if (level === null) return;
    const timer = window.setInterval(() => setLevel(levelAt(performance.now() - from.current)), 80);
    return () => clearInterval(timer);
  }, [level === null]);

  const start = () => {
    if (from.current || sent.current) return;
    from.current = performance.now();
    setLevel(1);
  };
  const cancel = () => { from.current = 0; setLevel(null); };
  const send = (power: Level) => {
    if (sent.current) return;
    sent.current = true;
    play("knew");
    onSend({ kind, level: power, back, fire });
  };
  const release = () => { if (from.current) send(levelAt(performance.now() - from.current)); };

  return (
    <Sheet title={back ? "Trả đũa, mạnh gấp đôi" : `Quậy máy ${partner}`} onClose={onClose}>
      <div className="prank__picks" role="group" aria-label="Chọn đòn">
        {(Object.keys(PRANKS) as PrankKind[]).map((key) => (
          <button key={key} type="button" className="secondary choice" aria-pressed={key === kind} disabled={level !== null} onClick={() => setKind(key)}><PrankArt kind={key} />{PRANKS[key].name}</button>
        ))}
      </div>
      <button type="button" className={`prank__hold ${level === null ? "" : "prank__hold--on"}`} style={{ "--full": `${FULL_MS}ms` } as CSSProperties}
        onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); start(); } }}
        onPointerUp={release} onPointerCancel={cancel} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) start(); } }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") release(); }}
        // VoiceOver chỉ gửi click, không giữ được: vẫn quậy được, ở mức nhẹ.
        onClick={() => send(1)}>
        <span>{level === null ? "Giữ để nạp lực" : `${LEVELS[level]}, thả ra!`}</span>
      </button>
      <button type="button" className="secondary" aria-pressed={on} onClick={() => { setPranks(!on); setOn(!on); }}>{on ? "Máy này: cho quậy" : "Máy này: đang tạm nghỉ"}</button>
      <p className="hint">{on ? "Bấm nút trên nếu bạn muốn yên tĩnh." : `Cú quậy của ${partner} chỉ hiện thành tin nhắn. ${partner} không biết bạn đã tắt.`}</p>
    </Sheet>
  );
}

type Stain = { id: number; x: number; y: number; size: number; turn: number; delay: number };
const range = (a: number, b: number) => a + Math.random() * (b - a);
const SIZE: Record<PrankKind, [number, number]> = { meo: [46, 52], ca: [110, 160], hon: [74, 110], muoi: [68, 68] };
const CAT_MS = 2_300;
const CAT_GAP_MS = 650;
const PER_CAT = 5;
const RUB_PX = 110; // chùi bao nhiêu thì sạch một vết
const SWAT_PX = 46;
const REVENGE_S = 60;

/** Rải đều thành lưới rồi xê dịch, để không dồn một chỗ. x, y là phần trăm. */
function layout({ kind, level, back }: Prank): Stain[] {
  const count = stainCount({ kind, level, back });
  const still = calm();
  const size = () => range(...SIZE[kind]);
  if (kind === "meo") {
    const cats = Math.ceil(count / PER_CAT);
    return Array.from({ length: count }, (_, id) => {
      const cat = Math.floor(id / PER_CAT), step = id % PER_CAT, left = cat % 2 === 1;
      const x = 10 + step * 20;
      return { id, x: left ? 100 - x : x, y: 16 + (72 * (cat + 0.5)) / cats + (step % 2 ? 3 : -3), size: size(), turn: left ? -90 : 90, delay: still ? 0 : cat * CAT_GAP_MS + CAT_MS * (0.3 + step * 0.13) };
    });
  }
  const columns = Math.max(2, Math.round(Math.sqrt(count * 0.6))), rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, id) => ({
    id, x: ((id % columns) + range(0.3, 0.7)) * (100 / columns), y: 10 + (Math.floor(id / columns) + range(0.3, 0.7)) * (82 / rows),
    size: size(), turn: kind === "hon" ? range(-35, 35) : 0, delay: still ? 0 : id * 120,
  }));
}

/** Bày cú quậy lên trên màn chat. Dọn sạch thì được trả đũa; lúc nào cũng bỏ qua được. */
export function PrankPlay({ prank, partner, onClose }: { prank: Prank; partner: string; onClose: (revenge: boolean) => void }) {
  const { kind } = prank;
  const dialog = useRef<HTMLDialogElement>(null);
  const [stains, setStains] = useState(() => layout(prank));
  const [total] = useState(stains.length);
  const [left, setLeft] = useState(REVENGE_S);
  const marks = useRef(new Map<number, HTMLElement>());
  const rubbed = useRef(new Map<number, number>());
  const begun = useRef(performance.now());
  const last = useRef<{ x: number; y: number } | null>(null);
  const clean = stains.length === 0;
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const el = dialog.current!;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // đóng bàn phím
    if (!el.open) el.showModal();
    el.focus();
    begun.current = performance.now();
    play(kind);
    return () => el.close();
  }, []);

  // Muỗi bay: cứ một lúc lại chọn chỗ mới, CSS lo đoạn đường. Người bật Giảm chuyển động thì muỗi đậu yên.
  useEffect(() => {
    if (kind !== "muoi" || clean || calm()) return;
    const fly = () => setStains((all) => all.map((s) => ({ ...s, x: Math.min(90, Math.max(10, s.x + range(-28, 28))), y: Math.min(90, Math.max(12, s.y + range(-20, 20))) })));
    const timer = window.setInterval(fly, 1_100);
    return () => clearInterval(timer);
  }, [clean]);

  useEffect(() => {
    if (!clean) return;
    play("done");
    const until = Date.now() + REVENGE_S * 1000;
    const timer = window.setInterval(() => {
      const seconds = Math.ceil((until - Date.now()) / 1000);
      if (seconds > 0) setLeft(seconds);
      else close.current(false);
    }, 250);
    return () => clearInterval(timer);
  }, [clean]);

  const remove = (id: number) => { marks.current.delete(id); setStains((all) => all.filter((s) => s.id !== id)); };
  /** Những vết đã hiện ra và ở gần ngón tay, gần nhất trước. */
  const near = (x: number, y: number, extra: (s: Stain) => number) => stains
    .filter((s) => performance.now() - begun.current >= s.delay && marks.current.has(s.id))
    .map((s) => { const r = marks.current.get(s.id)!.getBoundingClientRect(); return { s, far: Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y) }; })
    .filter(({ s, far }) => far < extra(s)).sort((a, b) => a.far - b.far);

  const rub = (x: number, y: number, moved: number) => {
    for (const { s } of near(x, y, (s) => s.size / 2 + 18)) {
      const done = (rubbed.current.get(s.id) ?? 0) + moved;
      rubbed.current.set(s.id, done);
      if (done >= RUB_PX) { play("flip"); remove(s.id); }
      else marks.current.get(s.id)!.style.setProperty("--ink-left", String(1 - (0.85 * done) / RUB_PX));
    }
  };

  const cats = kind === "meo" && !calm() ? Math.ceil(total / PER_CAT) : 0;
  return (
    <dialog ref={dialog} tabIndex={-1} className="prank" aria-label={`${partner} quậy máy bạn`} onCancel={(e) => { e.preventDefault(); onClose(false); }}>
      <div className="prank__stage" data-testid="prank-stage"
        onPointerDown={(e) => {
          if (clean) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = { x: e.clientX, y: e.clientY };
          if (kind !== "muoi") return rub(e.clientX, e.clientY, 24);
          const hit = near(e.clientX, e.clientY, () => SWAT_PX)[0];
          if (hit) { play("swat"); remove(hit.s.id); }
        }}
        onPointerMove={(e) => {
          if (!last.current || clean || kind === "muoi") return;
          rub(e.clientX, e.clientY, Math.hypot(e.clientX - last.current.x, e.clientY - last.current.y));
          last.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }}>
        {stains.map((s) => (
          <span key={s.id} ref={(el) => { if (el) marks.current.set(s.id, el); }} data-testid="stain" className={`prank__stain ${kind === "muoi" ? "prank__stain--fly" : ""}`}
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.size, "--turn": `${s.turn}deg`, "--wait": `${s.delay}ms` } as CSSProperties}>
            {kind === "meo" ? <Paw /> : kind === "ca" ? <Splat shape={s.id} /> : kind === "hon" ? <Lips shade={s.id} /> : <Mosquito />}
          </span>
        ))}
        {Array.from({ length: cats }, (_, i) => (
          <span key={`cat-${i}`} className={`prank__cat ${i % 2 ? "prank__cat--left" : ""}`} style={{ top: `${16 + (72 * (i + 0.5)) / cats}%`, "--wait": `${i * CAT_GAP_MS}ms`, "--walk": `${CAT_MS}ms` } as CSSProperties}><Cat coat={i} /></span>
        ))}
      </div>
      <div className="prank__panel">
        {clean ? (
          <>
            <p role="status">Sạch bong! Trả đũa trong {left} giây</p>
            <button type="button" className="prank__revenge" onClick={() => onClose(true)}>{REVENGE}</button>
            <button type="button" className="secondary" onClick={() => onClose(false)}>Thôi, hòa nhé</button>
          </>
        ) : (
          <>
            <p role="status">{PRANKS[kind].todo}</p>
            <div className="bar" aria-hidden="true"><span style={{ "--part": (total - stains.length) / total } as CSSProperties} /></div>
            <button type="button" className="secondary" onClick={() => onClose(false)}>Bỏ qua</button>
          </>
        )}
      </div>
    </dialog>
  );
}
