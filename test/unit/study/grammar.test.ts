import { expect, test } from "vitest";
import { judgeTyped, parseGrammar } from "../../../src/study/grammar";
import { parseSentences } from "../../../src/study/order";
import type { Card } from "../../../src/study/types";

const card = (id: string, example: string, exampleMeaning: string): Card => ({ id: `de-${id}`, word: id, meaning: id, example, exampleMeaning });
const cards = [card("kuchen", "Oma backt einen Kuchen.", "Bà nướng bánh."), card("saft", "Der Saft ist kalt.", "Nước ép lạnh."), card("sofa", "Die Katze schläft auf dem Sofa.", "Con mèo ngủ trên sofa.")];
const cut = parseSentences("de", cards, `
kuchen | Oma / *backt / einen Kuchen | ein Kuchen = backen cần Akkusativ. | einen Kuchen / backt / Oma
sofa | die Katze / *schläft / auf dem Sofa | auf das Sofa = Ở đâu thì dùng Dativ. | auf dem Sofa / schläft / die Katze`);
const HEAD = "# akk | einkaufen | Akkusativ | Chỉ giống đực đổi.";
const ASK = "? Den Hund sieht die Katze. | Ai nhìn ai? | Mèo nhìn chó | Chó nhìn mèo ~ Không rõ | Den Hund là Akkusativ.";
const read = (...lines: string[]) => parseGrammar("de", ["de-einkaufen"], cards, cut, [HEAD, ...lines].join("\n"));

test("đọc điểm ngữ pháp và câu hỏi hiểu", () => {
  expect(read(ASK)).toEqual([{
    id: "de-akk", lesson: "de-einkaufen", title: "Akkusativ", rule: "Chỉ giống đực đổi.", sentences: [],
    questions: [{ text: "Den Hund sieht die Katze.", ask: "Ai nhìn ai?", right: "Mèo nhìn chó", wrong: ["Chó nhìn mèo", "Không rõ"], why: "Den Hund là Akkusativ." }],
  }]);
});

test("dùng lại câu đã cắt, thay miếng thừa, tự cắt câu của thẻ, và viết câu mới", () => {
  const [same, swapped, own, fresh] = read(
    "= kuchen | Oma · backen · ein Kuchen",
    "= kuchen | Oma · backen · ein Kuchen | backe = Với Oma, động từ có đuôi -t.",
    "= saft | Saft · kalt sein | der Saft / *ist / kalt | das Saft = Der Saft giống đực. | kalt / ist / der Saft",
    "+ Wir sind geflogen. | Chúng tôi đã bay. | wir · fliegen | wir / *sind / ^geflogen | haben = fliegen dùng sein. | =",
  )[0]!.sentences;
  expect(same).toEqual({ sentence: cut[0], text: "Oma backt einen Kuchen.", meaning: "Bà nướng bánh.", cue: "Oma · backen · ein Kuchen" });
  expect(swapped!.sentence).toEqual({ ...cut[0], extra: { tile: "backe", why: "Với Oma, động từ có đuôi -t." } });
  expect(own).toMatchObject({ text: "Der Saft ist kalt.", meaning: "Nước ép lạnh.", sentence: { id: "de-saft", tiles: ["der Saft", "ist", "kalt"], orders: [["der Saft", "ist", "kalt"], ["kalt", "ist", "der Saft"]] } });
  expect(fresh).toMatchObject({ text: "Wir sind geflogen.", meaning: "Chúng tôi đã bay.", sentence: { id: "de-akk-4", last: "geflogen", extra: { tile: "haben" } } });
});

