import { describe, expect, it } from "vitest";
import { EDGE_PX, follow, goesBack } from "../../src/client/edgeBack";

const at = { x: 4, y: 400 };

describe("vuốt từ mép trái để quay lại", () => {
  it("chỉ nhận cú chạm sát mép", () => {
    expect(EDGE_PX).toBeLessThanOrEqual(30);
  });

  it("chưa đi đủ xa thì chờ xem", () => {
    expect(follow(at, 9, 402)).toBe("wait");
  });

  it("đi ngang thì bám theo ngón tay", () => {
    expect(follow(at, 40, 405)).toBe("track");
  });

  it("đi dọc là đang cuộn, bỏ qua", () => {
    expect(follow(at, 10, 440)).toBe("drop");
  });

  it("đi chéo nhiều hơn ngang cũng bỏ qua", () => {
    expect(follow(at, 30, 430)).toBe("drop");
  });

  it("kéo quá một phần ba màn hình là quay lại", () => {
    expect(goesBack(150, 600, 402)).toBe(true);
    expect(goesBack(100, 600, 402)).toBe(false);
  });

  it("hất nhanh thì ngắn cũng quay lại", () => {
    expect(goesBack(60, 80, 402)).toBe(true);
  });

  it("chạm nhẹ không tính là hất", () => {
    expect(goesBack(15, 20, 402)).toBe(false);
  });
});
