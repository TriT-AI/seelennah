import { expect, test } from "vitest";
import { DAY_GOAL, doneToday, emptyStudy, levelOf, recorded, usable, wordsLeft } from "../../../src/client/study";
import { dayOf, lengthOf, runOf } from "../../../src/study/days";
import { grade } from "../../../src/study/schedule";

const now = new Date(2026, 11, 11, 23, 0);
const tomorrow = new Date(2026, 11, 12, 4, 5);
const pastMidnight = new Date(2026, 11, 12, 0, 5);
type S = ReturnType<typeof emptyStudy>;
const learn = (study: S, id: string, { at = now, finished = true, practice = false } = {}) =>
  recorded(study, { id, finished, ...(!practice && { state: grade(study.cards[id], 3, at), level: 1 as const }) }, at);
const words = (study: S, count: number, at = now) =>
  Array.from({ length: count }, (_, i) => `w${i}`).reduce((s, id) => learn(s, id, { at }), study);

test("đủ 10 từ khác nhau mới tính một ngày, và chỉ tính một lần", () => {
  const almost = words(emptyStudy("u"), DAY_GOAL - 1);
  expect(doneToday(almost, now)).toBe(false);
  expect(wordsLeft(almost, now)).toBe(1);
  expect(doneToday(learn(almost, "w0"), now)).toBe(false); // từ này tính rồi
  const done = learn(almost, "khac");
  expect(doneToday(done, now)).toBe(true);
  expect(learn(done, "nua").days).toEqual(["2026-12-11"]);
});

test("từ chưa xong thì chưa tính", () =>
  expect(wordsLeft(learn(emptyStudy("u"), "a", { finished: false }), now)).toBe(DAY_GOAL));

test("đang học mà qua nửa đêm: các từ vẫn cộng vào một bài", () => {
  const study = words(emptyStudy("u"), 4);
  const done = ["x1", "x2", "x3", "x4", "x5", "x6"].reduce((s, id) => learn(s, id, { at: pastMidnight }), study);
  expect(done.days).toEqual(["2026-12-11"]);
});

test("đêm nào cũng học, lúc trước lúc sau 12 giờ: chuỗi không đứt", () => {
  // Giờ bắt đầu từng đêm. Mỗi từ một phút, nên đêm 2 và 4 vắt qua nửa đêm.
  const nights = [[11, 22, 0], [12, 23, 55], [14, 0, 20], [14, 23, 52], [15, 21, 0]] as const;
  let study = emptyStudy("u");
  const seen = nights.map(([date, hour, minute]) => {
    for (let i = 0; i < DAY_GOAL; i++) study = learn(study, `w${i}`, { at: new Date(2026, 11, date, hour, minute + i) });
    return lengthOf(runOf(study.days, dayOf(new Date(2026, 11, date, hour, minute + DAY_GOAL))));
  });
  expect(seen).toEqual([1, 2, 3, 4, 5]);
});

test("sang ngày mới thì đếm lại từ đầu, tính cho ngày mới", () => {
  const study = words(emptyStudy("u"), 9);
  expect(wordsLeft(study, tomorrow)).toBe(DAY_GOAL);
  expect(learn(study, "x", { at: tomorrow }).today).toEqual({ day: "2026-12-12", words: ["x"] });
});

test("bay về phía tây, đồng hồ lùi sang ngày hôm trước: học tiếp ngày đó, không đếm lại từ đầu, và ngày kia vẫn còn", () => {
  let study = words(emptyStudy("u"), 6); // ngày 11
  study = learn(study, "x", { at: tomorrow }); // ngày 12
  expect(wordsLeft(study, now)).toBe(DAY_GOAL - 6);
  for (const id of ["y1", "y2", "y3", "y4"]) study = learn(study, id);
  expect(study.days).toEqual(["2026-12-11"]);
  expect(wordsLeft(study, tomorrow)).toBe(DAY_GOAL - 1);
});

