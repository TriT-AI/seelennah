import { readFileSync, statSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { STICKERS } from "../../src/chat/stickers";
import { unpackAudio } from "../../src/study/audio";

const FILE = "src/chat/stickers.bin";
const bytes = () => { const file = readFileSync(FILE); return file.buffer.slice(file.byteOffset, file.byteOffset + file.length) as ArrayBuffer; };
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise<void>((r) => setImmediate(r)); };

beforeEach(() => { vi.resetModules(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test("gói có đủ mọi sticker, mỗi hình một bản động và một bản đứng yên, dưới 2,5 MB", () => {
  expect(statSync(FILE).size).toBeLessThan(2.5 * 1024 * 1024);
  const files = unpackAudio(bytes());
  expect([...files.keys()].sort()).toEqual(Object.keys(STICKERS).flatMap((e) => [e, `${e} still`]).sort());
  const text = (data: Uint8Array) => new TextDecoder("latin1").decode(data);
  for (const [name, data] of files) {
    expect(text(data.subarray(0, 4)) + text(data.subarray(8, 12)), name).toBe("RIFFWEBP");
    expect(text(data).includes("ANIM"), name).toBe(!name.endsWith(" still"));
  }
});

// Bản gốc của 🎂 mở đầu bằng khung trống: dải gợi ý hiện ra một nút không có gì.
test("không sticker nào mở đầu bằng khung trống", () => {
  for (const [name, data] of unpackAudio(bytes())) {
    if (name.endsWith(" still")) continue;
    const first = new TextDecoder("latin1").decode(data).indexOf("ANMF");
    expect(new DataView(data.buffer, data.byteOffset).getUint32(first + 4, true), name).toBeGreaterThan(500);
  }
});

test("chỉ tải một lần dù nhiều nơi cùng gọi; hình ra dạng data: vì CSP không cho blob:", async () => {
  const fetch = vi.fn(async () => new Response(bytes()));
  vi.stubGlobal("fetch", fetch);
  const { loadStickers, stickerPack } = await import("../../src/client/stickerPack");
  loadStickers();
  loadStickers();
  await settle();
  loadStickers();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(stickerPack()!.size).toBe(27);
  for (const art of stickerPack()!.values()) for (const url of [art.moving, art.still]) expect(url.startsWith("data:image/webp;base64,")).toBe(true);
});

// Mối đe dọa: nếu tải lại đúng lúc người dùng cần hình, server thấy được "vừa có sticker". Tải lại theo giờ thì lúc nào cũng như nhau.
test.each([["mất mạng", async () => { throw new TypeError("mạng"); }], ["server trả trang HTML", async () => new Response("<!doctype html>")], ["404", async () => new Response("", { status: 404 })]])(
  "tải hỏng (%s): thử lại theo giờ, không theo việc người dùng làm", async (_, broken) => {
    const fetch = vi.fn<() => Promise<Response>>(broken);
    vi.stubGlobal("fetch", fetch);
    const { loadStickers, stickerPack } = await import("../../src/client/stickerPack");
    loadStickers();
    await settle();
    expect(stickerPack()).toBeNull();
    for (let i = 0; i < 10; i++) loadStickers(); // mở lại màn chat, gõ, nhận sticker: không sinh yêu cầu nào
    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockImplementation(async () => new Response(bytes()));
    await vi.advanceTimersByTimeAsync(1_000);
    await settle();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(stickerPack()!.size).toBe(27);
  });
