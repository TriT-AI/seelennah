import { describe, expect, it } from "vitest";
import { measure } from "../../src/client/viewport";

const phone = { height: 874, scale: 1, innerHeight: 874, innerWidth: 402 };
const fresh = { tallest: 0, width: 0 };

describe("đo khung nhìn", () => {
  it("không có bàn phím: dùng hết chiều cao", () => {
    expect(measure(phone, fresh)).toMatchObject({ height: 874, keyboard: false });
  });

  it("bàn phím hiện: thu lại, kể cả khi app trên màn hình chính thu luôn innerHeight", () => {
    const before = measure(phone, fresh)!.next;
    expect(measure({ ...phone, height: 520, innerHeight: 520 }, before)).toMatchObject({ height: 520, keyboard: true });
  });

  it("lời nhắc nhỏ làm thấp đi một chút thì không tính là bàn phím", () => {
    const before = measure(phone, fresh)!.next;
    expect(measure({ ...phone, height: 800 }, before)).toMatchObject({ keyboard: false });
  });

  it("đang phóng to bằng hai ngón: không đụng tới, để app không nhảy", () => {
    expect(measure({ ...phone, height: 437, scale: 2 }, fresh)).toBeNull();
  });

  it("xoay máy: đo lại từ đầu, không coi màn ngang là đang mở bàn phím", () => {
    const before = measure(phone, fresh)!.next;
    expect(measure({ height: 402, scale: 1, innerHeight: 402, innerWidth: 874 }, before)).toMatchObject({ height: 402, keyboard: false });
  });
});