test("đồng hồ từng chạy sai tới năm 2030: chỉnh lại thì hôm nay vẫn học đủ ngày được", () => {
  const study = ["a", "b", "c"].reduce((s, id) => learn(s, id, { at: new Date(2030, 0, 1, 12) }), emptyStudy("u"));
  expect(words(study, DAY_GOAL).days).toEqual(["2026-12-11"]);
});

test("luyện thêm tính vào ngày học nhưng không đổi lịch ôn", () => {
  const before = learn(emptyStudy("u"), "a");
  const after = learn(before, "b", { practice: true });
  expect(after.cards).toEqual(before.cards);
  expect(after.levels).toEqual(before.levels);
  expect(wordsLeft(after, now)).toBe(DAY_GOAL - 2);
});

test("tiến độ lưu từ bản cũ vẫn mở được; hôm nay đã đủ thì không bắt học lại", () => {
  const state = grade(grade(undefined, 3, now), 3, now);
  const old = { userId: "u", cards: { a: state, b: grade(undefined, 1, now) }, days: ["2026-12-11"], today: { day: "2026-12-11", count: 14, fresh: 10 } };
  const study = usable(old as never, "u");
  expect(study.grammar).toEqual({}); // bản trước chưa có ngữ pháp
  expect(doneToday(study, now)).toBe(true);
  expect(learn(study, "c").days).toEqual(["2026-12-11"]);
  expect([levelOf(study, "a"), levelOf(study, "b"), levelOf(study, "chua-gap")]).toEqual([1, 0, 0]);
});

test("tấn công: tài khoản khác trên cùng máy không thấy tiến độ cũ", () => {
  const mine = learn(emptyStudy("u"), "a");
  expect(usable(mine, "u")).toEqual(mine);
  expect(usable(mine, "khac")).toEqual(emptyStudy("khac"));
  expect(usable(null, "u")).toEqual(emptyStudy("u"));
});

// ---------- Còn nhớ sau 7 ngày ----------

const on = (day: number, hour = 20) => new Date(2026, 11, day, hour, 0);

test("gặp lại sau đúng 7 ngày thì ghi, dù chưa đủ từng giờ; sớm hơn thì không", () => {
  const met = learn(emptyStudy("u"), "a", { at: on(1) });
  expect(met.recalls).toEqual({}); // lần đầu không phải là gặp lại
  expect(learn(met, "a", { at: on(7, 23) }).recalls).toEqual({});
  const back = learn(met, "a", { at: on(8, 9) });
  expect(back.recalls).toEqual({ "2026-12-08 a": 1 });
  expect(learn(back, "a", { at: on(8, 10) }).recalls).toEqual({ "2026-12-08 a": 1 }); // chỉ lần đầu
});

test("quên thì ghi 0, và trả lời đúng ngay sau đó không sửa lại được", () => {
  const met = learn(emptyStudy("u"), "a", { at: on(1) });
  const forgot = recorded(met, { id: "a", finished: false, right: false, state: grade(met.cards.a, 1, on(9)), level: 0 }, on(9));
  expect(forgot.recalls).toEqual({ "2026-12-09 a": 0 });
  expect(learn(forgot, "a", { at: on(9, 21) }).recalls).toEqual({ "2026-12-09 a": 0 });
});

test("nhớ nhưng lịch còn muốn hỏi lại ngay: vẫn là nhớ", () => {
  const met = learn(emptyStudy("u"), "a", { at: on(1) });
  expect(recorded(met, { id: "a", finished: false, right: true, state: grade(met.cards.a, 3, on(9)), level: 1 }, on(9)).recalls).toEqual({ "2026-12-09 a": 1 });
});

test("luyện thêm không tính: nó không đổi lần chấm trước, nên một từ cũ sẽ bị đếm nhiều lần", () => {
  const met = learn(emptyStudy("u"), "a", { at: on(1) });
  expect(learn(met, "a", { at: on(9), practice: true }).recalls).toEqual({});
});

test("tiến độ của bản app cũ chưa có lộ trình: thêm vào, không mất gì", () => {
  const { plan: _p, checks: _c, recalls: _r, ...old } = words(emptyStudy("u"), 3);
  expect(usable(old as S, "u")).toEqual({ ...old, plan: null, checks: {}, recalls: {} });
});
