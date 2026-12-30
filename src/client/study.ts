import { useCallback, useEffect, useRef, useState } from "react";
import { type Progress, emptyProgress, mergeDays, mergeProgress } from "../study/copy";
import { DAY_GOAL, dayOf, shift } from "../study/days";
import type { Level } from "../study/lesson";
import { type CardState, isLearning } from "../study/schedule";
import { type CopyState, type LessonOf, pullStudy, restartCopy, syncStudy } from "./studySync";
import { loadSecret, saveSecret } from "./vault";

export { DAY_GOAL };

/** Tiến độ học. Bạn hay quên từ nào là chuyện riêng, nên cũng mã hóa trên máy. */
export type Study = Progress & { userId: string };

export const emptyStudy = (userId: string): Study => ({ userId, ...emptyProgress() });

/** Tiến độ của tài khoản khác trên máy này thì không dùng. Bản cũ còn thiếu mục nào thì thêm vào. */
export function usable(saved: Study | null, userId: string): Study {
  if (saved?.userId !== userId) return emptyStudy(userId);
  return { ...saved, levels: saved.levels ?? {}, grammar: saved.grammar ?? {}, plan: saved.plan ?? null, checks: saved.checks ?? {}, recalls: saved.recalls ?? {}, today: { day: saved.today.day, words: saved.today.words ?? [] }, earlier: saved.earlier ?? {} };
}

const wordsOf = ({ today, earlier }: Study, now: Date) => {
  const day = dayOf(now);
  return today.day === day ? today.words : earlier[day] ?? [];
};

export const doneToday = (study: Study, now: Date): boolean => study.days.includes(dayOf(now));
/** Còn mấy từ nữa thì đủ bài hôm nay. */
export const wordsLeft = (study: Study, now: Date): number => (doneToday(study, now) ? 0 : DAY_GOAL - wordsOf(study, now).length);

/** Từ học từ bản cũ chưa ghi độ nhớ: đã vào lịch ôn dài ngày thì coi là quen mặt. */
export const levelOf = (study: Study, id: string): Level => {
  const state = study.cards[id];
  return study.levels[id] ?? (state && !isLearning(state) ? 1 : 0);
};

/** Không có `state` và `level`: luyện thêm, tính vào ngày học nhưng không đổi lịch ôn. */
/** `right`: có nhớ không. */
export type Entry = { id: string; finished: boolean; right?: boolean; state?: CardState; level?: Level };

const RECALL_DAYS = 7;
/**
 * Ghi lại nếu đây là lần gặp lại đầu tiên sau ít nhất 7 ngày. `last`: lần chấm trước. Đếm theo ngày học, không theo giờ:
 * học tối thứ Hai, chiều thứ Hai sau ôn lại thì vẫn là một tuần.
 */
export function recalled(study: Study, id: string, last: number | undefined, right: boolean, now: Date): Study {
  const day = dayOf(now);
  if (last === undefined || shift(dayOf(new Date(last)), RECALL_DAYS) > day) return study;
  return { ...study, recalls: { ...study.recalls, [`${day} ${id}`]: right ? 1 : 0 } };
}

export function recorded(before: Study, { id, finished, right = finished, state, level }: Entry, now: Date): Study {
  // Luyện thêm không có `state` và không đổi `last`, nên không tính: không thì một từ cũ được đếm nhiều lần.
  const study = state ? recalled(before, id, before.cards[id]?.last, right, now) : before;
  const day = dayOf(now);
  // "Hôm nay" nằm quá ngày mai là do đồng hồ từng chạy sai: bỏ, không thì nó đứng mãi ở vị trí ngày mới nhất.
  const sane = study.today.day > shift(day, 1) ? { ...study, today: { day: "", words: [] }, earlier: {} } : study;
  return {
    ...study,
    ...mergeDays(sane, { days: [], today: { day, words: finished ? [id] : [] }, earlier: {} }),
    cards: state ? { ...study.cards, [id]: state } : study.cards,
    levels: level !== undefined ? { ...study.levels, [id]: level } : study.levels,
  };
}

export type StudyStore = { study: Study | null; save: (study: Study) => void; /** Không đọc được. */ broken: boolean; /** Lần lưu cuối bị hỏng. */ unsaved: boolean;
  /** Bản sao trên server thế nào. null: chưa biết. */
  copy: CopyState | null;
  /**
   * Đồng bộ bản sao. Trả về hàm "đừng gộp nữa": gọi khi bắt đầu một bài, vì bài học giữ tiến độ riêng để hoàn tác, và phần
   * kéo về mà chen vào giữa thì bị bài ghi đè, hoặc làm hoàn tác sai. Đóng bài thì đồng bộ lại nên không mất gì.
   * `restart`: bỏ bản sao cũ, lưu lại từ máy này. Phải hỏi người dùng trước.
   */
  sync: (lessonOf: LessonOf, restart?: boolean) => () => void };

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

const PULL_MS = 5000;
/** Chờ có hạn: mạng chậm hay hỏng thì cứ cho học, đồng bộ lúc mở màn Học sẽ gộp sau. */
const soon = <T>(work: Promise<T>): Promise<T | null> =>
  Promise.race([work.catch(() => null), new Promise<null>((resolve) => { setTimeout(() => resolve(null), PULL_MS); })]);

/** Tiến độ trên máy. Để ở màn ngoài cùng, vì đầu màn chat cũng cần biết hôm nay học chưa. */
export function useStudy(userId: string): StudyStore {
  const [study, setStudy] = useState<Study | null>(null);
  const [broken, setBroken] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [copy, setCopy] = useState<CopyState | null>(null);
  const latest = useRef<Study | null>(null); // bản mới nhất, cho việc chạy xong sau khi màn đã vẽ lại
  const save = useCallback((next: Study) => {
    latest.current = next;
    setStudy(next);
    saveSecret("study", next).then(() => setUnsaved(false), () => setUnsaved(true));
  }, []);
  useEffect(() => {
    let gone = false;
    latest.current = null;
    setStudy(null);
    setCopy(null);
    loadSecret<Study>("study").then(async (saved) => {
      const mine = usable(saved, userId);
      // Máy vừa khôi phục: lấy tiến độ về trước khi cho học, để không học lại từ đầu những từ đã thuộc.
      const remote = Object.keys(mine.cards).length === 0 ? await soon(pullStudy(userId)) : null;
      if (gone) return;
      if (remote) return save({ userId, ...mergeProgress(mine, remote) });
      latest.current = mine;
      setStudy(mine);
    }).catch(() => { if (!gone) setBroken(true); });
    return () => { gone = true; };
  }, [userId, save]);
  const sync = useCallback((lessonOf: LessonOf, restart = false) => {
    const mine = latest.current;
    let wanted = true;
    if (mine) {
      setCopy((old) => (old === "saved" ? null : old)); // "đã lưu" là nói về lần trước, chưa chắc đúng cho bài vừa học
      void (restart ? restartCopy : syncStudy)(mine, lessonOf).then(({ state, remote }) => {
        const now = latest.current;
        if (now?.userId !== mine.userId) return;
        setCopy(state);
        if (!wanted || !remote) return;
        const next = mergeProgress(now, remote);
        if (JSON.stringify(next) !== JSON.stringify(mergeProgress(now, now))) save({ userId: mine.userId, ...next });
      });
    }
    return () => { wanted = false; };
  }, [save]);
  return { study, save, broken, unsaved, copy, sync };
}
