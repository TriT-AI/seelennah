import { expect, test } from "vitest";
import { heroOf, restOf } from "../../src/client/momoRest";

const day = { flame: "happy", hour: 15, still: false, woken: false } as const;

test("ban ngày thì thức; để yên thì ngủ gật", () => {
  expect(restOf(day)).toBe("idle");
  expect(restOf({ ...day, still: true })).toBe("doze");
});

test("vừa mở màn thì Momo thức để chào; hôm nay chưa ai học mà để yên, hoặc khuya rồi, thì đắp chăn", () => {
  expect(restOf({ ...day, flame: "sleep" })).toBe("idle");
  expect(restOf({ ...day, flame: "sleep", still: true })).toBe("bed");
  expect(restOf({ ...day, hour: 23, woken: true })).toBe("idle");
  for (const hour of [22, 23, 0, 4]) expect(restOf({ ...day, hour }), `${hour} giờ`).toBe("bed");
  for (const hour of [5, 21]) expect(restOf({ ...day, hour }), `${hour} giờ`).toBe("idle");
});

test("vuốt thì tỉnh, để yên thì ngủ lại", () => {
  expect(restOf({ ...day, hour: 23, woken: true })).toBe("idle");
  expect(restOf({ ...day, hour: 23, still: true })).toBe("bed");
});

// Mỗi lúc một nhân vật: Bé Lửa là chuyện của chuỗi và của hai người, Momo là chuyện của người đang học.
test("Bé Lửa chỉ ra khi chuỗi sắp mất, hoặc đúng lúc cả hai vừa xong; còn lại là Momo", () => {
  const calm = { flame: "sleep", celebrate: false, together: false } as const;
  expect(heroOf(calm)).toBe("momo");
  expect(heroOf({ ...calm, flame: "scared" })).toBe("flame");
  expect(heroOf({ flame: "happy", celebrate: true, together: true })).toBe("flame");
  expect(heroOf({ flame: "happy", celebrate: true, together: false })).toBe("momo"); // xong phần mình, còn chờ người kia
  expect(heroOf({ flame: "happy", celebrate: false, together: true })).toBe("momo"); // mừng xong rồi, mở lại màn Học
});
