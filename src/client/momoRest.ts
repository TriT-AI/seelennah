import type { Mood } from "../study/flame";

const NIGHT = 22, MORNING = 5;

/**
 * Màn Học mỗi lúc chỉ có một nhân vật, hai bên cùng đứng thì không biết nhìn ai.
 * Bé Lửa nói chuyện của chuỗi và của hai người: sắp mất, hoặc cả hai vừa xong. Momo là bạn học của mình, có mặt mọi lúc khác.
 */
export function heroOf({ flame, celebrate, together }: { flame: Mood; celebrate: boolean; together: boolean }): "flame" | "momo" {
  return flame === "scared" || (celebrate && together) ? "flame" : "momo";
}

/**
 * Không ai làm gì thì Momo ở dáng nào.
 * `still`: màn hình để yên một lúc rồi. `woken`: vừa được vuốt ve, nên chưa ngủ lại.
 */
export function restOf({ flame, hour, still, woken }: { flame: Mood; hour: number; still: boolean; woken: boolean }): "idle" | "doze" | "bed" {
  const bedtime = flame === "sleep" || hour >= NIGHT || hour < MORNING;
  if (bedtime && (still || !woken)) return "bed";
  return still ? "doze" : "idle";
}
