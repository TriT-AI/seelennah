export type Mood = "sleep" | "wait" | "happy" | "scared";
/** start: còn phải học. rescue: còn phải học và sắp mất chuỗi. more: xong rồi, học thêm thì tùy. */
export type FlameState = { mood: Mood; action: "start" | "rescue" | "more" };

const EVENING = 20;

/** `theirs` là null khi chưa ghép cặp. */
export function flameState({ mine, theirs, streak, hour }: { mine: boolean; theirs: boolean | null; streak: number; hour: number }): FlameState {
  if (mine) return { mood: theirs === false ? "wait" : "happy", action: "more" };
  if (hour >= EVENING && streak > 0) return { mood: "scared", action: "rescue" };
  return { mood: theirs ? "wait" : "sleep", action: "start" };
}
