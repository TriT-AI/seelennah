import { expect, test } from "vitest";
import { dayOf, lengthOf, runOf } from "../../../src/study/days";

const streak = (days: string[], today: string) => lengthOf(runOf(days, today));

test("ngày tính theo giờ trên máy", () => {
  expect(dayOf(new Date(2026, 0, 5, 4, 0))).toBe("2026-01-05");
  expect(dayOf(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
});

test("ngày mới bắt đầu lúc 4 giờ sáng: học khuya vẫn là của hôm trước", () => {
  expect(dayOf(new Date(2026, 11, 12, 0, 30))).toBe("2026-12-11");
  expect(dayOf(new Date(2026, 11, 12, 3, 59))).toBe("2026-12-11");
  expect(dayOf(new Date(2027, 0, 1, 1, 0))).toBe("2026-12-31");
  expect(dayOf(new Date(2027, 2, 28, 3, 30))).toBe("2027-03-27"); // đêm đổi sang giờ mùa hè
  expect(dayOf(new Date(2027, 9, 31, 3, 30))).toBe("2027-10-30"); // đêm đổi về giờ mùa đông
});

test("chuỗi đi qua cuối tháng, cuối năm và đổi giờ mùa hè", () => {
  expect(streak(["2026-12-30", "2026-12-31", "2027-01-01"], "2027-01-01")).toBe(3);
  expect(streak(["2027-03-27", "2027-03-28", "2027-03-29"], "2027-03-29")).toBe(3);
});

test("hôm nay chưa học thì chuỗi hôm qua vẫn còn", () => expect(streak(["2026-12-09", "2026-12-10"], "2026-12-11")).toBe(2));
test("bỏ một ngày là đứt", () => {
  expect(streak(["2026-12-08", "2026-12-09"], "2026-12-11")).toBe(0);
  expect(streak(["2026-12-08", "2026-12-10", "2026-12-11"], "2026-12-11")).toBe(2);
});
test("chưa học ngày nào", () => expect(streak([], "2026-12-11")).toBe(0));
