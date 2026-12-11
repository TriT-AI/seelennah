import { type CSSProperties, useId } from "react";
import type { Mood } from "../study/flame";

const FACE: Record<Mood, { eyes: React.ReactNode; mouth: string; open?: boolean }> = {
  sleep: { eyes: <path d="M44 100q5 5 10 0M66 100q5 5 10 0" />, mouth: "M57 112h6" },
  wait: { eyes: <Eyes size={4.6} />, mouth: "M54 110q6 5 12 0" },
  happy: { eyes: <path d="M43 101q6-8 12 0M65 101q6-8 12 0" />, mouth: "M50 108q10 13 20 0z", open: true },
  scared: { eyes: <Eyes size={5.4} />, mouth: "M50 114q5-6 10 0t10 0" },
};

function Eyes({ size }: { size: number }) {
  return <g className="flame__eyes"><circle cx="49" cy="99" r={size} /><circle cx="71" cy="99" r={size} /></g>;
}

/** Chuỗi càng dài, Bé Lửa càng lớn. */
const sizeOf = (streak: number) => [3, 7, 30, 100].reduce((size, mark) => (streak >= mark ? size + 0.12 : size), 1);

/** Bé Lửa: linh vật của hai người, pha hai màu. Chỉ để nhìn; con số và tình hình luôn có chữ đi kèm. */
export function Flame({ mood, streak = 0 }: { mood: Mood; streak?: number }) {
  const id = useId();
  const face = FACE[mood];
  return (
    <svg className={`flame flame--${mood}`} style={{ "--grow": sizeOf(streak) } as CSSProperties} viewBox="0 0 120 138" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" x2="1" y1="0.2" y2="0.5"><stop offset="0.15" className="flame__warm" /><stop offset="0.85" className="flame__cool" /></linearGradient></defs>
      <path fill={`url(#${id})`} d="M62 4C66 34 106 50 106 92c0 27-20 43-46 43S14 119 14 92c0-21 13-31 18-50 7 9 11 15 18 17-4-20 2-41 12-55z" />
      <path className="flame__heart" d="M60 66c5 13 26 20 26 40 0 16-12 24-26 24s-26-8-26-24c0-17 20-24 26-40z" />
      {streak >= 7 && mood !== "sleep" && <g className="flame__cheeks"><circle cx="41" cy="108" r="4.5" /><circle cx="79" cy="108" r="4.5" /></g>}
      <g className="flame__face">{face.eyes}<path d={face.mouth} className={face.open ? "flame__open" : ""} /></g>
      {mood === "sleep" && <g className="flame__zzz"><path d="M88 34h9l-9 11h9" /><path d="M103 16h7l-7 9h7" /></g>}
      {streak >= 100 && <path className="flame__crown" d="M44 62l3-13 8 7 5-11 5 11 8-7 3 13z" />}
    </svg>
  );
}

const BITS = 18;

/** Hạt màu bung ra khi làm đúng hoặc xong bài. */
export function Burst() {
  return (
    <span className="burst" aria-hidden="true">
      {Array.from({ length: BITS }, (_, i) => {
        const turn = (i / BITS) * 2 * Math.PI, far = 84 + (i % 3) * 26;
        return <i key={i} style={{ "--x": `${Math.round(Math.cos(turn) * far)}px`, "--y": `${Math.round(Math.sin(turn) * far)}px` } as CSSProperties} />;
      })}
    </span>
  );
}
