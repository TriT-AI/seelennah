import { type Card, type Grade, State, createEmptyCard, fsrs } from "ts-fsrs";

/** 1 quên, 3 nhớ. FSRS có cả 2 và 4, nhưng bắt người học phân biệt bốn mức thì khó hiểu. */
export type Rating = 1 | 3;

/** Trạng thái ôn của một thẻ. Thời gian là mili giây, để cất dạng JSON. */
export type CardState = Omit<Card, "due" | "last_review"> & { due: number; last: number };
export type States = Record<string, CardState>;

const SOON_MS = 20 * 60_000;
const scheduler = fsrs({ enable_fuzz: false });

function toCard(state: CardState | undefined, now: Date): Card {
  if (!state) return createEmptyCard(now);
  const { due, last, ...rest } = state;
  return { ...rest, due: new Date(due), last_review: new Date(last) };
}

export function grade(old: CardState | undefined, rating: Rating, now: Date): CardState {
  const { due, last_review: _last, ...rest } = scheduler.next(toCard(old, now), now, rating as Grade).card;
  return { ...rest, due: due.getTime(), last: now.getTime() };
}

/** Phải gặp lại ngay trong lượt học này. */
export const isSoon = (state: CardState, now: Date): boolean => state.due - now.getTime() < SOON_MS;

/** Mới học hoặc vừa quên, chưa vào lịch ôn dài ngày. */
export const isLearning = (state: CardState): boolean => state.state !== State.Review;

/** Cho một từ nghỉ: hôm nay thôi hỏi, mai hỏi đầu tiên. Từ vẫn ở trạng thái đang học, nên không bị coi là đã thuộc. */
export const restUntilTomorrow = (state: CardState, now: Date): CardState =>
  ({ ...state, due: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() });

/** Tới hạn trong hôm nay. Tính theo ngày, vì tính theo phút thì cứ lát lát lại thêm một từ. */
export const isDue = (state: CardState, now: Date): boolean =>
  state.due < new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
