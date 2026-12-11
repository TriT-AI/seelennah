import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { spokenTexts, unpackAudio } from "../../../src/study/audio";

const file = readFileSync("src/study/decks/de.bin");
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;

test("mọi từ và câu trong bộ thẻ đều đã thu; sửa thẻ mà quên thu lại thì test này đỏ", () => {
  const clips = unpackAudio(buffer);
  expect(spokenTexts(deck).filter((text) => !clips.has(text))).toEqual([]);
  expect(clips.size).toBe(spokenTexts(deck).length);
});

test("đoạn nào cũng là mp3 thật và không rỗng", () => {
  for (const [text, clip] of unpackAudio(buffer)) {
    expect([clip[0], clip[1]! >> 5], text).toEqual([0xff, 0b111]);
    expect(clip.length, text).toBeGreaterThan(1500);
  }
});

test("danh từ có bản không mạo từ, để mặt trước không lộ đáp án", () => {
  expect(spokenTexts(deck)).toContain("Brot");
  expect(spokenTexts(deck)).toContain("das Brot");
  expect(spokenTexts(deck)).toContain("die Brote"); // số nhiều và các dạng động từ cũng nghe được
  expect(spokenTexts(deck)).toContain("er spricht, er hat gesprochen");
});

test("file hỏng hoặc trang HTML thay cho âm thanh: báo lỗi chứ không phát bừa", () => {
  expect(() => unpackAudio(new TextEncoder().encode("<!doctype html><html></html>").buffer as ArrayBuffer)).toThrow();
  expect(() => unpackAudio(new ArrayBuffer(0))).toThrow();
});
