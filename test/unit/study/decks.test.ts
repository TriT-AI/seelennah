import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { parseLessons } from "../../../src/study/parse";

const cards = deck.lessons.flatMap((lesson) => lesson.cards);

test("bảy bài, khoảng 350 thẻ", () => {
  expect(deck.lessons).toHaveLength(7);
  expect(cards.length).toBeGreaterThanOrEqual(350);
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
  expect(() => parseLessons("de", [], "# a | A\nid | từ | | nghĩa | ví dụ")).toThrow("thẻ sai");
  expect(() => parseLessons("de", [], "# a | A\nid | từ | | | ví dụ | nghĩa")).toThrow("thẻ sai");
});
