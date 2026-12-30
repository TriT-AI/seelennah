import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PAGES, collect, found, pageOf } from "../../src/client/momoBook";
import { type Act, type Spot, type Temper, GERMAN, calm, greeting, stroked, touched } from "../../src/client/momoPlay";

let saved: Map<string, string>;
beforeEach(() => {
  saved = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

const SPOTS: Spot[] = ["head", "nose", "berry", "tummy", "feet", "tail"];
/** Mọi phản ứng gặp được khi một người chơi đủ kiểu: chạm khắp nơi, chọc dồn dập, vuốt, đánh thức. */
function everything(): Act[] {
  const acts: Act[] = [], words = [{ text: "die Katze", meaning: "con mèo" }];
  let temper: Temper = calm(), now = 0;
  const go = (next: { temper: Temper; act: Act }) => { temper = next.temper; acts.push(next.act); };
  for (let round = 0; round < 300; round++) {
    for (const spot of SPOTS) { now += 6000; go(touched(temper, { spot, now, words })); }
    if (round % 20 === 0) {
      for (let i = 0; i < 14; i++) { now += 200; go(touched(temper, { spot: "head", now })); }
      go(stroked(temper, { spot: "head", now: now + 100 }));
      go(stroked(temper, { spot: "head", now: now + 200 }));
      go(touched(temper, { spot: "head", now: now + 300, asleep: true }));
    }
  }
  return acts;
}

test("phản ứng nào cũng có trang, và trang nào cũng gặp được: không có trang bất khả thi", () => {
  const ids = new Set(everything().map(pageOf));
  expect(ids).not.toContain(null);
  const lesson = "feast"; // trang duy nhất phải học xong một bài mới có
  expect([...ids, lesson].sort()).toEqual(PAGES.map((page) => page.id).sort());
});

test("trang không trùng tên, không trùng gợi ý, và đều diễn lại được", () => {
  for (const key of ["id", "name", "hint"] as const) expect(new Set(PAGES.map((page) => page[key])).size, key).toBe(PAGES.length);
  for (const { id, act, de } of PAGES) {
    expect(act.ms, id).toBeGreaterThan(500);
    if (id !== "word") expect(GERMAN, id).toContainEqual(de); // câu trong sổ là câu Momo có nói thật
  }
});

test("vào sổ một lần, mở lại app vẫn còn; gặp lại thì không báo mới", () => {
  expect(found().size).toBe(0);
  expect(collect("sneeze")).toBe(true);
  expect(collect("sneeze")).toBe(false);
  expect(collect("wink")).toBe(true);
  expect([...found()].sort()).toEqual(["sneeze", "wink"]);
});

test("dữ liệu trên máy hỏng hay có trang lạ thì bỏ qua, không vỡ màn Học", () => {
  for (const bad of ["{", "null", "7", '{"a":1}', '"sneeze"']) {
    saved.set("momo-so", bad);
    expect(found().size, bad).toBe(0);
  }
  saved.set("momo-so", '["sneeze","trang-la",3,"sneeze"]');
  expect([...found()]).toEqual(["sneeze"]);
});

// Thú ảo hay thưởng cho người quay lại sau khi vắng. Sổ này thì không: vắng lâu không được gì, cũng không mất gì.
test("vắng mặt không mở được trang riêng nào", () => {
  const near = greeting("2026-12-29", "2026-12-30", 9)!, far = greeting("2026-10-01", "2026-12-30", 9)!;
  expect(pageOf(far)).toBe(pageOf(near));
});
