import { useCallback, useEffect, useState } from "react";
import { dayOf } from "../study/days";
import type { Level } from "../study/lesson";
import { type CardState, type States, isLearning } from "../study/schedule";
import { loadSecret, saveSecret } from "./vault";

export const DAY_GOAL = 10; // xong chừng này từ thì tính là một ngày có học

/** Tiến độ học. Bạn hay quên từ nào là chuyện riêng, nên cũng mã hóa trên máy. */
export type Study = {
  userId: string;
  cards: States;
  levels: Record<string, Level>;
  /** Những ngày đã học đủ. */
  days: string[];
  /** Các từ đã xong hôm nay. */
  today: { day: string; words: string[] };
};

export const emptyStudy = (userId: string): Study => ({ userId, cards: {}, levels: {}, days: [], today: { day: "", words: [] } });

/** Tiến độ của tài khoản khác trên máy này thì không dùng. Bản cũ còn thiếu mục nào thì thêm vào. */
export function usable(saved: Study | null, userId: string): Study {
  if (saved?.userId !== userId) return emptyStudy(userId);
  return { ...saved, levels: saved.levels ?? {}, today: { day: saved.today.day, words: saved.today.words ?? [] } };
}

const wordsOf = ({ today }: Study, now: Date) => (today.day === dayOf(now) ? today.words : []);

export const doneToday = (study: Study, now: Date): boolean => study.days.includes(dayOf(now));
/** Còn mấy từ nữa thì đủ bài hôm nay. */
export const wordsLeft = (study: Study, now: Date): number => (doneToday(study, now) ? 0 : DAY_GOAL - wordsOf(study, now).length);

/** Từ học từ bản cũ chưa ghi độ nhớ: đã vào lịch ôn dài ngày thì coi là quen mặt. */
export const levelOf = (study: Study, id: string): Level => {
  const state = study.cards[id];
  return study.levels[id] ?? (state && !isLearning(state) ? 1 : 0);
};

/** Không có `state` và `level`: luyện thêm, tính vào ngày học nhưng không đổi lịch ôn. */
export type Entry = { id: string; finished: boolean; state?: CardState; level?: Level };

export function recorded(study: Study, { id, finished, state, level }: Entry, now: Date): Study {
  const day = dayOf(now);
  const old = wordsOf(study, now);
  const words = finished && !old.includes(id) ? [...old, id] : old;
  return {
    ...study,
    today: { day, words },
    cards: state ? { ...study.cards, [id]: state } : study.cards,
    levels: level !== undefined ? { ...study.levels, [id]: level } : study.levels,
    days: words.length >= DAY_GOAL && !doneToday(study, now) ? [...study.days, day] : study.days,
  };
}

export type StudyStore = { study: Study | null; save: (study: Study) => void; /** Không đọc được. */ broken: boolean; /** Lần lưu cuối bị hỏng. */ unsaved: boolean };

/** Vẽ lại khi sang giờ khác, để app mở qua đêm không còn hiện chuyện hôm qua. */
export function useHour(): void {
  const [, setHour] = useState("");
  useEffect(() => {
    const look = () => setHour(`${dayOf(new Date())} ${new Date().getHours()}`);
    look();
    const timer = window.setInterval(look, 30_000);
    return () => clearInterval(timer);
  }, []);
}

/** Tiến độ trên máy. Để ở màn ngoài cùng, vì đầu màn chat cũng cần biết hôm nay học chưa. */
export function useStudy(userId: string): StudyStore {
  const [study, setStudy] = useState<Study | null>(null);
  const [broken, setBroken] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    loadSecret<Study>("study").then((saved) => setStudy(usable(saved, userId)), () => setBroken(true));
  }, [userId]);
  const save = useCallback((next: Study) => {
    setStudy(next);
    saveSecret("study", next).then(() => setUnsaved(false), () => setUnsaved(true));
  }, []);
  return { study, save, broken, unsaved };
}
