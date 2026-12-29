import { expect, test } from "vitest";
import { dropAt, put } from "../../src/client/dragTiles";

const box = (left: number, top: number) => ({ left, right: left + 90, top, bottom: top + 48 });
const line = { left: 20, right: 355, top: 95, bottom: 215 };
const tiles = [box(20, 100), box(120, 100), box(20, 160)]; // hai hàng

test("thả vào câu: tìm hàng gần ngón tay nhất, rồi xem đã qua nửa miếng nào", () => {
  expect(dropAt(line, tiles, 25, 120)).toBe(0);
  expect(dropAt(line, tiles, 110, 120)).toBe(1);
  expect(dropAt(line, tiles, 340, 120)).toBe(2); // cuối hàng một
  expect(dropAt(line, tiles, 25, 180)).toBe(2); // đầu hàng hai
  expect(dropAt(line, tiles, 340, 180)).toBe(3);
  expect(dropAt(line, tiles, 25, 96)).toBe(0); // mép trên khung vẫn là hàng một
  expect(dropAt(line, [], 100, 150)).toBe(0);
});

test("thả xuống khoảng trống dưới hàng cuối là thêm vào cuối câu, dù ngón tay ở bên trái", () => {
  const row = tiles.slice(0, 2);
  expect(dropAt(line, row, 60, 185)).toBe(2);
  expect(dropAt(line, row, 120, 185)).toBe(2);
  expect(dropAt(line, row, 25, 152)).toBe(0); // hụt xuống một chút thì vẫn là hàng đó
});

test("thả ra ngoài khung thì không vào câu; lệch vài điểm ảnh thì vẫn tính", () => {
  expect(dropAt(line, tiles, 100, 400)).toBeNull();
  expect(dropAt(line, tiles, 100, 20)).toBeNull();
  expect(dropAt(line, tiles, 100, 222)).toBe(3);
});

test("kéo trong câu là đổi chỗ, không nhân đôi; kéo ra ngoài là bỏ khỏi câu", () => {
  expect(put([0, 1, 2], 0, 2)).toEqual([1, 2, 0]);
  expect(put([0, 1, 2], 2, 0)).toEqual([2, 0, 1]);
  expect(put([0, 1], 2, 1)).toEqual([0, 2, 1]);
  expect(put([0, 1], 1, null)).toEqual([0]);
  expect(put([0, 1], 2, null)).toEqual([0, 1]);
});