test.each([
  ["chủ đề lạ", "# x | nirgendwo | X | Y."], ["thiếu quy tắc", "# x | einkaufen | X"], ["trùng điểm", HEAD],
  ["câu hỏi thiếu lý do", "? A | B | C | D"], ["thẻ lạ", "= torte | x"], ["câu chưa ai cắt", "= saft | x"], ["không có gợi ý", "= kuchen"],
  ["miếng thừa không có lý do", "= kuchen | x | backe"], ["câu mới không có miếng thừa", "+ Wir sind da. | Nghĩa. | x | wir / *sind / da | | ="],
  ["miếng ghép lại khác câu", "+ Wir sind da. | Nghĩa. | x | wir / *seid / da | a = b. | ="], ["dòng không có dấu đầu", "kuchen | x"],
])("báo lỗi kèm dòng sai: %s", (_, line) => {
  expect(() => read(line)).toThrow(line);
});

const point = read(ASK, "= kuchen | x", "= sofa | x")[0]!;
const [cake, sofa] = point.sentences as [typeof point.sentences[0], typeof point.sentences[0]];

test.each([
  "Oma backt einen Kuchen.", "oma backt einen kuchen", "  Oma  backt einen Kuchen ! ", "Oma backt einen Kuchen", "Einen Kuchen backt Oma.",
])("gõ đúng kiểu nào cũng nhận: %s", (typed) => {
  expect(judgeTyped(point, cake, typed)).toMatchObject({ right: true, why: null, missing: [] });
});

test.each(["Die Katze schlaeft auf dem Sofa", "Auf dem Sofa schläft die Katze.", "die Katze, schläft auf dem Sofa"])("không có phím ä hay thừa dấu phẩy cũng được: %s", (typed) => {
  expect(judgeTyped(point, sofa, typed).right).toBe(true);
});

test("viết rời in dem hay viết gọn im đều đúng", () => {
  const bath = read("+ Es ist im Bad. | Ở phòng tắm. | x | es / *ist / im Bad | ins Bad = Ở đâu thì dùng Dativ. | =")[0]!;
  expect(judgeTyped(bath, bath.sentences[0]!, "Es ist in dem Bad").right).toBe(true);
  expect(judgeTyped(bath, bath.sentences[0]!, "Es ist in das Bad")).toMatchObject({ right: false, why: "Ở đâu thì dùng Dativ." });
});

test("nói “um acht Uhr” cũng đúng khi câu mẫu chỉ có “um acht”", () => {
  const clock = read("+ Wir essen um acht. | Tám giờ ăn. | x | wir / *essen / um acht | am acht = Nói giờ thì dùng um. | =")[0]!;
  expect(judgeTyped(clock, clock.sentences[0]!, "Wir essen um acht Uhr.").right).toBe(true);
  expect(judgeTyped(clock, clock.sentences[0]!, "Wir essen am acht Uhr.")).toMatchObject({ right: false, why: "Nói giờ thì dùng um." });
});

test("trùng câu mẫu hay chỉ là một cách khác cũng đúng thì phải nói ra được", () => {
  expect(judgeTyped(point, cake, "Oma backt einen Kuchen").model).toBe(true);
  expect(judgeTyped(point, cake, "Einen Kuchen backt Oma").model).toBe(false);
});

test("sai đúng lỗi của điểm thì hiện lý do viết tay, và chỉ ra từ sai", () => {
  expect(judgeTyped(point, cake, "Oma backt ein Kuchen")).toEqual({ right: false, model: false, why: "backen cần Akkusativ.", missing: ["einen"] });
});

test("đủ từ mà sai chỗ thì nói về trật tự", () => {
  expect(judgeTyped(point, cake, "Oma einen Kuchen backt")).toEqual({ right: false, model: false, why: "Động từ “backt” phải đứng thứ hai.", missing: [] });
});

test("sai kiểu khác, hoặc để trống, thì hiện quy tắc", () => {
  expect(judgeTyped(point, cake, "Oma kauft einen Kuchen")).toEqual({ right: false, model: false, why: "Chỉ giống đực đổi.", missing: ["backt"] });
  expect(judgeTyped(point, cake, "  ")).toMatchObject({ right: false, why: "Chỉ giống đực đổi.", missing: ["Oma", "backt", "einen", "Kuchen"] });
});
