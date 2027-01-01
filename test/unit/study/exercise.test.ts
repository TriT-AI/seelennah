import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { canWrite, cloze, clozeChoices, examplesOf, exerciseFor, judge, withExample } from "../../../src/study/exercise";

const cards = deck.lessons.flatMap((lesson) => lesson.cards);
const noun = cards.find((card) => card.article === "die" && card.word === "Familie")!;

test("từ mới gặp chỉ chọn nghĩa; nhớ chắc thì phải tự viết hay điền", () => {
  expect(exerciseFor(noun, 0, true, () => 0.9)).toBe("choice");
  for (const roll of [0, 0.5, 0.99]) expect(["write", "cloze"]).toContain(exerciseFor(noun, 3, true, () => roll));
});

test("máy không đọc được thì không ra bài nghe", () => {
  for (const roll of [0, 0.5, 0.99]) expect(exerciseFor(noun, 1, false, () => roll)).not.toBe("listen");
});

test("gõ danh từ phải đúng mạo từ; không có phím umlaut thì viết ae, oe, ue cũng được", () => {
  expect(judge(noun, "die Familie", cards)).toBe(true);
  expect(judge(noun, "  Die familie. ", cards)).toBe(true);
  expect(judge(noun, "der Familie", cards)).toBe(false);
  expect(judge(noun, "Familie", cards)).toBe(false);
  const bye = cards.find((card) => card.word === "tschüs")!;
  expect(judge(bye, "tschues", cards)).toBe(true);
});

test("điền câu: chỗ trống đúng là từ đang học, và bốn lựa chọn khác nhau", () => {
  let checked = 0;
  for (const card of cards) {
    const gap = cloze(card);
    if (!gap) continue;
    checked++;
    expect(gap.before + gap.answer + gap.after).toBe(card.example);
    expect(gap.answer.toLowerCase()).toBe(card.word.toLowerCase());
    const choices = clozeChoices(card, gap.answer, cards);
    expect(new Set(choices).size).toBe(4);
    expect(choices).toContain(gap.answer);
  }
  expect(checked).toBeGreaterThan(300);
});

test("từ có dấu ngoặc hay gạch chéo thì không bắt gõ", () => {
  expect(canWrite({ ...noun, word: "die (Frau) / Mann" })).toBe(false);
});

test("từ vừa quên: lần sau đổi kiểu hỏi, không hỏi mãi một kiểu", () => {
  const kinds = (hear: boolean) => [0, 1, 2, 3, 4, 5].map((asked) => exerciseFor(noun, 0, hear, Math.random, false, asked));
  expect(kinds(true)).toEqual(["choice", "listen", "cloze", "choice", "listen", "cloze"]);
  expect(kinds(false)).toEqual(["choice", "cloze", "choice", "cloze", "choice", "cloze"]); // máy không đọc được
  expect(exerciseFor({ ...noun, example: "Ohne das Wort." }, 0, false, Math.random, false, 3)).toBe("choice");
});

test("câu ví dụ khác: lần đầu là câu của thẻ, sau đó lần lượt các câu khác có đúng từ này", () => {
  const list = examplesOf(noun, cards);
  expect(list.length).toBeGreaterThan(1);
  expect(withExample(noun, 0, cards)).toEqual(noun);
  expect(new Set(list.map((_, asked) => withExample(noun, asked, cards).example)).size).toBe(list.length);
  expect(withExample(noun, list.length, cards)).toEqual(noun);
});

test("câu mượn thì đục được đúng từ, và chỉ mượn cho danh từ: từ khác hay trùng mặt chữ mà khác nghĩa", () => {
  let borrowed = 0;
  for (const card of cards) for (const [i, { example, exampleMeaning }] of examplesOf(card, cards).entries()) {
    if (i === 0) continue;
    borrowed++;
    expect(card.article).toBeDefined();
    const gap = cloze({ ...card, example, exampleMeaning })!;
    expect(gap.answer).toBe(card.word);
    expect(gap.before).not.toMatch(/(^|[.!?–„]\s*)$/); // đầu câu thì "Essen wir?" cũng viết hoa
  }
  expect(borrowed).toBeGreaterThan(100);
});
