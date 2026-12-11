import { expect, test } from "vitest";
import { pickVoice } from "../../../src/client/speech";

const voice = (lang: string, localService: boolean) => ({ lang, localService, name: lang, default: false, voiceURI: lang }) as SpeechSynthesisVoice;

test("tấn công: giọng trên mạng gửi từ đang học ra ngoài, nên không dùng", () =>
  expect(pickVoice([voice("de-DE", false)], "de-DE")).toBeNull());

test("ưu tiên đúng vùng, không có thì cùng ngôn ngữ", () => {
  expect(pickVoice([voice("de-AT", true), voice("de-DE", true)], "de-DE")?.lang).toBe("de-DE");
  expect(pickVoice([voice("en-US", true), voice("de_AT", true)], "de-DE")?.lang).toBe("de_AT");
  expect(pickVoice([voice("en-US", true)], "de-DE")).toBeNull();
});
