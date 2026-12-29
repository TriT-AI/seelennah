import { describe, expect, test } from "vitest";
import { type Plan, edited, forecast, goalOf, isPlan, memoryOf, paceOf, reviewOf, sessionsIn, weekOf, whenShort, whenText } from "../../../src/study/plan";
import { dayOf, shift } from "../../../src/study/days";

const now = new Date(2027, 0, 6, 20, 0), today = "2027-01-06"; // thứ Tư
const plan = (part: Partial<Plan> = {}): Plan => ({ ...edited(null, { on: true }, now), ...part });
const left = { words: 300, points: 10 };

test("tuần bắt đầu thứ Hai, kể cả tuần vắt qua năm mới", () => {
  expect(weekOf("2027-01-06")).toBe("2027-01-04");
  expect(weekOf("2027-01-04")).toBe("2027-01-04");
  expect(weekOf("2027-01-03")).toBe("2026-12-28"); // Chủ nhật vẫn thuộc tuần trước
  expect(sessionsIn(["2026-12-27", "2026-12-28", "2027-01-03", "2027-01-04"], "2026-12-28")).toBe(2);
});

describe("sửa kế hoạch", () => {
  test("mới bật: không ngày đích, và tuần này không hỏi lại", () => {
    expect(edited(null, { on: true }, now)).toEqual({ on: true, sessions: 4, minutes: 15, goal: null, seen: "2027-01-04", at: now.getTime() });
  });
  test("lần sửa sau luôn mới hơn bản đang thấy, kể cả khi bản đó do máy chạy nhanh giờ ghi", () => {
    const ahead = plan({ at: now.getTime() + 9e9 });
    expect(edited(ahead, { sessions: 3 }, now)).toEqual({ ...ahead, sessions: 3, at: ahead.at + 1 });
  });
  test("tắt rồi bật lại: giữ nhịp cũ, tính từ tuần này", () => {
    const off = edited(plan({ sessions: 6, seen: "2026-11-02" }), { on: false }, now);
    expect(edited(off, { on: true }, now)).toMatchObject({ on: true, sessions: 6, seen: "2027-01-04" });
  });
});

describe("khoảng nào xong", () => {
  test("300 từ, 5 từ mới mỗi buổi, 4 buổi mỗi tuần: 15 tuần, nói bằng một khoảng", () => {
    expect(forecast(plan(), left, 5, today)).toEqual({ from: shift(today, 90), to: shift(today, 132) }); // 105 ngày: từ 85% tới 125%
  });
  test("Review Focus 1: nghỉ 10 ngày chỉ dời khoảng xong đúng 10 ngày, không dồn thêm gì", () => {
    const before = forecast(plan(), left, 5, today)!, after = forecast(plan(), left, 5, shift(today, 10))!;
    expect(after).toEqual({ from: shift(before.from, 10), to: shift(before.to, 10) });
  });
  test("hết từ mà còn ngữ pháp thì tính theo ngữ pháp; hết cả hai thì không đoán nữa", () => {
    expect(forecast(plan({ sessions: 7 }), { words: 0, points: 10 }, 5, today)!.to).toBe(shift(today, 13));
    expect(forecast(plan({ sessions: 7, minutes: 10 }), { words: 0, points: 10 }, 5, today)!.to).toBe(shift(today, 25)); // buổi ngắn: hai buổi một điểm
    expect(forecast(plan(), { words: 0, points: 0 }, 5, today)).toBeNull();
  });
  test("nhịp thật chỉ dùng khi đã học vài buổi, và không vượt quá một bài", () => {
    expect(paceOf(plan(), 9, 1)).toBe(5);
    expect(paceOf(plan(), 80, 10)).toBe(8);
    expect(paceOf(plan(), 400, 10)).toBe(10);
    expect(paceOf(plan(), 10, 50)).toBe(3); // không bao giờ bằng 0, kẻo khoảng xong thành vô hạn
    expect(paceOf(plan({ minutes: 20 }), 0, 0)).toBe(10);
  });
});

describe("ngày đích", () => {
  const check = (goal: string | null, part: Partial<Plan> = {}) => goalOf(plan({ goal, ...part }), left, 5, today);
  test("không đặt thì không nói gì; đủ xa thì ổn", () => {
    expect(check(null)).toBeNull();
    expect(check(shift(today, 132))).toEqual({ state: "ok" });
  });
  test("không kịp: nói đúng số buổi cần", () => {
    expect(check(shift(today, 131))).toEqual({ state: "more", sessions: 5 });
    expect(check(shift(today, 76))).toEqual({ state: "more", sessions: 7 });
  });
  test("Review Focus 4: học mỗi ngày cũng không kịp; đích đã qua; học xong rồi", () => {
    expect(check(shift(today, 74))).toEqual({ state: "never" });
    expect(check(shift(today, -1))).toEqual({ state: "past" });
    expect(goalOf(plan({ goal: shift(today, -1) }), { words: 0, points: 0 }, 5, today)).toBeNull();
  });
});

