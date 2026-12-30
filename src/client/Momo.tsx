import { useSyncExternalStore } from "react";
import { unpackAudio } from "../study/audio";
import packUrl from "./momo.bin?url";
import { loadClips } from "./sounds";
import { webpUrl } from "./stickerPack";
import { hasMomo, useTheme } from "./theme";

/**
 * idle: ngồi thở, chớp mắt. nod: gật một cái. cheer: nhảy, meow, có tim. tilt: nghiêng đầu động viên.
 * pet: được vuốt ve. feast: nhảy rồi ăn dâu. doze: ngủ gật, mơ thấy dâu. bed: đắp chăn.
 * wink: nháy một mắt. lean: dụi đầu. sneeze: hắt xì. blep: lè lưỡi. guard: ôm dâu lắc đầu. munch: ăn dâu. giggle: nhột.
 * hop: nhún. twirl: xoay vòng. swish: quật đuôi. frown: cau có. sulk: khoanh tay quay đi. purr: lim dim gừ gừ. yawn: ngáp. look: ngó quanh.
 */
export const MOODS = ["idle", "nod", "cheer", "tilt", "pet", "feast", "doze", "bed", "wink", "lean", "sneeze", "blep", "guard", "munch", "giggle", "hop", "twirl", "swish", "frown", "sulk", "purr", "yawn", "look"] as const;
export type MomoMood = (typeof MOODS)[number];
const HEARTS: readonly MomoMood[] = ["cheer", "pet", "feast", "purr"];
const SOUND = "sound/";

const RETRY_MS = 30_000;
let art: ReadonlyMap<string, string> | null = null;
let started = false;
const listeners = new Set<() => void>();
const show = (next: typeof art) => { art = next; for (const tell of listeners) tell(); };

async function attempt() {
  try {
    const res = await fetch(packUrl);
    if (!res.ok) throw new Error("momo");
    const files = [...unpackAudio(await res.arrayBuffer())];
    show(new Map(files.filter(([name]) => !name.startsWith(SOUND)).map(([name, data]) => [name, webpUrl(data)])));
    void loadClips(files.filter(([name]) => name.startsWith(SOUND)).map(([name, data]) => [name.slice(SOUND.length), data]));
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
            <span className="momo__face">{layer("head")}{layer("closed")}{layer("happy")}{layer("mouth")}{layer("frown")}{layer("pout")}{layer("blep")}{mood === "doze" && <span className="momo__nose" />}</span>
            {layer("hands")}
            {mood === "doze" && <><span className="momo__drop">{layer("berry")}</span><span className="momo__dream">{layer("berry")}</span></>}
          </span>}
      {HEARTS.includes(mood) && <><i /><i /><i /></>}
    </span>
  );
}
