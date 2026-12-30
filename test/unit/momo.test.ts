import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { MomoMood } from "../../src/client/Momo";
import { CLIPS } from "../../src/client/sounds";
import { unpackAudio } from "../../src/study/audio";

const FILE = "src/client/momo.bin";
const LAYERS = ["berry", "blanket", "blep", "body", "closed", "folded", "frown", "hands", "happy", "head", "mouth", "paw-left", "paw-right", "pillow", "pout", "tail"];
const SOUND = "sound/";
const bytes = () => { const file = readFileSync(FILE); return file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer; };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setImmediate(r)); };
let theme: string | null;

beforeEach(() => {
  vi.resetModules(); // trạng thái "đã tải" nằm ở module
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("localStorage", { getItem: () => theme, setItem: () => undefined });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const load = () => import("../../src/client/Momo");
const html = (momo: Awaited<ReturnType<typeof load>>, mood?: MomoMood) => renderToStaticMarkup(createElement(momo.Momo, { size: "hero", mood }));
const answer = () => vi.fn(async () => new Response(bytes()));

test("gói Momo đủ lớp và đủ tiếng, dưới 200 KB, không kèm thông tin máy chụp hay vị trí", () => {
  const pack = bytes();
  expect(pack.byteLength).toBeLessThan(200 * 1024);
  const files = unpackAudio(pack);
  expect([...files.keys()].sort()).toEqual([...LAYERS, ...CLIPS.map((clip) => SOUND + clip)].sort());
  for (const [name, data] of files) {
    const text = new TextDecoder("latin1").decode(data);
    if (name.startsWith(SOUND)) {
      expect([data[0], data[1]! & 0xe0], `${name}: MP3 trần, không có thẻ ghi máy thu hay phần mềm`).toEqual([0xff, 0xe0]);
      for (const tag of ["ID3", "TAG"]) expect(text.includes(tag) && (text.startsWith(tag) || text.slice(-128).startsWith(tag)), `${name} ${tag}`).toBe(false);
      continue;
    }
    expect(text.slice(0, 4) + text.slice(8, 12), name).toBe("RIFFWEBP");
    for (const chunk of ["EXIF", "XMP "]) expect(text.includes(chunk), `${name} ${chunk}`).toBe(false);
  }
});

test("theme Mặc định không vẽ Momo, dù hình đã tải", async () => {
  vi.stubGlobal("fetch", answer());
  theme = null;
  const momo = await load();
  momo.preloadMomo();
  await settle();
  expect(html(momo)).toBe("");
});

test("chưa tải xong thì không vẽ gì; tải xong thì vẽ bằng dữ liệu có sẵn, không trỏ ra file nào", async () => {
  const fetched = answer();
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

// Mỗi dáng một file thì lượt tải "mèo ngủ" nói cho server biết bạn vừa để máy yên.
test("dáng nào cũng vẽ từ gói đã tải: không thêm lượt tải, không trỏ ra file nào", async () => {
  const fetched = answer();
  vi.stubGlobal("fetch", fetched);
  theme = "dau";
  const momo = await load();
  momo.preloadMomo();
  await settle();
  for (const mood of momo.MOODS) {
    const sources = [...html(momo, mood).matchAll(/src="([^"]*)"/g)].map((found) => found[1]!);
    expect(sources.length, mood).toBeGreaterThan(5);
    for (const src of sources) expect(src.startsWith("data:image/webp;base64,"), mood).toBe(true);
  }
  expect(fetched).toHaveBeenCalledTimes(1);
});

test.each([["404", async () => new Response("", { status: 404 })], ["server trả trang HTML", async () => new Response("<!doctype html>")], ["mất mạng", async () => { throw new TypeError("mạng"); }]])(
  "tải hỏng (%s): không có ô ảnh vỡ, và thử lại theo đồng hồ chứ không theo thao tác", async (_, broken) => {
    const fetched = vi.fn<() => Promise<Response>>(broken);
    vi.stubGlobal("fetch", fetched);
    theme = "dau";
    const momo = await load();
    momo.preloadMomo();
    await settle();
    expect(html(momo)).toBe("");
    momo.preloadMomo();
    await settle();
    expect(fetched).toHaveBeenCalledTimes(1);
    fetched.mockImplementation(async () => new Response(bytes()));
    vi.advanceTimersByTime(30_000);
    await settle();
    expect(html(momo)).toContain("<img");
  });
