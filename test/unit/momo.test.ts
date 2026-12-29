import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const FILE = "src/client/momo.webp";
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setImmediate(r)); };
let theme: string | null;

beforeEach(() => {
  vi.resetModules(); // trạng thái "đã tải" nằm ở module
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("localStorage", { getItem: () => theme, setItem: () => undefined });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const load = () => import("../../src/client/Momo");
const html = (momo: Awaited<ReturnType<typeof load>>) => renderToStaticMarkup(createElement(momo.Momo, { size: "hero" }));
const answer = (ok: boolean) => vi.fn(async () => new Response(ok ? readFileSync(FILE) : "không có", { status: ok ? 200 : 404 }));

test("hình Momo dưới 200 KB và không kèm thông tin máy chụp hay vị trí", () => {
  const file = readFileSync(FILE);
  expect(file.length).toBeLessThan(200 * 1024);
  const text = file.toString("latin1");
  expect(text.slice(0, 4) + text.slice(8, 12)).toBe("RIFFWEBP");
  for (const chunk of ["EXIF", "XMP "]) expect(text.includes(chunk), chunk).toBe(false);
});

test("theme Mặc định không vẽ Momo, dù hình đã tải", async () => {
  vi.stubGlobal("fetch", answer(true));
  theme = null;
  const momo = await load();
  momo.preloadMomo();
  await settle();
  expect(html(momo)).toBe("");
});

test("chưa tải xong thì không vẽ gì; tải xong thì vẽ bằng dữ liệu có sẵn, không trỏ ra file nào", async () => {
  const fetched = answer(true);
  vi.stubGlobal("fetch", fetched);
  theme = "dau";
  const momo = await load();
  expect(html(momo)).toBe("");
  momo.preloadMomo();
  momo.preloadMomo();
  await settle();
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(html(momo)).toMatch(/<img[^>]*src="data:image\/webp;base64,/);
  expect(html(momo)).toContain('alt=""');
});

test("tải hỏng: không có ô ảnh vỡ, và thử lại theo đồng hồ chứ không theo thao tác", async () => {
  const fetched = answer(false);
  vi.stubGlobal("fetch", fetched);
  theme = "dau";
  const momo = await load();
  momo.preloadMomo();
  await settle();
  expect(html(momo)).toBe("");
  momo.preloadMomo();
  await settle();
  expect(fetched).toHaveBeenCalledTimes(1);
  vi.stubGlobal("fetch", answer(true));
  vi.advanceTimersByTime(30_000);
  await settle();
  expect(html(momo)).toContain("<img");
});
