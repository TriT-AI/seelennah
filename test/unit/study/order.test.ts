import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { type Sentence, bankOf, judgeOrder, parseSentences, written } from "../../../src/study/order";

const cards = deck.lessons.flatMap((lesson) => lesson.cards);
const TEXT = `
backen | am Sonntag / *backe / ich / einen Kuchen | ein Kuchen = backen cần Akkusativ, nên ein Kuchen thành einen Kuchen. | ich / backe / am Sonntag / einen Kuchen ~ einen Kuchen / backe / ich / am Sonntag
aufraeumen | *räumst / du / bitte / dein Zimmer / ^auf | | räumst / du / dein Zimmer / bitte / auf`;
const [cake, room] = parseSentences("de", cards, TEXT);
const why = (s: Sentence, line: string) => judgeOrder(s, line.split(" / ")).why;

test("ghép lại đúng câu ví dụ, viết hoa chữ đầu", () => {
  expect(written(cake!, cake!.tiles)).toBe("Am Sonntag backe ich einen Kuchen.");
  expect(written(cake!, cake!.orders[1]!)).toBe("Ich backe am Sonntag einen Kuchen.");
});

test("cách xếp nào được chấp nhận cũng chấm đúng; chỉ câu mẫu mới là model", () => {
  expect(cake!.orders.map((order) => judgeOrder(cake!, order))).toEqual([
    { right: true, model: true, why: null }, { right: true, model: false, why: null }, { right: true, model: false, why: null },
  ]);
});

test("sai thì nói đúng lý do", () => {
  expect(why(cake!, "am Sonntag / backe / ich / ein Kuchen")).toBe("backen cần Akkusativ, nên ein Kuchen thành einen Kuchen.");
  expect(why(cake!, "am Sonntag / ich / backe / einen Kuchen")).toBe("Động từ “backe” phải đứng thứ hai.");
  expect(why(room!, "du / räumst / bitte / dein Zimmer / auf")).toBe("Câu hỏi có hay không: động từ “räumst” đứng đầu.");
  expect(why(room!, "räumst / du / auf / bitte / dein Zimmer")).toBe("“auf” phải đứng cuối câu.");
  expect(why(room!, "räumst / bitte / du / dein Zimmer / auf")).toBe("Đủ miếng rồi, chỉ sai thứ tự.");
  expect(why({ ...room!, end: "!" }, "du / räumst / bitte / dein Zimmer / auf")).toBe("Câu yêu cầu: động từ “räumst” đứng đầu.");
});

test.each([
  ["mã lạ", "khong-co | a / *b / c | | ="],
  ["mã trùng", "backen | am Sonntag / *backe / ich / einen Kuchen | | =\nbacken | am Sonntag / *backe / ich / einen Kuchen | | ="],
  ["ghép ra khác câu ví dụ", "backen | am Montag / *backe / ich / einen Kuchen | | ="],
  ["thiếu động từ", "backen | am Sonntag / backe / ich / einen Kuchen | | ="],
  ["miếng cuối không nằm cuối", "backen | am Sonntag / *backe / ^ich / einen Kuchen | | ="],
  ["chưa xét cách xếp khác", "backen | am Sonntag / *backe / ich / einen Kuchen | |"],
  ["cách khác thiếu miếng", "backen | am Sonntag / *backe / ich / einen Kuchen | | ich / backe / einen Kuchen"],
  ["miếng thừa không có lý do", "backen | am Sonntag / *backe / ich / einen Kuchen | ein Kuchen | ="],
])("dòng viết sai thì báo ngay: %s", (_, line) => {
  expect(() => parseSentences("de", cards, line)).toThrow("câu sai");
});

test("kho miếng: đủ miếng và miếng thừa, không bao giờ bày sẵn một câu đúng", () => {
  for (const sentence of deck.sentences) {
    for (const random of [() => 0, () => 0.999, Math.random]) {
      const bank = bankOf(sentence, random);
      expect([...bank].sort()).toEqual([...sentence.tiles, ...(sentence.extra ? [sentence.extra.tile] : [])].sort());
      expect(judgeOrder(sentence, bank.filter((tile) => tile !== sentence.extra?.tile)).right, sentence.id).toBe(false);
    }
  }
});

test("xáo trúng câu đúng, đẩy miếng đầu xuống cuối lại ra một câu đúng khác: vẫn không được bày sẵn", () => {
  const [photo] = parseSentences("de", cards, "foto | *schick / mir / bitte / ein Foto | | bitte / schick / mir / ein Foto ~ schick / mir / ein Foto / bitte");
  const draws = [0, 0.3, 0.55, 0.8];
  for (const a of draws) for (const b of draws) for (const c of draws) for (const d of draws) {
    const list = [a, b, c, d];
    expect(judgeOrder(photo!, bankOf(photo!, () => list.shift() ?? 0)).right).toBe(false);
  }
});

test("câu hỏi có từ để hỏi mà từ đó không đứng đầu thì nói rõ", () => {
  const coffee = deck.sentences.find(({ id }) => id === "de-woher")!;
  expect(why(coffee, "der Kaffee / kommt / woher")).toBe("Câu hỏi: “woher” phải đứng đầu.");
  expect(why(coffee, "woher / der Kaffee / kommt")).toBe("Động từ “kommt” phải đứng thứ hai.");
});

test("mọi câu hỏi có động từ đứng thứ hai đều mở bằng từ để hỏi", () => {
  const first = deck.sentences.filter(({ verb, end }) => verb === 1 && end === "?").map(({ tiles }) => tiles[0]!);
  expect(first.filter((tile) => !/^((um|mit|für|auf|von|zu|seit|bis|in) )?w/.test(tile))).toEqual([]);
});
