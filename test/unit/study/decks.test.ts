import { expect, test } from "vitest";
import { LESSON_ART } from "../../../src/client/lessonArt";
import { deck } from "../../../src/study/decks/de";
import { parseLessons } from "../../../src/study/parse";
import { pluralChoices } from "../../../src/study/plural";

const cards = deck.lessons.flatMap((lesson) => lesson.cards);

test("bảy bài, hơn 840 thẻ", () => {
  expect(deck.lessons).toHaveLength(7);
  expect(cards.length).toBeGreaterThanOrEqual(840);
});

test("đủ động từ, và danh từ không chiếm quá nửa", () => {
  expect(cards.filter((c) => c.forms).length).toBeGreaterThanOrEqual(180);
  expect(cards.filter((c) => c.article).length / cards.length).toBeLessThan(0.55);
});

test("từ không trùng nhau", () => {
  const words = cards.map((c) => `${c.article ?? ""} ${c.word}`);
  expect(words.filter((word, i) => words.indexOf(word) !== i)).toEqual([]);
});

test("động từ ghi đủ ngôi er và Perfekt", () => {
  expect(cards.find((c) => c.word === "sprechen")?.forms).toBe("er spricht, er hat gesprochen");
  expect(cards.filter((c) => c.forms && !/^(er|es) .+, (er|es) (hat|ist) .+$/.test(c.forms))).toEqual([]);
});

test("đố số nhiều: luôn có đáp án đúng, ba lựa chọn khác nhau", () => {
  for (const { word, plural } of cards) {
    if (!plural) continue;
    const choices = pluralChoices(word, plural);
    expect(choices, word).toContain(plural);
    expect(new Set(choices).size, word).toBe(3);
  }
});

test("đố số nhiều: dạng cũng đúng thì không bị coi là sai", () => {
  expect(pluralChoices("Balkon", "Balkone")).not.toContain("Balkons");
  expect(pluralChoices("Wort", "Wörter")).not.toContain("Worte");
});

test("đố số nhiều: vị trí không mách đáp án", () => {
  const at = cards.flatMap(({ word, plural }) => (plural ? [pluralChoices(word, plural).indexOf(plural)] : []));
  for (const place of [0, 1, 2]) expect(at.filter((i) => i === place).length / at.length).toBeGreaterThan(0.1);
});

test("mã thẻ không trùng, vì trùng là hai từ dùng chung tiến độ", () =>
  expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length));

test("danh từ tách riêng mạo từ, và mặt trước không lộ mạo từ", () => {
  expect(cards.find((c) => c.word === "Brot")).toMatchObject({ id: "de-brot", article: "das", plural: "Brote" });
  expect(cards.filter((c) => c.article && /^(der|die|das) /.test(c.word))).toEqual([]);
});

test("từ chỉ có số nhiều thì không đố mạo từ", () =>
  expect(cards.find((c) => c.word === "die Eltern")?.article).toBeUndefined());

test("danh từ viết hoa", () => expect(cards.filter((c) => c.article && !/^[A-ZÄÖÜ]/.test(c.word))).toEqual([]));

test("dòng viết sai thì báo ngay lúc chạy test", () => {
  expect(() => parseLessons("de", [], "# a | A | a\nid | từ | | nghĩa | ví dụ")).toThrow("thẻ sai");
  expect(() => parseLessons("de", [], "# a | A | a\nid | từ | | | ví dụ | nghĩa")).toThrow("thẻ sai");
});

test("bài nào cũng có hình, và không hình nào thừa", () => {
  expect(Object.keys(LESSON_ART).sort()).toEqual(deck.lessons.map((lesson) => lesson.id).sort());
});
