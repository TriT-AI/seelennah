import { describe, expect, test } from "vitest";
import { daysTogether, loveText, newerLove, parseLove } from "../../src/client/love";

const now = new Date(2026, 11, 27, 12), at = now.getTime();
const text = (day: string, when = now) => loveText({ day, t: 1 }, when);

describe("đếm ngày", () => {
  test("ngày đầu là ngày 1; qua năm nhuận và qua ngày đổi giờ vẫn đúng", () => {
    expect(daysTogether("2026-12-27", "2026-12-27")).toBe(1);
    expect(daysTogether("2024-02-28", "2024-03-01")).toBe(3);
    expect(daysTogether("2026-03-28", "2026-03-30")).toBe(3);
  });
  test.each([
    ["2026-12-27", "1 ngày"], ["2026-09-19", "Tròn 100 ngày"], ["2025-12-27", "Tròn 1 năm"], ["2016-12-27", "Tròn 10 năm"], ["2022-01-01", "1.822 ngày"], ["2024-04-02", "Tròn 1.000 ngày"], ["2026-12-28", null], ["", null],
  ])("%s thì hiện %s", (day, want) => expect(text(day)).toBe(want));
  test("yêu ngày 29 tháng 2: năm thường thì kỷ niệm ngày 28, năm nhuận đúng ngày 29", () => {
    expect(text("2024-02-29", new Date(2026, 1, 28))).toBe("Tròn 2 năm");
    expect(text("2024-02-29", new Date(2028, 1, 28))).not.toContain("năm");
    expect(text("2024-02-29", new Date(2028, 1, 29))).toBe("Tròn 4 năm");
  });
});

describe("dữ liệu từ máy người kia", () => {
  test("đúng khuôn hay đã bỏ thì nhận", () => {
    expect(parseLove({ day: "2024-05-01", t: at }, now)).toEqual({ day: "2024-05-01", t: at });
    expect(parseLove({ day: "", t: at }, now)).toEqual({ day: "", t: at });
  });
  test.each<[string, unknown]>([
    ["giờ ở năm 2100 để khóa mãi mãi", { day: "2024-05-01", t: Date.UTC(2100, 0) }], ["ngày không có trong lịch", { day: "2026-02-30", t: at }], ["ngày kia", { day: "2026-12-29", t: at }], ["trước 1950", { day: "1949-12-31", t: at }],
    ["thừa khóa", { day: "2024-05-01", t: at, x: 1 }], ["giờ âm", { day: "2024-05-01", t: -1 }], ["giờ là chữ", { day: "2024-05-01", t: "1" }], ["không có", undefined], ["mảng", ["2024-05-01", at]],
  ])("tấn công: %s thì bỏ", (_, value) => expect(parseLove(value, now)).toBeNull());
  test("bản mới hơn thắng; bằng giờ thì hai máy vẫn ra cùng kết quả", () => {
    const a = { day: "2024-05-01", t: 1 }, b = { day: "2024-06-01", t: 1 }, c = { day: "", t: 2 };
    expect(newerLove(a, b)).toBe(b);
    expect(newerLove(b, a)).toBe(b);
    expect(newerLove(b, c)).toBe(c);
    expect(newerLove(null, a)).toBe(a);
  });
});
