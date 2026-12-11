import { type Card, type Grade, createEmptyCard, fsrs } from "ts-fsrs";

/** 1 quên, 2 khó, 3 được, 4 dễ. */
export type Rating = 1 | 2 | 3 | 4;
export const RATINGS: Rating[] = [1, 2, 3, 4];

/** Trạng thái ôn của một thẻ. Thời gian là mili giây, để cất dạng JSON. */
export type CardState = Omit<Card, "due" | "last_review"> & { due: number; last: number };
export type States = Record<string, CardState>;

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

/** Chấm mức này thì bao giờ gặp lại? */
export const preview = (old: CardState | undefined, now: Date): Record<Rating, number> =>
  Object.fromEntries(RATINGS.map((rating) => [rating, grade(old, rating, now).due])) as Record<Rating, number>;

export const isDue = (state: CardState, now: Date): boolean => state.due <= now.getTime();

/** Hôm nay học gì: từ tới hạn (lâu nhất trước), rồi từ mới theo thứ tự bài. */
export function plan(cards: { id: string }[], states: States, now: Date, newLimit: number): { due: string[]; fresh: string[] } {
  const ids = cards.map((card) => card.id);
  const due = ids.filter((id) => states[id] && isDue(states[id], now)).sort((a, b) => states[a]!.due - states[b]!.due);
  return { due, fresh: ids.filter((id) => !states[id]).slice(0, Math.max(0, newLimit)) };
}
