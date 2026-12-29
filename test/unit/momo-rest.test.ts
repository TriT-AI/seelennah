import { expect, test } from "vitest";
import { restOf } from "../../src/client/momoRest";

const day = { flame: "happy", hour: 15, still: false, woken: false } as const;

test("ban ngày thì thức; để yên thì ngủ gật", () => {
  expect(restOf(day)).toBe("idle");
  expect(restOf({ ...day, still: true })).toBe("doze");
});

test("Bé Lửa ngủ, hoặc khuya rồi, thì Momo đắp chăn", () => {
  expect(restOf({ ...day, flame: "sleep" })).toBe("bed");
  for (const hour of [22, 23, 0, 4]) expect(restOf({ ...day, hour }), `${hour} giờ`).toBe("bed");
  for (const hour of [5, 21]) expect(restOf({ ...day, hour }), `${hour} giờ`).toBe("idle");
});

test("vuốt thì tỉnh, để yên thì ngủ lại", () => {
  expect(restOf({ ...day, flame: "sleep", woken: true })).toBe("idle");
  expect(restOf({ ...day, flame: "sleep", still: true })).toBe("bed");
});

test("sắp mất chuỗi thì Momo không đắp chăn, dù đã khuya", () => {
  expect(restOf({ ...day, flame: "scared", hour: 23 })).toBe("idle");
});
