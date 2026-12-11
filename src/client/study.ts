import { dayOf } from "../study/days";
import type { CardState, States } from "../study/schedule";
import { loadSecret, saveSecret } from "./vault";

export const NEW_PER_DAY = 10;
export const DAY_GOAL = 10; // ôn chừng này thẻ thì tính là một ngày có học

/** Tiến độ học. Bạn hay quên từ nào là chuyện riêng, nên cũng mã hóa trên máy. */
export type Study = {
  userId: string;
  cards: States;
  /** Những ngày đã học đủ. */
  days: string[];
  /** Hôm nay: số lượt ôn, và trong đó bao nhiêu từ mới. */
  today: { day: string; count: number; fresh: number };
};

export const emptyStudy = (userId: string): Study => ({ userId, cards: {}, days: [], today: { day: "", count: 0, fresh: 0 } });

/** Tiến độ của tài khoản khác trên máy này thì không dùng. */
export const usable = (saved: Study | null, userId: string): Study => (saved?.userId === userId ? saved : emptyStudy(userId));

export const todayOf = (study: Study, now: Date): Study["today"] =>
  study.today.day === dayOf(now) ? study.today : { day: dayOf(now), count: 0, fresh: 0 };

/** Ghi một lượt ôn. `state` là null khi luyện thêm: tính vào ngày học, không đổi lịch ôn. */
export function reviewed(study: Study, cardId: string, state: CardState | null, now: Date): Study {
  const old = todayOf(study, now);
  const today = { day: old.day, count: old.count + 1, fresh: old.fresh + (state && !study.cards[cardId] ? 1 : 0) };
  const done = today.count >= DAY_GOAL && !study.days.includes(today.day);
  return {
    ...study, today,
    cards: state ? { ...study.cards, [cardId]: state } : study.cards,
    days: done ? [...study.days, today.day] : study.days,
  };
}

export const loadStudy = async (userId: string): Promise<Study> => usable(await loadSecret<Study>("study"), userId);
export const saveStudy = (study: Study): Promise<void> => saveSecret("study", study);