describe("mỗi tuần hỏi một lần", () => {
  const next = shift(today, 7);
  test("tuần đầu không hỏi. Sang tuần thì hỏi, trả lời rồi thì thôi", () => {
    expect(reviewOf(plan(), [today], today)).toBeNull();
    expect(reviewOf(plan(), [today, shift(today, 1)], next)).toEqual({ done: 2, fewer: 2 });
    expect(reviewOf(edited(plan(), { sessions: 2 }, new Date(2027, 0, 13, 20)), [today], next)).toEqual({ done: 1, fewer: null }); // đổi nhịp không phải là trả lời
    expect(reviewOf(edited(plan(), { seen: weekOf(next) }, new Date(2027, 0, 13, 20)), [today], next)).toBeNull();
  });
  test("học đủ thì không mời giảm; ít nhất vẫn là hai buổi", () => {
    const week = ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"];
    expect(reviewOf(plan(), week, next)).toEqual({ done: 4, fewer: null });
    expect(reviewOf(plan(), week.slice(0, 3), next)).toEqual({ done: 3, fewer: 3 });
    expect(reviewOf(plan(), [], next)).toEqual({ done: 0, fewer: 2 });
  });
  test("tắt rồi thì không hỏi", () => expect(reviewOf(plan({ on: false }), [], next)).toBeNull());
  test("Review Focus 2: bay lùi múi giờ từ thứ Hai về Chủ nhật thì không hỏi lại tuần vừa trả lời", () => {
    const answered = plan({ seen: "2027-01-11" });
    expect(reviewOf(answered, [], "2027-01-10")).toBeNull();
    expect(reviewOf(answered, [], "2027-01-11")).toBeNull();
  });
  test("Review Focus 2: tuần đổi giờ mùa hè vẫn đủ bảy ngày", () => {
    const days = Array.from({ length: 7 }, (_, i) => dayOf(new Date(2027, 2, 22 + i, 12)));
    expect(sessionsIn(days, "2027-03-22")).toBe(7); // 28/3/2027 chỉ có 23 tiếng ở Đức
  });
});

test("đọc từ ngoài vào: sai khuôn thì bỏ", () => {
  expect(isPlan(plan())).toBe(true);
  for (const bad of [null, [], {}, { ...plan(), sessions: 0 }, { ...plan(), sessions: 1e9 }, { ...plan(), sessions: 2.5 }, { ...plan(), minutes: 7 }, { ...plan(), goal: "mai" },
    { ...plan(), seen: "" }, { ...plan(), at: -1 }, { ...plan(), at: Infinity }, { ...plan(), on: "true" }]) expect(isPlan(bad), JSON.stringify(bad)).toBe(false);
});

test("nói khoảng xong bằng tháng, vì ước lượng theo ngày là giả vờ biết", () => {
  expect(whenText({ from: "2027-08-03", to: "2027-10-20" })).toBe("tháng 8 đến tháng 10/2027");
  expect(whenText({ from: "2027-08-03", to: "2027-08-20" })).toBe("tháng 8/2027");
  expect(whenText({ from: "2027-11-03", to: "2028-02-20" })).toBe("tháng 11/2027 đến tháng 2/2028");
  expect([["2027-08-03", "2027-10-20"], ["2027-08-03", "2027-08-20"], ["2027-11-03", "2028-02-20"]].map(([from, to]) => whenShort({ from: from!, to: to! }))).toEqual(["8 – 10/2027", "8/2027", "11/2027 – 2/2028"]);
});

test("còn nhớ sau 7 ngày: dưới 20 lần thì chưa nói con số", () => {
  const recalls = (count: number, right: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`2027-01-01 w${i}`, (i < right ? 1 : 0) as 0 | 1]));
  expect(memoryOf({})).toEqual({ asked: 0, right: 0, percent: null });
  expect(memoryOf(recalls(19, 19))).toEqual({ asked: 19, right: 19, percent: null });
  expect(memoryOf(recalls(20, 15))).toEqual({ asked: 20, right: 15, percent: 75 });
});
