import { expect, test } from "vitest";
import { covers, dayOf, joinRuns, parseRun, runOf, sharedStreak } from "../../../src/study/days";
import { flameState } from "../../../src/study/flame";

const today = "2026-12-11";
const run = (from: string, to: string) => ({ from, to });

test("chuỗi hiện tại: ngày đầu và ngày cuối, đứt rồi thì không có", () => {
  expect(runOf(["2026-12-09", "2026-12-10"], today)).toEqual(run("2026-12-09", "2026-12-10"));
  expect(runOf(["2026-12-05", "2026-12-10", "2026-12-11"], today)).toEqual(run("2026-12-10", "2026-12-11"));
  expect(runOf(["2026-12-09"], today)).toBeNull();
  expect(runOf([], today)).toBeNull();
});

test("chuỗi chung: chỉ tính ngày cả hai cùng học", () => {
  const mine = run("2026-12-01", "2026-12-11");
  expect(sharedStreak(mine, run("2026-12-09", "2026-12-11"), today)).toBe(3);
  expect(sharedStreak(mine, run("2026-11-01", "2026-12-10"), today)).toBe(10); // người kia hôm nay chưa học
  expect(sharedStreak(mine, run("2026-12-01", "2026-12-09"), today)).toBe(0); // hôm qua người kia bỏ
  expect(sharedStreak(mine, null, today)).toBe(0);
  expect(sharedStreak(null, mine, today)).toBe(0);
  expect(sharedStreak(run(today, today), run("2026-12-10", "2026-12-10"), today)).toBe(0); // chưa chung ngày nào
});

test("hai múi giờ: người kia đã sang ngày mai thì vẫn tính đúng", () => {
  expect(sharedStreak(run("2026-12-10", "2026-12-11"), run("2026-12-10", "2026-12-12"), today)).toBe(2);
  expect(covers(run("2026-12-10", "2026-12-12"), today)).toBe(true);
  expect(covers(run("2026-12-10", "2026-12-10"), today)).toBe(false);
  expect(covers(null, today)).toBe(false);
});

test("gộp hai đoạn chuỗi: liền nhau thì nối, rời nhau thì lấy đoạn sau", () => {
  expect(joinRuns(run("2026-12-01", "2026-12-10"), run(today, today))).toEqual(run("2026-12-01", today));
  expect(joinRuns(run(today, today), run("2026-12-01", "2026-12-10"))).toEqual(run("2026-12-01", today));
  expect(joinRuns(run("2026-12-01", "2026-12-05"), run(today, today))).toEqual(run(today, today));
  expect(joinRuns(run("2026-12-01", today), run("2026-12-03", "2026-12-04"))).toEqual(run("2026-12-01", today));
  expect(joinRuns(null, run(today, today))).toEqual(run(today, today));
  expect(joinRuns(null, null)).toBeNull();
});

test("tấn công: chuỗi sai dạng từ máy người kia bị bỏ qua", () => {
  expect(parseRun({ from: "2026-12-01", to: "2026-12-11" }, today)).toEqual(run("2026-12-01", "2026-12-11"));
  expect(parseRun({ from: "2026-12-01", to: "2026-12-12" }, today)).not.toBeNull(); // múi giờ sớm hơn
  for (const bad of [
    null, 7, "x", {}, { from: "2026-12-01" }, { from: "2026-12-11", to: "2026-12-01" }, { from: "2026-12-01", to: "2026-12-13" },
    { from: "2026-12-01", to: "9999-12-31" }, { from: "2026-02-31", to: "2026-12-11" }, { from: "<b>", to: "2026-12-11" },
    { from: ["2026-12-01"], to: "2026-12-11" }, { from: "2026-12-01\n", to: "2026-12-11" },
  ]) expect(parseRun(bad, today), JSON.stringify(bad)).toBeNull();
});

test("tấn công: người kia khoe chuỗi dài cũng không vượt quá chuỗi của mình", () => {
  const fake = parseRun({ from: "1970-01-01", to: today }, today);
  expect(sharedStreak(run("2026-12-10", today), fake, today)).toBe(2);
});

test("Bé Lửa theo tình huống", () => {
  const state = (mine: boolean, theirs: boolean | null, streak = 5, hour = 10) => flameState({ mine, theirs, streak, hour });
  expect(state(false, false)).toEqual({ mood: "sleep", action: "start" });
  expect(state(false, false, 5, 21)).toEqual({ mood: "scared", action: "rescue" });
  expect(state(false, true, 5, 21)).toEqual({ mood: "scared", action: "rescue" });
  expect(state(false, false, 5, 1)).toEqual({ mood: "scared", action: "rescue" }); // 1 giờ sáng vẫn là tối hôm trước
  expect(state(false, false, 5, 4)).toEqual({ mood: "sleep", action: "start" });
  expect(state(false, false, 0, 21)).toEqual({ mood: "sleep", action: "start" }); // không có gì để mất thì đừng dọa
  expect(state(false, true)).toEqual({ mood: "wait", action: "start" });
  expect(state(true, false, 5, 21)).toEqual({ mood: "wait", action: "more" });
  expect(state(true, true)).toEqual({ mood: "happy", action: "more" });
  expect(state(true, null)).toEqual({ mood: "happy", action: "more" }); // chưa ghép cặp
  expect(state(false, null)).toEqual({ mood: "sleep", action: "start" });
});

test("giờ máy", () => expect(dayOf(new Date(2026, 11, 11, 23, 59))).toBe(today));
