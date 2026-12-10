import { expect, test } from "vitest";
import { isStandalone } from "../../src/client/platform";

const win = (media: boolean, standalone?: boolean) =>
  ({ matchMedia: () => ({ matches: media }), navigator: { standalone } }) as never;

test.each([[false, undefined, false], [true, undefined, true], [false, true, true]])(
  "media=%s standalone=%s -> %s",
  (media, standalone, expected) => expect(isStandalone(win(media, standalone))).toBe(expected),
);
