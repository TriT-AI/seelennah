import { expect, test } from "vitest";
import { spokenTexts } from "../../../src/study/audio";
import { deck } from "../../../src/study/decks/de";
import { judgeTyped } from "../../../src/study/grammar";
import { written } from "../../../src/study/order";

const { grammar, lessons } = deck;
const all = grammar.flatMap((point) => point.sentences.map((item) => ({ point, item, name: `${point.id}: ${item.text}` })));
const breaking = (bad: (one: (typeof all)[number]) => boolean) => all.filter(bad).map(({ name }) => name);
const questions = grammar.flatMap((point) => point.questions.map((question) => ({ ...question, name: `${point.id}: ${question.text}` })));

test("đủ 19 điểm, theo đúng thứ tự của thiết kế và của các chủ đề", () => {
  expect(grammar.map(({ id }) => id.slice(3))).toEqual([
    "verben", "w-fragen", "sein-haben", "genus", "mein-dein", "nicht-kein", "akkusativ", "moechten", "sie", "plural", "es-gibt", "in-auf",
    "trennbar", "um-am", "v2", "modal", "perfekt-haben", "perfekt-sein", "dativ",
  ]);
  const order = lessons.map(({ id }) => id), topics = grammar.map(({ lesson }) => order.indexOf(lesson));
  expect(topics).toEqual([...topics].sort((a, b) => a - b));
  expect(new Set(topics).size).toBe(lessons.length);
});

test("điểm nào cũng đủ bài cho mọi bậc: ít nhất 3 câu hỏi hiểu và 5 câu để xếp rồi gõ, không trùng câu", () => {
  for (const { id, questions, sentences } of grammar) {
    expect(questions.length, id).toBeGreaterThanOrEqual(3);
    expect(sentences.length, id).toBeGreaterThanOrEqual(5);
    expect(new Set(sentences.map(({ text }) => text)).size, id).toBe(sentences.length);
  }
});

test("chữ vừa màn hình: quy tắc, câu hỏi, lý do, gợi ý, miếng", () => {
  for (const { id, title, rule } of grammar) {
    expect(title.length, id).toBeLessThanOrEqual(28);
    expect(rule.length, id).toBeLessThanOrEqual(170);
    expect(rule, id).toMatch(/\.$/);
  }
  expect(questions.filter(({ why }) => why.length > 110 || !why.endsWith(".")).map(({ name }) => name)).toEqual([]);
  expect(questions.filter(({ right, wrong }) => [right, ...wrong].some((text) => text.length > 34)).map(({ name }) => name)).toEqual([]);
  expect(breaking(({ item }) => item.sentence.extra!.why.length > 90 || !item.sentence.extra!.why.endsWith("."))).toEqual([]);
  expect(breaking(({ item }) => [...item.sentence.tiles, item.sentence.extra!.tile].some((tile) => tile.length > 18))).toEqual([]);
  expect(breaking(({ item }) => item.sentence.tiles.length < 3 || item.sentence.tiles.length > 6)).toEqual([]);
});

test("đáp án sai khác hẳn đáp án đúng", () => {
  expect(questions.filter(({ right, wrong }) => new Set([right, ...wrong]).size !== wrong.length + 1).map(({ name }) => name)).toEqual([]);
});

test("gõ câu mẫu hay cách xếp nào cũng đúng; thay một miếng bằng miếng thừa thì sai và nói đúng lý do", () => {
  expect(breaking(({ point, item }) => item.sentence.orders.some((order) => !judgeTyped(point, item, written(item.sentence, order)).right))).toEqual([]);
  expect(breaking(({ point, item }) => {
    const { tiles, extra } = item.sentence;
    // Miếng thừa đứng thay miếng nào cũng không được thành câu đúng, và ít nhất một chỗ phải ra đúng lý do viết tay.
    const said = tiles.map((_, i) => judgeTyped(point, item, tiles.map((tile, at) => (at === i ? extra!.tile : tile)).join(" ")));
    return said.some(({ right }) => right) || !said.some(({ why }) => why === extra!.why);
  })).toEqual([]);
});

test("gợi ý không để lộ dạng đang hỏi: gõ y nguyên gợi ý thì không bao giờ đúng", () => {
  expect(breaking(({ point, item }) => judgeTyped(point, item, item.cue.replace(/ · /g, " ").replace(/\(.*?\)/g, "")).right)).toEqual([]);
});

test("câu nào cũng đã thu giọng, trừ sáu câu Perfekt với sein", () => {
  const recorded = new Set(spokenTexts(deck));
  expect(breaking(({ item }) => !recorded.has(item.text))).toEqual(grammar.find(({ id }) => id === "de-perfekt-sein")!.sentences.slice(1).map(({ text }) => `de-perfekt-sein: ${text}`));
});

test("câu kể có trạng ngữ ở giữa hay cuối thì phải nhận ít nhất hai cách xếp", () => {
  const adverb = /^(heute|morgen|jetzt|oft|immer|manchmal|später|bald|abends|morgens|jeden|am|um|im|in|nach|vor|auf|bei)( |$)/;
  expect(breaking(({ item: { sentence: { tiles, last, end, orders } } }) => end === "." && orders.length < 2 && tiles.slice(2).some((tile) => tile !== last && adverb.test(tile)))).toEqual([]);
});
