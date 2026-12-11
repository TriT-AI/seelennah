import { expect, test } from "vitest";
import { DAY_GOAL, emptyStudy, reviewed, usable } from "../../../src/client/study";
import { grade } from "../../../src/study/schedule";

const now = new Date(2026, 11, 11, 23, 0);
const tomorrow = new Date(2026, 11, 12, 0, 5);
const learn = (study: ReturnType<typeof emptyStudy>, id: string, at = now) => reviewed(study, id, grade(study.cards[id], 3, at), at);

test("đếm từ mới trong ngày, ôn lại không tính là mới", () => {
  let study = learn(emptyStudy("u"), "a");
  study = learn(study, "a");
  study = learn(study, "b");
  expect(study.today).toEqual({ day: "2026-12-11", count: 3, fresh: 2 });
});

test("qua nửa đêm thì đếm lại từ đầu", () =>
  expect(learn(learn(emptyStudy("u"), "a"), "b", tomorrow).today).toEqual({ day: "2026-12-12", count: 1, fresh: 1 }));

test("đủ 10 thẻ mới tính một ngày, và chỉ tính một lần", () => {
  let study = emptyStudy("u");
  for (let i = 1; i < DAY_GOAL; i++) study = learn(study, "a");
  expect(study.days).toEqual([]);
  for (let i = 0; i < 5; i++) study = learn(study, "a");
  expect(study.days).toEqual(["2026-12-11"]);
});

test("luyện thêm tính vào ngày học nhưng không đổi lịch ôn", () => {
  const before = learn(emptyStudy("u"), "a");
  const after = reviewed(before, "a", null, now);
  expect(after.cards).toEqual(before.cards);
  expect(after.today.count).toBe(2);
});

test("tấn công: tài khoản khác trên cùng máy không thấy tiến độ cũ", () => {
  const mine = learn(emptyStudy("u"), "a");
  expect(usable(mine, "u")).toBe(mine);
  expect(usable(mine, "khac")).toEqual(emptyStudy("khac"));
  expect(usable(null, "u")).toEqual(emptyStudy("u"));
});
