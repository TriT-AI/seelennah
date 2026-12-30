import { expect, test } from "vitest";
import { isDue } from "../../../src/study/schedule";
import { type Skill, pickSkills, practised } from "../../../src/study/skill";

const at = (day: number, minute = 0) => new Date(2026, 11, day, 10, minute);
/** Một buổi: trả lời lần lượt, mỗi câu cách nhau một phút. */
function sit(old: Skill | undefined, day: number, answers: boolean[]): Skill {
  const session = at(day).getTime();
  return answers.reduce<Skill | undefined>((skill, right, i) => practised(skill, right, at(day, i + 1), session), old)!;
}

test("đúng hai lần ở một bậc thì lên bậc, tới bậc nói là hết", () => {
  expect(sit(undefined, 1, [true])).toMatchObject({ stage: 1, hits: 1, lessons: 0, n: 1 });
  expect(sit(undefined, 1, [true, true])).toMatchObject({ stage: 2, hits: 0, n: 2 });
  expect(sit(undefined, 1, [true, true, true, true])).toMatchObject({ stage: 3, hits: 0, n: 4 });
  expect(sit(undefined, 1, Array(5).fill(true))).toMatchObject({ stage: 3, hits: 1 });
  expect(sit(undefined, 1, Array(9).fill(true))).toMatchObject({ stage: 4, hits: 0, n: 9 });
});

test("sai thì ở lại, không mất lần đúng trước và không tụt bậc", () => {
  expect(sit(undefined, 1, [false])).toMatchObject({ stage: 1, hits: 0, n: 1 });
  expect(sit(undefined, 1, [true, false])).toMatchObject({ stage: 1, hits: 1, n: 2 });
  expect(sit(undefined, 1, [true, true, false, false])).toMatchObject({ stage: 2, hits: 0, n: 4 });
});

test("có mặt trong ba buổi kế tiếp rồi mới giao cho FSRS", () => {
  let skill = sit(undefined, 1, [true, true]);
  expect(skill.lessons).toBe(0);
  skill = sit(skill, 2, [true, true]);
  expect(skill).toMatchObject({ lessons: 1 });
  skill = sit(skill, 3, [true]);
  expect(skill.card).toBeUndefined();
  skill = sit(skill, 4, [true]);
  expect(skill.lessons).toBe(3);
  expect(skill.card?.reps).toBe(1);
});

test("mỗi buổi chỉ câu đầu chấm lịch ôn: làm lại ngay sau khi xem đáp án thì không tính là nhớ", () => {
  const known = [1, 2, 3, 4].reduce<Skill | undefined>((skill, day) => sit(skill, day, [true]), undefined)!;
  expect(sit(known, 5, [false, true, true]).card).toEqual(sit(known, 5, [false]).card);
  expect(sit(known, 5, [false]).card?.reps).toBe(2);
});

test("chọn điểm để trộn vào bài: đang trong ba buổi đầu trước, rồi tới hạn; chưa tới hạn thì thôi", () => {
  const known = [1, 2, 3, 4, 5].reduce<Skill | undefined>((skill, day) => sit(skill, day, [true]), undefined)!;
  const fresh = sit(undefined, 5, [true]);
  const later = new Date(known.card!.due);
  expect(isDue(known.card!, at(5))).toBe(false);
  expect(pickSkills({ known, fresh }, at(5), 5)).toEqual(["fresh"]);
  expect(pickSkills({ known, fresh }, later, 5)).toEqual(["fresh", "known"]);
  expect(pickSkills({ known, fresh }, later, 1)).toEqual(["fresh"]);
  expect(pickSkills({}, later, 5)).toEqual([]);
});

test("nhiều điểm mới cùng lúc thì điểm lâu chưa gặp đi trước", () => {
  const a = sit(undefined, 3, [true]), b = sit(undefined, 1, [true]), c = sit(undefined, 2, [true]);
  expect(pickSkills({ a, b, c }, at(4), 2)).toEqual(["b", "c"]);
});
