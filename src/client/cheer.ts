import type { MomoMood } from "./Momo";

const EVERY = 3; // khen to vừa đủ hiếm để còn vui; câu nào cũng meow thì thành tiếng ồn

/** Trả lời xong một câu thì Momo làm gì, có meow không. `streak`: số câu đúng liền nhau, tính cả câu này. `momo`: theme có mèo không. */
export function cheer(correct: boolean, streak: number, momo: boolean): { mood: MomoMood | null; meow: boolean } {
  if (!momo) return { mood: null, meow: false };
  if (!correct) return { mood: "tilt", meow: false };
  const big = streak > 0 && streak % EVERY === 0;
  return { mood: big ? "cheer" : streak % EVERY === 2 ? "wink" : "nod", meow: big }; // sắp đủ ba câu thì nháy mắt
}
