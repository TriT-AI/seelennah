import { describe, expect, it } from "vitest";
import { ARM_PX, MAX_PULL, pulled, replies, startsReply } from "../../src/client/swipeReply";

const from = { x: 200, y: 400 };

describe("kéo ngang một tin để trả lời", () => {
  it("nhận cả hai chiều, khi đi ngang rõ ràng", () => {
    expect(startsReply(from, 230, 405)).toBe("track");
    expect(startsReply(from, 170, 405)).toBe("track");
  });

  it("nhích nhẹ thì chờ; đi dọc hay đi chéo là đang cuộn", () => {
    expect(startsReply(from, 195, 402)).toBe("wait");
    expect(startsReply(from, 204, 440)).toBe("drop");
    expect(startsReply(from, 175, 430)).toBe("drop");
  });

  it("đủ xa thì trả lời dù kéo chậm, chưa tới thì thôi", () => {
    expect(replies(ARM_PX, 2_000)).toBe(true);
    expect(replies(ARM_PX - 1, 2_000)).toBe(false);
  });

  it("hất nhanh thì ngắn hơn cũng được, nhưng chạm trượt tay thì không", () => {
    expect(replies(40, 60)).toBe(true);
    expect(replies(20, 10)).toBe(false);
  });

  it("tin bám theo ngón tay rồi nặng dần, không bao giờ trôi khỏi màn", () => {
    expect(pulled(0)).toBe(0);
    expect(pulled(20)).toBeGreaterThan(14);
    expect(pulled(ARM_PX)).toBeGreaterThan(pulled(40));
    expect(pulled(1_000)).toBeLessThanOrEqual(MAX_PULL);
  });
});
