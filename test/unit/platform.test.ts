import { expect, test } from "vitest";
import { isStandalone, systemOf } from "../../src/client/platform";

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
