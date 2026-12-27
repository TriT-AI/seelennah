import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { MAX_PHOTO_BYTES, MAX_VOICE_BYTES, clock, hostOf, isMp4, jpegSize, parseLinkCard, parsePhoto, parseVoice, pieces, previewLink, tidyLine, youtubeId } from "../../src/chat/media";
import { Linked } from "../../src/client/screens/ChatMedia";
import { openFile, sealFile } from "../../src/crypto/message";
import { decodeEntities } from "../../src/worker/entities";

const ID = "A".repeat(22);
const hrefs = (text: string) => pieces(text).filter((p) => p.href).map((p) => p.href);

describe("tách link trong tin", () => {
  test.each([
    ["xem https://a.vn/x nhé", ["https://a.vn/x"]],
    ["(https://a.vn/x).", ["https://a.vn/x"]],
    ["https://vi.wikipedia.org/wiki/Ha_(phim)", ["https://vi.wikipedia.org/wiki/Ha_(phim)"]],
    ["https://a.vn/x, https://b.vn!", ["https://a.vn/x", "https://b.vn/"]],
    ["https://youtu.be/ee11yEsDUgQ?is=LBrXBiFTg1tYZfAm", ["https://youtu.be/ee11yEsDUgQ?is=LBrXBiFTg1tYZfAm"]],
    ["không có gì. a.vn", []],
    ["javascript:alert(1) data:text/html,x vbscript:x", []],
    ["https://google.com@evil.vn/", []], // trông như Google
    ["https://", []],
  ])("%s", (text, want) => expect(hrefs(text)).toEqual(want));

  test("ghép các mẩu lại đúng bằng tin gốc", () => {
    for (const text of ["a https://a.vn/x). b", "https://a.vn", "", "x\nhttps://a.vn/\ny"]) expect(pieces(text).map((p) => p.text).join("")).toBe(text);
  });

  test("tin toàn dấu ngoặc không làm treo máy", () => {
    const from = performance.now();
    pieces(`https://a.vn/${")".repeat(9_000)}`);
    expect(performance.now() - from).toBeLessThan(200);
  });

  test("HTML trong tin vẫn chỉ là chữ; link mở tab riêng, không kèm nguồn", () => {
    const html = renderToStaticMarkup(createElement(Linked, { text: '<img src=x onerror=alert(1)> https://a.vn/"onmouseover="x' }));
    expect(html).not.toContain("<img");
    expect(html).toContain('<a href="https://a.vn/" target="_blank" rel="noopener noreferrer">https://a.vn/</a>');
  });
});

test("link để xem trước: bỏ phần sau #, bỏ qua link nội bộ và http", () => {
  expect(previewLink("https://a.vn/x?b=1#biMat", "app.test")).toBe("https://a.vn/x?b=1");
  for (const text of ["http://a.vn", "https://192.168.1.1/", "https://app.test/", "chữ"]) expect(previewLink(text, "app.test")).toBeNull();
});

test("tên miền giả dạng hiện nguyên hình", () => expect(hostOf("https://www.\u0430pple.com/")).toMatch(/^xn--/));

test("mã video YouTube", () => {
  for (const url of ["https://youtu.be/ee11yEsDUgQ?is=x", "https://www.youtube.com/watch?v=ee11yEsDUgQ&t=1", "https://youtube.com/shorts/ee11yEsDUgQ", "https://m.youtube.com/live/ee11yEsDUgQ"]) expect(youtubeId(url)).toBe("ee11yEsDUgQ");
  for (const url of ["https://youtube.com/", "https://youtube.com/@kenh", "https://youtube.com.evil.vn/watch?v=ee11yEsDUgQ", "https://youtu.be/ngan"]) expect(youtubeId(url)).toBeNull();
});

