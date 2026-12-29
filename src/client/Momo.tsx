import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Mood } from "../study/flame";
import { unpackAudio } from "../study/audio";
import packUrl from "./momo.bin?url";
import { restOf } from "./momoRest";
import { play } from "./sounds";
import { webpUrl } from "./stickerPack";
import { hasMomo, useTheme } from "./theme";

/**
 * idle: ngồi thở, chớp mắt. nod: gật một cái. cheer: nhảy, meow, có tim. tilt: nghiêng đầu động viên.
 * pet: được vuốt ve. feast: nhảy rồi ăn dâu. doze: ngủ gật, mơ thấy dâu. bed: đắp chăn.
 */
export type MomoMood = "idle" | "nod" | "cheer" | "tilt" | "pet" | "feast" | "doze" | "bed";

const RETRY_MS = 30_000;
let art: ReadonlyMap<string, string> | null = null;
let started = false;
const listeners = new Set<() => void>();
const show = (next: typeof art) => { art = next; for (const tell of listeners) tell(); };

async function attempt() {
  try {
    const res = await fetch(packUrl);
    if (!res.ok) throw new Error("momo");
    show(new Map([...unpackAudio(await res.arrayBuffer())].map(([name, data]) => [name, webpUrl(data)])));
  } catch {
    setTimeout(() => void attempt(), RETRY_MS); // theo đồng hồ, không đợi tới lúc cần hình (docs/learning/28, 34)
  }
}

/**
 * Tải một lần lúc mở app hoặc lúc chọn theme, rồi giữ hẳn trong bộ nhớ. Momo hiện đúng lúc trả lời xong, ngủ đúng
 * lúc để máy yên, nên tải lúc đó hay tải riêng từng dáng là kể cho server biết bạn đang làm gì.
 */
export function preloadMomo(): void {
  if (started) return;
  started = true;
  void attempt();
}

const current = () => art;
/** Các lớp hình; null khi theme không có mèo hoặc chưa tải xong. */
function useArt() {
  const wanted = hasMomo(useTheme());
  const loaded = useSyncExternalStore((tell) => { listeners.add(tell); return () => void listeners.delete(tell); }, current, current);
  return wanted ? loaded : null;
}
/** Có Momo để vẽ không: theme có mèo và hình đã tải xong. */
export const useMomo = (): boolean => useArt() !== null;

/** Mèo Momo. Chỉ để nhìn: ý nghĩa luôn có chữ đi kèm. Không vẽ gì ở theme Mặc định, hoặc khi chưa có hình. */
export function Momo({ mood = "idle", size }: { mood?: MomoMood; size: "hero" | "peek" | "inline" }) {
  const layers = useArt();
  if (!layers) return null;
  // decoding="sync": mọi lớp hiện cùng một khung hình, không có lúc nào thiếu đầu
  const layer = (name: string) => <img className={`momo__${name}`} src={layers.get(name)} alt="" draggable={false} decoding="sync" onError={() => show(null)} />;
  return (
    <span className={`momo momo--${size} momo--${mood}`} aria-hidden="true">
      {mood === "bed"
        ? <span className="momo__pose momo__pose--bed">
            {layer("pillow")}{layer("berry")}{layer("blanket")}{layer("paw-left")}{layer("paw-right")}
            <span className="momo__face">{layer("head")}{layer("closed")}</span>
            <b>z</b><b>z</b><b>Z</b>
          </span>
        : <span className="momo__pose">
            {layer("tail")}{layer("body")}{layer("folded")}
            <span className="momo__face">{layer("head")}{layer("closed")}{layer("happy")}{layer("mouth")}{mood === "doze" && <span className="momo__nose" />}</span>
            {layer("hands")}
            {mood === "doze" && <><span className="momo__drop">{layer("berry")}</span><span className="momo__dream">{layer("berry")}</span></>}
          </span>}
      {(mood === "cheer" || mood === "pet" || mood === "feast") && <><i /><i /><i /></>}
    </span>
  );
}

const STILL_MS = 20_000, PET_MS = 1600;

/** Momo ở màn Học: để yên thì ngủ, chạm vào thì tỉnh và meow. */
export function MomoPet({ flame, celebrate }: { flame: Mood; celebrate: boolean }) {
  const [still, setStill] = useState(false);
  const [woken, setWoken] = useState(false);
  const [petting, setPetting] = useState(false);
  const pets = useRef(0);

  useEffect(() => {
    let timer = 0;
    const touched = () => {
      setStill(false);
      clearTimeout(timer);
      timer = window.setTimeout(() => { setStill(true); setWoken(false); }, STILL_MS);
    };
    touched();
    const events = ["pointerdown", "keydown", "scroll"] as const;
    for (const name of events) window.addEventListener(name, touched, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, touched, { capture: true });
    };
  }, []);
  useEffect(() => {
    if (!petting) return;
    const timer = window.setTimeout(() => setPetting(false), PET_MS);
    return () => clearTimeout(timer);
  }, [petting]);

  const mood = petting ? "pet" : celebrate ? "cheer" : restOf({ flame, hour: new Date().getHours(), still, woken });
  return (
    <button type="button" className="momo__pet" aria-label="Vuốt ve Momo" onClick={() => {
      if (petting) return;
      setWoken(true);
      setPetting(true);
      play("meow", pets.current++);
    }}><Momo size="hero" mood={mood} /></button>
  );
}
