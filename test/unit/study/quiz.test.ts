import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { quizChoices, sameMeaning } from "../../../src/study/quiz";

const lessons = deck.lessons;
const cards = lessons.flatMap((lesson) => lesson.cards);

test("thẻ nào cũng ra bốn nghĩa, đúng một nghĩa đúng", () => {
  for (const { cards: pool } of lessons) {
    for (const card of pool) {
      for (const random of [() => 0, () => 0.5, () => 0.999]) {
        const choices = quizChoices(card, pool, random);
        expect(new Set(choices).size, card.word).toBe(4);
        expect(choices.filter((choice) => sameMeaning(choice, card.meaning)), card.word).toEqual([card.meaning]);
      }
    }
  }
});

test("mọi thẻ: đáp án sai không bao giờ là một nghĩa của chính từ đó", () => {
  // Cố ý không dùng sameMeaning, để hàm đó hỏng thì test này vẫn bắt được.
  const senses = (meaning: string) => meaning.replace(/ *\(.*?\)/g, "").split(/[;,] */).map((sense) => sense.trim()).filter(Boolean);
  // Thử từng cặp: chỉ đưa thẻ đó và một thẻ khác. Bốc ngẫu nhiên thì chậm mà vẫn có thể bỏ sót cặp.
  for (const { cards: pool } of lessons) {
    for (const card of pool) {
      for (const other of pool) {
        const wrong = quizChoices(card, [card, other]).filter((choice) => choice !== card.meaning);
        expect(wrong.flatMap(senses).filter((sense) => senses(card.meaning).includes(sense)), `${card.word} / ${other.word}`).toEqual([]);
      }
    }
  }
});

test("nghĩa viết khác nhau mà vẫn là một thì không đem ra làm đáp án sai", () => {
  expect(sameMeaning("tạm biệt (thân mật)", "tạm biệt (lịch sự)")).toBe(true);
  expect(sameMeaning("vợ, phụ nữ", "vợ")).toBe(true);
  expect(sameMeaning("tuyệt", "tuyệt vời")).toBe(true);
  expect(sameMeaning("bố", "mẹ")).toBe(false);
  expect(sameMeaning("ba", "bàn")).toBe(false); // chỉ giống chữ, không giống từ
});

test("vị trí đáp án đúng không cố định", () => {
  const card = cards[0]!;
  const at = new Set(Array.from({ length: 60 }, () => quizChoices(card, lessons[0]!.cards).indexOf(card.meaning)));
  expect(at.size).toBe(4);
});
