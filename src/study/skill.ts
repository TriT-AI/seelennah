import { type CardState, grade, isDue } from "./schedule";

/** Bậc của một điểm ngữ pháp: 1 hiểu, 2 xếp, 3 gõ cả câu, 4 nói. */
export type Stage = 1 | 2 | 3 | 4;
export const TOP: Stage = 4;

/** Bạn học một điểm ngữ pháp tới đâu. */
export type Skill = {
  stage: Stage;
  /** Đã đúng mấy lần ở bậc này. */
  hits: 0 | 1;
  /** Đã gặp lại trong mấy buổi sau buổi đầu, tới 3 là thôi đếm. */
  lessons: number;
  /** Tổng số lần trả lời. Chỉ tăng, nên gộp hai máy thì bên lớn hơn là bên học tiếp. */
  n: number;
  last: number;
  /** Lịch ôn, có từ buổi thứ ba. */
  card?: CardState;
};
export type Skills = Record<string, Skill>;

/** Điểm mới phải có mặt trong chừng này buổi kế tiếp, rồi mới để FSRS giãn ra. */
export const CLOSE_LESSONS = 3;

/**
 * Trả lời xong một câu. Đúng hai lần thì lên bậc; sai thì ở lại, không tụt.
 * `session`: lúc bắt đầu bài này. Chỉ câu đầu của mỗi buổi được chấm vào lịch ôn, vì các câu sau đã xem đáp án rồi.
 */
export function practised(old: Skill | undefined, right: boolean, now: Date, session: number): Skill {
  const { stage, hits, lessons, n, card } = old ?? { stage: 1 as Stage, hits: 0 as const, lessons: 0, n: 0, card: undefined };
  const back = old !== undefined && old.last < session; // gặp lại ở một buổi khác
  const seen = back ? Math.min(CLOSE_LESSONS, lessons + 1) : lessons;
  const next = back && seen === CLOSE_LESSONS ? grade(card, right ? 3 : 1, now) : card;
  const up = right && hits === 1 && stage < TOP;
  return {
    stage: up ? ((stage + 1) as Stage) : stage,
    hits: up ? 0 : right && stage < TOP ? 1 : hits,
    lessons: seen, n: n + 1, last: now.getTime(),
    ...(next && { card: next }),
  };
}

/** Các điểm nên trộn vào bài hôm nay: còn trong ba buổi đầu, rồi tới hạn ôn. Trong mỗi nhóm, lâu chưa gặp thì đi trước. */
export function pickSkills(skills: Skills, now: Date, count: number): string[] {
  const oldest = (ids: string[]) => ids.sort((a, b) => skills[a]!.last - skills[b]!.last);
  const ids = Object.keys(skills);
  const close = ids.filter((id) => skills[id]!.lessons < CLOSE_LESSONS);
  const due = ids.filter((id) => skills[id]!.lessons >= CLOSE_LESSONS && (!skills[id]!.card || isDue(skills[id]!.card!, now)));
  return [...oldest(close), ...oldest(due)].slice(0, count);
}
