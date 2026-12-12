import { expect, test } from "vitest";
import { inAppOf, isStandalone, safariLink, safariMajor, systemOf } from "../../src/client/platform";

const win = (media: boolean, standalone?: boolean) =>
  ({ matchMedia: () => ({ matches: media }), navigator: { standalone } }) as never;

test.each([[false, undefined, false], [true, undefined, true], [false, true, true]])(
  "media=%s standalone=%s -> %s",
  (media, standalone, expected) => expect(isStandalone(win(media, standalone))).toBe(expected),
);

test.each([
  ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15", 5, "ios"],
  ["iPad tự xưng là Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 5, "ios"],
  ["Mac", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 0, "mac"],
  ["Android", "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36", 5, "android"],
  ["Windows", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10, "windows"],
  ["khác", "Mozilla/5.0 (X11; Linux x86_64)", 0, "other"],
])("nhận ra hệ máy: %s", (_n, userAgent, maxTouchPoints, expected) =>
  expect(systemOf({ userAgent, maxTouchPoints })).toBe(expected));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

test.each([
  ["Zalo", `${IPHONE} Mobile/15E148 Zalo iOS`, { name: "Zalo", browser: false }],
  ["Messenger (có cả FBAN, dò trước Facebook)", `${IPHONE} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/450.0]`, { name: "Messenger", browser: false }],
  ["Facebook", `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]`, { name: "Facebook", browser: false }],
  ["Instagram", `${IPHONE} Mobile/15E148 Instagram 330.0`, { name: "Instagram", browser: false }],
  ["Line", `${IPHONE} Mobile/15E148 Safari Line/14.0`, { name: "Line", browser: false }],
  ["Chrome", `${IPHONE} CriOS/130.0 Mobile/15E148 Safari/604.1`, { name: "Chrome", browser: true }],
  ["Edge", `${IPHONE} EdgiOS/130.0 Mobile/15E148 Safari/605.1.15`, { name: "Edge", browser: true }],
  ["Firefox", `${IPHONE} FxiOS/130.0 Mobile/15E148 Safari/605.1.15`, { name: "Firefox", browser: true }],
  ["Safari thuần", `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`, null],
])("nhận ra app: %s", (_n, userAgent, expected) => expect(inAppOf(userAgent)).toEqual(expected));

test.each([
  ["Version/26.0 Mobile/15E148 Safari/604.1", 26],
  ["Version/18.6 Mobile/15E148 Safari/604.1", 18],
  ["Mobile/15E148 Zalo iOS", null],
])("phiên bản Safari: %s", (tail, expected) => expect(safariMajor(`${IPHONE} ${tail}`)).toBe(expected));

test("link mở Safari dựng từ host", () => expect(safariLink("seelennah.app")).toBe("x-safari-https://seelennah.app/"));
