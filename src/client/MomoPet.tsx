import { type MouseEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { dayOf } from "../study/days";
import type { Mood } from "../study/flame";
import { EDGE_PX } from "./edgeBack";
import { Momo } from "./Momo";
import { PAGES, collect, found, pageOf } from "./momoBook";
import { type Act, HINT, HINT_MS, type Word, after, calm, greeting, nextIdle, onItsOwn, spotAt, stroked, sulking, touched } from "./momoPlay";
import { restOf } from "./momoRest";
import { clipMs, soundOn, voice } from "./sounds";
import type { Speech } from "./speech";

const STILL_MS = 20_000;
const STROKE_PX = 36; // rê tay chừng này thì là vuốt, không phải chạm
const QUICK_MS = 280; // chạm nhanh hơn thì vẫn tính vào độ bực, nhưng không đổi dáng: đổi liên tục thì chỉ thấy giật
const LINGER_MS = 500; // buông tay thì còn gừ thêm một chút
const SEEN = "momo";
const SPOTS = ["head", "nose", "berry", "tummy", "feet", "tail"] as const;

/** Giữ ngoài màn: đang dỗi mà sang Chat rồi quay lại thì vẫn đang dỗi. */
let temper = calm();

type Props = { flame: Mood; celebrate: boolean; /** Từ đã gặp, để Momo thỉnh thoảng khoe. */ words?: readonly Word[]; /** Đọc câu tiếng Đức. */ speech?: Speech };

/** Momo ở màn Học. Chạm chỗ nào phản ứng chỗ đó, vuốt thì gừ, chọc nhiều thì dỗi (momoPlay.ts); để yên thì tự chơi rồi ngủ. */
export function MomoPet({ flame, celebrate, words = [], speech }: Props) {
  const [still, setStill] = useState(false);
  const [woken, setWoken] = useState(true); // vừa mở màn thì Momo thức để chào
  const [act, setAct] = useState<Act | null>(null);
  const [turn, setTurn] = useState(0); // hai lần cùng một dáng thì diễn lại từ đầu
  const [hint, setHint] = useState(false);
  const [news, setNews] = useState(""); // vừa có trang mới trong sổ Momo
  const [held, setHeld] = useState(false); // tay còn đang vuốt thì còn gừ
  const from = useRef<{ x: number; y: number; id: number; far: number; stroking: boolean } | null>(null);
  const stroke = useRef(false); // vừa vuốt xong: cú click theo sau không phải là chạm
  const changed = useRef(0);
  const talking = useRef(0);
  const purring = useRef<(() => void) | null>(null);

  const hour = new Date().getHours();
  const rest = restOf({ flame, hour, still, woken });
  const asleep = useRef(false), roused = useRef(false); // roused: cú chạm này bắt đầu lúc Momo đang ngủ
  asleep.current = act === null && (rest === "bed" || rest === "doze");

  const perform = (next: Act | null, loud = true) => {
    changed.current = Date.now();
    setHint(false);
    const page = next && loud ? pageOf(next) : null; // chỉ tính khi người dùng chạm; Momo tự chơi thì không
    setNews(page && collect(page) ? `Vào sổ · ${found().size}/${PAGES.length}` : "");
    setTurn((old) => old + 1);
    setAct(next);
    clearTimeout(talking.current);
    if (!next || !loud) return;
    speech?.hush(); // Momo có một cái miệng: đang nói mà bị chạm tiếp thì bỏ câu cũ
    if (next.sound) voice(next.sound, { rate: (next.rate ?? 1) * (0.96 + Math.random() * 0.08) }); // không lần nào giống hệt lần nào
    const line = next.meaning && next.say;
    if (line && soundOn()) talking.current = window.setTimeout(() => speech?.say(line), next.sound ? clipMs(next.sound, next.rate) : 0); // meow xong rồi mới nói
  };

  useEffect(() => {
    let timer = 0;
    const stir = () => {
      roused.current = asleep.current; // đọc trước: dòng dưới đã làm Momo tỉnh, tới lúc click thì không còn biết
      setStill(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => { setStill(true); setWoken(false); }, STILL_MS);
    };
    stir();
    const events = ["pointerdown", "keydown", "scroll"] as const;
    for (const name of events) window.addEventListener(name, stir, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, stir, { capture: true });
      purring.current?.();
      clearTimeout(talking.current); // rời màn thì không còn câu nào bật lên sau đó
    };
  }, []);

  useEffect(() => {
    const now = new Date(), today = dayOf(now), left = temper.sulk ? temper.sulk.until - Date.now() : 0;
    const hello = greeting(localStorage.getItem(SEEN), today, now.getHours());
    localStorage.setItem(SEEN, today);
    if (left > 0) perform({ mood: "sulk", ms: left }, false);
    else if (hello && !celebrate) perform(hello, false);
  }, []);

  // Hết một phản ứng thì về dáng nghỉ. Đang nghỉ mà thức thì lâu lâu tự làm gì đó.
  useEffect(() => {
    if (act) {
      if (held) return;
      const timer = window.setTimeout(() => perform(after(act), false), act.ms);
      return () => clearTimeout(timer);
    }
    if (rest !== "idle" || celebrate) return;
    const timer = window.setTimeout(() => { if (!document.hidden) perform(onItsOwn(temper.last), false); else setTurn((old) => old + 1); }, nextIdle());
    return () => clearTimeout(timer);
  }, [act, turn, rest, celebrate, held]);

  useEffect(() => {
    if (act?.mood !== "sulk") return;
    const timer = window.setTimeout(() => setHint(true), HINT_MS);
    return () => clearTimeout(timer);
  }, [act, turn]);

  const spotOf = (el: HTMLElement, x: number, y: number) => {
    const box = el.getBoundingClientRect();
    return spotAt((x - box.left) / box.width, (y - box.top) / box.height);
  };

  const tap = (e: MouseEvent<HTMLButtonElement>) => {
    if (stroke.current) { stroke.current = false; return; }
    const now = Date.now(), wasSulking = sulking(temper, now);
    // Bấm bằng bàn phím hay VoiceOver thì không có tọa độ: mỗi lần một chỗ, để cũng gặp được đủ kiểu.
    const spot = e.detail === 0 ? SPOTS[Math.floor(Math.random() * SPOTS.length)]! : spotOf(e.currentTarget, e.clientX, e.clientY);
    const next = touched(temper, { spot, now, asleep: roused.current, words });
    temper = next.temper;
    setWoken(true);
    const turning = next.act.mood !== act?.mood && (next.act.mood === "sulk" || next.act.mood === "frown");
    if (act && now - changed.current < QUICK_MS && !turning && !wasSulking) return;
    perform(next.act);
  };

  const press = (e: PointerEvent<HTMLButtonElement>) => {
    stroke.current = false;
    if (!e.isPrimary || e.button !== 0 || e.clientX <= EDGE_PX) return;
    from.current = { x: e.clientX, y: e.clientY, id: e.pointerId, far: 0, stroking: false };
  };
  const rub = (e: PointerEvent<HTMLButtonElement>) => {
    const at = from.current;
    if (!at || at.id !== e.pointerId) return;
    at.far += Math.hypot(e.clientX - at.x, e.clientY - at.y);
    at.x = e.clientX;
    at.y = e.clientY;
    if (at.stroking || at.far < STROKE_PX) return;
    at.stroking = stroke.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = stroked(temper, { spot: spotOf(e.currentTarget, e.clientX, e.clientY), now: Date.now() });
    temper = next.temper;
    setWoken(true);
    perform(next.act);
    if (next.act.mood !== "purr") return; // vuốt đuôi: khó chịu, không gừ
    setHeld(true);
    if (!next.act.sound) purring.current = voice("purr", { loop: true });
  };
  const release = (e: PointerEvent<HTMLButtonElement>) => {
    const at = from.current;
    if (!at || at.id !== e.pointerId) return;
    from.current = null;
    setHeld(false); // giờ mới bắt đầu đếm tới lúc thôi lim dim
    const stop = purring.current;
    purring.current = null;
    if (stop) window.setTimeout(stop, LINGER_MS);
  };

  const mood = act?.mood ?? (celebrate ? "cheer" : rest);
  const say = hint ? HINT : act?.say, meaning = hint ? undefined : act?.meaning;
  return (
    <div className="momo__stage">
      <button type="button" className="momo__pet" aria-label="Vuốt ve Momo" onClick={tap}
        onPointerDown={press} onPointerMove={rub} onPointerUp={release} onPointerCancel={release}><Momo key={act ? turn : "rest"} size="hero" mood={mood} /></button>
      <div role="status">{(say || news) && <p key={`${turn}${say}`} className="momo__say">{say && <span lang={meaning && "de"}>{say}</span>}{meaning && <small>{meaning}</small>}{news && !hint && <small className="momo__news">{news}</small>}</p>}</div>
    </div>
  );
}
