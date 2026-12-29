import type { Mood } from "../study/flame";

const NIGHT = 22, MORNING = 5;

/**
 * Ở màn Học, không ai làm gì thì Momo ở dáng nào.
 * `still`: màn hình để yên một lúc rồi. `woken`: vừa được vuốt ve, nên chưa ngủ lại.
 */
export function restOf({ flame, hour, still, woken }: { flame: Mood; hour: number; still: boolean; woken: boolean }): "idle" | "doze" | "bed" {
  const late = (hour >= NIGHT || hour < MORNING) && flame !== "scared"; // sắp mất chuỗi: ngủ là nói ngược với nút "Cứu lửa"
  if ((flame === "sleep" || late) && (still || !woken)) return "bed";
  return still ? "doze" : "idle";
}