describe("khuôn dữ liệu từ máy người kia", () => {
  test("ảnh", () => {
    expect(parsePhoto({ id: ID, w: 10, h: 20 })).toEqual({ id: ID, w: 10, h: 20 });
    for (const bad of [null, [], { id: ID, w: 10 }, { id: "../me", w: 1, h: 1 }, { id: ID, w: 0, h: 1 }, { id: ID, w: 1.5, h: 1 }, { id: ID, w: 1e9, h: 1 }, { id: ID, w: 1, h: 1, src: "https://x" }]) expect(parsePhoto(bad)).toBeNull();
  });
  test("thẻ link", () => {
    const card = { title: "T", desc: "D", site: "S", photo: { id: ID, w: 1, h: 1 } };
    expect(parseLinkCard(card)).toEqual(card);
    expect(parseLinkCard({ title: "T" })).toEqual({ title: "T" });
    for (const bad of [null, {}, { title: "" }, { title: "x".repeat(121) }, { title: "a\u202Eb" }, { title: "a\nb" }, { title: "T", url: "https://evil" }, { title: "T", image: "https://theo-doi" }, { title: "T", photo: {} }]) expect(parseLinkCard(bad)).toBeNull();
  });
  test("dòng đã gọt luôn qua được khuôn", () => {
    for (const raw of ["x".repeat(500), " a\u202E\n\tb ", "👨‍👩‍👧 nhà mình", "\u200Bz"]) expect(parseLinkCard({ title: tidyLine(raw, 120) })).not.toBeNull();
  });
});

test("cỡ JPEG đọc từ đầu tệp; tệp khác hay cụt thì null", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc2, 0, 17, 8, 0x75, 0x30, 0x75, 0x31, 3, 0, 0]);
  expect(jpegSize(jpeg)).toEqual({ h: 30_000, w: 30_001 });
  for (const bad of [new Uint8Array(), new TextEncoder().encode("<svg onload=alert(1)>"), jpeg.slice(0, 12), Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])]) expect(jpegSize(bad)).toBeNull();
});

test("ảnh: tráo người gửi, id, phòng, khóa hay sửa một bit đều không mở được; cỡ bị làm tròn", async () => {
  const key = crypto.getRandomValues(new Uint8Array(32)), header = { room: "r", from: "an", id: ID, kind: "photo" as const }, bytes = new Uint8Array(20_000).fill(7);
  const box = await sealFile(key, header, bytes);
  expect(await openFile(key, header, box)).toEqual(bytes);
  expect(box.length).toBe(2 * 16_384 + 40);
  for (const wrong of [{ ...header, from: "binh" }, { ...header, id: "B".repeat(22) }, { ...header, room: "s" }, { ...header, kind: "voice" as const }]) await expect(openFile(key, wrong, box)).rejects.toThrow();
  await expect(openFile(new Uint8Array(32), header, box)).rejects.toThrow();
  const bent = box.slice();
  bent[100]! ^= 1;
  await expect(openFile(key, header, bent)).rejects.toThrow();
});

test("tin thoại: chỉ nhận mã của app và 1 đến 120 giây nguyên", () => {
  expect(parseVoice({ id: ID, s: 1 })).toEqual({ id: ID, s: 1 });
  expect(parseVoice({ id: ID, s: 120 })).toEqual({ id: ID, s: 120 });
  for (const bad of [null, [], ID, {}, { id: ID }, { s: 3 }, { id: "https://theo-doi.vn/a.m3u8", s: 3 }, { id: ID, s: 0 }, { id: ID, s: 121 }, { id: ID, s: 1.5 }, { id: ID, s: "3" }, { id: ID, s: NaN }, { id: ID, s: 3, url: "x" }]) expect(parseVoice(bad)).toBeNull();
});

test("tấn công: danh sách phát HLS (Safari sẽ tải địa chỉ bên trong), WebM, ảnh, tệp cụt đều không phải MP4", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  expect(isMp4(bytes("\0\0\0\x1cftypiso5"))).toBe(true);
  for (const bad of ["#EXTM3U\nhttps://theo-doi.vn/ip.ts", "\x1aE\xdf\xa3", "", "\0\0\0\x1cfty", "ftypiso5isom"]) expect(isMp4(bytes(bad))).toBe(false);
});

test("bản ghi lớn nhất vẫn vừa trần của server sau khi đệm và mã hóa", async () => {
  const box = await sealFile(new Uint8Array(32), { room: "r", from: "an", id: ID, kind: "voice" }, new Uint8Array(MAX_VOICE_BYTES));
  expect(box.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
});

test("đồng hồ", () => expect([0, 7, 60, 119.6].map(clock)).toEqual(["0:00", "0:07", "1:00", "1:59"]));

test("giải ký tự HTML đúng một lượt", () => {
  expect(decodeEntities("Th&agrave;nh ph&#7889; &amp;amp; &#x1F600; &la; &#0;&#xD800;")).toBe("Thành phố &amp; 😀 &la; ");
});

test("CSP không bị nới cho ảnh", () => {
  expect(readFileSync("public/_headers", "utf8")).toContain("img-src 'self' data:;");
});
