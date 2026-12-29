import { expect, test } from "vitest";
import { spokenTexts } from "../../../src/study/audio";
import { deck } from "../../../src/study/decks/de";
import { spread } from "../../../src/study/lesson";
import { written } from "../../../src/study/order";

const { lessons, sentences } = deck;
const has = new Set(sentences.map((sentence) => sentence.id));
/** Câu nào phạm luật thì in ra, để biết sửa dòng nào. */
const breaking = (bad: (sentence: (typeof sentences)[number]) => boolean) => sentences.filter(bad).map(({ id }) => id);

test("mỗi chủ đề ít nhất 20 câu", () => {
  for (const lesson of lessons) expect(lesson.cards.filter((card) => has.has(card.id)).length, lesson.id).toBeGreaterThanOrEqual(20);
});

test("bài nào cũng có câu để xếp: mười từ mới liền nhau có ít nhất một, mười từ đầu tiên có ít nhất hai", () => {
  for (const lesson of lessons) {
    const order = spread(lesson.cards);
    for (let from = 0; from + 10 <= order.length; from += 10) {
      const found = order.slice(from, from + 10).filter((card) => has.has(card.id)).length;
      expect(found, `${lesson.id} từ ${from}`).toBeGreaterThanOrEqual(from === 0 ? 2 : 1);
    }
  }
});

test("3 đến 6 miếng, tính cả miếng thừa thì ít nhất 4, và miếng nào cũng vừa iPhone nhỏ nhất", () => {
  expect(breaking(({ tiles }) => tiles.length < 3 || tiles.length > 6)).toEqual([]);
  expect(breaking(({ tiles, extra }) => tiles.length + (extra ? 1 : 0) < 4)).toEqual([]);
  expect(breaking(({ tiles, extra }) => [...tiles, extra?.tile ?? ""].some((tile) => tile.length > 18))).toEqual([]);
});

test("hơn nửa số câu có miếng thừa; miếng thừa khác mọi miếng đúng; lý do ngắn gọn, là một câu", () => {
  expect(sentences.filter((sentence) => sentence.extra).length / sentences.length).toBeGreaterThan(0.5);
  expect(breaking(({ tiles, extra }) => extra !== undefined && tiles.includes(extra.tile))).toEqual([]);
  expect(breaking(({ extra }) => extra !== undefined && (extra.why.length > 90 || !extra.why.endsWith(".")))).toEqual([]);
});

test("cách xếp nào cũng giữ động từ đúng chỗ và miếng cuối ở cuối, trừ các câu đã xét từng câu; không ghi trùng cách nào", () => {
  // Động từ đứng thứ hai là tính theo cụm, còn ở đây đếm theo miếng: hai miếng có khi là một cụm ("Auch ich komme…", "Bitte schick mir…").
  expect(breaking(({ tiles, verb, last, orders }) => orders.some((order) => order[verb] !== tiles[verb] || (last !== undefined && order.at(-1) !== last))).sort())
    .toEqual(["auch", "foto", "geboren", "gewitter", "grillen", "joggen", "liter", "mehl", "moechten", "pfannkuchen", "termin"].map((code) => `de-${code}`));
  expect(breaking(({ orders }) => new Set(orders.map((order) => order.join("/"))).size !== orders.length)).toEqual([]);
});

test("động từ đứng đầu thì là câu hỏi hoặc câu yêu cầu", () => {
  expect(breaking(({ verb, end }) => verb === 0 && end === ".")).toEqual([]);
});

test("câu kể có trạng ngữ ở giữa hay cuối thì phải nhận ít nhất hai cách xếp", () => {
  const adverb = /^(heute|morgen|jetzt|oft|immer|manchmal|später|bald|abends|morgens|jeden|am|um|im|in|nach|vor|auf|bei)( |$)/;
  expect(breaking(({ tiles, last, end, orders }) => end === "." && orders.length < 2 && tiles.slice(2).some((tile) => tile !== last && adverb.test(tile)))).toEqual([]);
});

test("câu mẫu nào cũng đã thu giọng", () => {
  const recorded = new Set(spokenTexts(deck));
  expect(breaking((sentence) => !recorded.has(written(sentence, sentence.tiles)))).toEqual([]);
});

test.each([
  ["auch", "Auch ich komme aus Asien."], ["auch", "Aus Asien komme auch ich."], ["foto", "Bitte schick mir ein Foto!"], ["schicken", "Schick mir von dir ein Foto!"],
  ["liter", "Zwei Liter am Tag trinke ich."], ["geboren", "Geboren bin ich in Da Nang."], ["mehl", "Mehl für den Teig brauchst du."],
  ["termin", "Einen Termin um drei habe ich."], ["moechten", "Ich möchte zahlen bitte."],
])("không chê oan câu đúng: %s, %s", (code, line) => {
  const sentence = sentences.find(({ id }) => id === `de-${code}`)!;
  expect(sentence.orders.map((order) => written(sentence, order))).toContain(line);
});

test.each([["moechten", "Bitte möchte ich zahlen."], ["lauch", "In die Suppe kommt Lauch noch."], ["lauch", "Noch kommt Lauch in die Suppe."]])("không khen câu không ai nói: %s, %s", (code, line) => {
  const sentence = sentences.find(({ id }) => id === `de-${code}`)!;
  expect(sentence.orders.map((order) => written(sentence, order))).not.toContain(line);
});
