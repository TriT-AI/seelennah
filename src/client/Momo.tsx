import { useSyncExternalStore } from "react";
import momoUrl from "./momo.webp";
import { webpUrl } from "./stickerPack";
import { hasMomo, useTheme } from "./theme";

/** idle: ngồi thở. nod: gật một cái. cheer: nhảy, có tim. tilt: nghiêng đầu động viên. */
export type MomoMood = "idle" | "nod" | "cheer" | "tilt";

const RETRY_MS = 30_000;
let art: string | null = null;
let started = false;
const listeners = new Set<() => void>();
const show = (next: string | null) => { art = next; for (const tell of listeners) tell(); };

async function attempt() {
  try {
    const res = await fetch(momoUrl);
    if (!res.ok) throw new Error("momo");
    show(webpUrl(new Uint8Array(await res.arrayBuffer())));
  } catch {
    setTimeout(() => void attempt(), RETRY_MS); // theo đồng hồ, không đợi tới lúc cần hình (docs/learning/28, 34)
  }
}

/**
 * Tải một lần lúc mở app hoặc lúc chọn theme, rồi giữ hẳn trong bộ nhớ. Momo hiện đúng lúc trả lời xong,
 * nên tải lúc đó là kể cho server biết ai vừa làm đúng hay sai.
 */
export function preloadMomo(): void {
  if (started) return;
  started = true;
  void attempt();
}

const current = () => art;
const useArt = () => useSyncExternalStore((tell) => { listeners.add(tell); return () => void listeners.delete(tell); }, current, current);

/** Mèo Momo. Chỉ để nhìn: ý nghĩa luôn có chữ đi kèm. Không vẽ gì ở theme Mặc định, hoặc khi chưa có hình. */
export function Momo({ mood = "idle", size }: { mood?: MomoMood; size: "hero" | "peek" | "inline" }) {
  const wanted = hasMomo(useTheme());
  const src = useArt();
  if (!wanted || !src) return null;
  return (
    <span className={`momo momo--${size} momo--${mood}`} aria-hidden="true">
      <img src={src} alt="" width={667} height={845} draggable={false} onError={() => show(null)} />
      {mood === "cheer" && <><i /><i /><i /></>}
    </span>
  );
}
