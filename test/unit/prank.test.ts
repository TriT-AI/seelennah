import { expect, test } from "vitest";
import { FRESH_MS, type Level, PRANKS, type PrankKind, nextPrank, stainCount } from "../../src/client/prank";

/** Mối đe dọa: người kia (hay server giữ tin lại) dội hàng loạt cú quậy để người nhận không dùng được app. */
const prank = { kind: "ca", level: 1, back: false, fire: false } as const;
const NOW = 1_800_000_000_000;
const at = (seq: number, from = "binh", age = 0) => ({ seq, from, at: NOW - age, prank });

test("dồn 50 cú lúc vắng mặt: chỉ bày cú mới nhất, và không bày lại", () => {
  const list = Array.from({ length: 50 }, (_, i) => at(i + 1));
  expect(nextPrank(list, "binh", 0, NOW)?.seq).toBe(50);
  expect(nextPrank(list, "binh", 50, NOW)).toBeNull();
});

test("không bày cú của chính mình, cú quá cũ, cú chưa có số của server, hay tin thường", () => {
  expect(nextPrank([at(1, "an")], "binh", 0, NOW)).toBeNull();
  expect(nextPrank([at(1, "binh", FRESH_MS + 1)], "binh", 0, NOW)).toBeNull();
  expect(nextPrank([{ from: "binh", at: NOW, prank }], "binh", 0, NOW)).toBeNull();
  expect(nextPrank([{ from: "binh", at: NOW, seq: 3 }], "binh", 0, NOW)).toBeNull();
});

test("cú mới nhất đã quá cũ thì cú cũ hơn nữa cũng không được bày", () => {
  expect(nextPrank([at(1, "binh", 5), at(2, "binh", FRESH_MS + 1)], "binh", 1, NOW)).toBeNull();
});

test("số vết bẩn tăng theo mức, trả đũa thì gấp đôi, và luôn có trần dọn được", () => {
  for (const kind of Object.keys(PRANKS) as PrankKind[]) {
    const [a, b, c] = ([1, 2, 3] as Level[]).map((level) => stainCount({ kind, level, back: false }));
    expect(a!).toBeLessThan(b!);
    expect(b!).toBeLessThan(c!);
    expect(stainCount({ kind, level: 3, back: true })).toBe(c! * 2);
    expect(c! * 2).toBeLessThanOrEqual(26);
  }
});
