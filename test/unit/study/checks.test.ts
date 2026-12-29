import { expect, test } from "vitest";
import { type Check, judgeWritten, parseChecks, passed } from "../../../src/study/checks";
import { deck } from "../../../src/study/decks/de";
import { wordsOf } from "../../../src/study/grammar";

const all = deck.lessons.flatMap(({ id }) => (deck.checks.get(id) ?? []).map((check) => ({ lesson: id, check })));
const textOf = (check: Check) => (check.kind === "write" ? check.text : check.question.text);
type Write = Extract<Check, { kind: "write" }>;
const writes = all.flatMap(({ check }) => (check.kind === "write" ? [check] : []));
const asked = all.flatMap(({ check }) => (check.kind === "write" ? [] : [check.question]));

test("chủ đề nào cũng có 12 câu: 4 nghe, 4 đọc, 4 viết", () => {
  expect([...deck.checks.keys()]).toEqual(deck.lessons.map(({ id }) => id));
  for (const [id, checks] of deck.checks) expect(checks.map(({ kind }) => kind), id).toEqual([..."hhhhrrrrwwww"].map((c) => ({ h: "hear", r: "read", w: "write" })[c]));
});

test("chưa từng thấy: không câu nào trùng câu ví dụ, câu ngữ pháp, câu khuôn, hay trùng nhau", () => {
  const seen = new Set([
    ...deck.lessons.flatMap((lesson) => lesson.cards.map((card) => card.example)),
    ...deck.grammar.flatMap((point) => [...point.sentences.map(({ text }) => text), ...point.questions.map(({ text }) => text)]),
    ...[...deck.frames.values()].map(({ example }) => example),
  ].map((text) => wordsOf(text).join(" ")));
  const texts = all.map(({ check }) => wordsOf(textOf(check)).join(" "));
  expect(texts.filter((text) => seen.has(text))).toEqual([]);
  expect(new Set(texts).size).toBe(texts.length);
});

test("không hỏi từ chưa học: mọi từ đã có ở chủ đề đó hoặc trước đó", () => {
  const known = new Set(["tran", "hamburg", "lan", "linh", "hue", "hanoi"]), strange: string[] = [];
  for (const lesson of deck.lessons) {
    const points = deck.grammar.filter((point) => point.lesson === lesson.id);
    const texts = [
      ...lesson.cards.flatMap((card) => [card.word, card.article, card.plural, card.forms, card.example, deck.frames.get(card.id)?.example]),
      ...points.flatMap((point) => [point.rule, ...point.sentences.map(({ text }) => text), ...point.questions.map(({ text }) => text)]),
    ];
    for (const text of texts) for (const word of wordsOf((text ?? "").replace(/[/()→]/g, " "))) known.add(word);
    for (const check of deck.checks.get(lesson.id)!) for (const word of wordsOf(textOf(check))) if (!known.has(word)) strange.push(`${lesson.id}: ${word} (${textOf(check)})`);
  }
  expect(strange).toEqual([]);
});

test("câu chọn: đáp án khác nhau, vừa nút, lý do đủ câu", () => {
  for (const { text, right, wrong, why } of asked) {
    expect(new Set([right, ...wrong]).size, text).toBe(wrong.length + 1);
    expect(Math.max(...[right, ...wrong].map((option) => option.length)), text).toBeLessThanOrEqual(34);
    expect(why, text).toMatch(/^.{8,110}\.$/);
  }
});

test("câu viết: gõ câu mẫu hay cách khác đều đúng, gõ y nguyên gợi ý thì không", () => {
  for (const check of writes) {
    for (const text of [check.text, ...check.others]) expect(judgeWritten(check, text).right, text).toBe(true);
    expect(judgeWritten(check, check.cue.replace(/ · /g, " ").replace(/\(.*?\)/g, "")).right, check.text).toBe(false);
    for (const other of check.others) expect([...wordsOf(other)].sort().join(" "), other).toMatch(/./);
  }
});

const party: Write = { kind: "write", text: "Die Party beginnt um acht.", meaning: "", cue: "", others: ["Um acht beginnt die Party."] };
test("chấm câu viết: bỏ qua hoa thường, dấu câu, chữ Uhr; sai thì chỉ ra từ thiếu", () => {
  expect(judgeWritten(party, "die party beginnt um acht uhr")).toEqual({ right: true, model: true, why: null, missing: [] });
  expect(judgeWritten(party, "Um acht beginnt die Party")).toMatchObject({ right: true, model: false });
  expect(judgeWritten(party, "Die Party beginnen um acht")).toMatchObject({ right: false, missing: ["beginnt"] });
  expect(judgeWritten(party, "Die Party um acht beginnt")).toMatchObject({ right: false, missing: [], why: "Đủ từ rồi, chỉ sai thứ tự." });
  expect(judgeWritten(party, "")).toMatchObject({ right: false });
});

test("dưới 60% thì mời ôn: 7 trên 12 chưa qua, 8 thì qua", () => {
  expect(passed({ right: 7, total: 12 })).toBe(false);
  expect(passed({ right: 8, total: 12 })).toBe(true);
  expect(passed({ right: 6, total: 10 })).toBe(true);
});

test.each(["h a | b | c | d | e", "# la\nh a | b | c | d | e", "# tag\nh a | b | c", "# tag\nx a | b | c | d", "# tag\nw a | b | c", "# tag\n# tag"])("nội dung viết sai thì báo ngay: %s", (text) => {
  expect(() => parseChecks("de", ["de-tag"], text)).toThrow("câu sai");
});
