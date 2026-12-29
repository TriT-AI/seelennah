import { expect, test } from "vitest";
import { deck } from "../../../src/study/decks/de";
import { exerciseFor } from "../../../src/study/exercise";
import { parseFrames } from "../../../src/study/frames";
import type { Card } from "../../../src/study/types";

const card = (id: string): Card => ({ id: `de-${id}`, word: id, meaning: "nghĩa", example: "Er hilft mir.", exampleMeaning: "Anh ấy giúp tôi." });
const read = (text: string) => parseFrames("de", ["a", "b"].map(card), text);
const wordsOf = (text: string) => text.toLowerCase().replace(/[.,!?]/g, "").split(" ");
const cards = new Map(deck.lessons.flatMap((lesson) => lesson.cards).map((one) => [one.id, one]));

test("đọc khuôn; đáp án sai là lỗi hay mắc: nhầm cách, bỏ giới từ, thêm mit", () => {
  const frame = (code: string) => read(`a | ${code} | giúp ai | Ich helfe dir. | Tôi giúp bạn.`).get("de-a")!;
  expect(frame("D")).toEqual({ text: "+ Dativ", wrong: ["+ Akkusativ", "mit + Dativ"], meaning: "giúp ai", example: "Ich helfe dir.", exampleMeaning: "Tôi giúp bạn." });
  expect(frame("A")).toMatchObject({ text: "+ Akkusativ", wrong: ["+ Dativ", "mit + Dativ"] });
  expect(frame("auf A")).toMatchObject({ text: "auf + Akkusativ", wrong: ["auf + Dativ", "+ Akkusativ"] });
  expect(frame("mit D")).toMatchObject({ text: "mit + Dativ", wrong: ["mit + Akkusativ", "+ Akkusativ"] });
  expect(frame("DA")).toMatchObject({ text: "ai: Dativ, cái gì: Akkusativ", wrong: ["ai: Akkusativ, cái gì: Dativ", "ai: Akkusativ, cái gì: Akkusativ"] });
});

test("không có câu riêng thì dùng câu ví dụ của thẻ", () => {
  expect(read("a | D | giúp ai | |").get("de-a")).toMatchObject({ example: "Er hilft mir.", exampleMeaning: "Anh ấy giúp tôi." });
});

test("dòng sai thì báo ngay, kèm chính dòng đó", () => {
  for (const line of ["c | D | giúp ai | |", "a | D | giúp ai", "a | X | giúp ai | |", "a | D | | |", "a | D | giúp ai | Ich helfe dir. |", "a | D | giúp ai | |\na | A | giúp ai | |"]) {
    expect(() => read(line), line).toThrow(line.split("\n").at(-1)!.trim());
  }
});

test("chỉ hỏi khuôn khi đã nhớ khá chắc, và chỉ khi được phép", () => {
  const help = cards.get("de-helfen")!;
  const kinds = (level: 0 | 1 | 2 | 3, framed: boolean) => new Set(Array.from({ length: 40 }, (_, i) => exerciseFor(help, level, true, () => i / 40, framed)));
  expect(kinds(0, true)).not.toContain("frame");
  expect(kinds(1, true)).not.toContain("frame");
  expect(kinds(2, true)).toContain("frame");
  expect(kinds(3, true)).toContain("write");
  expect(kinds(3, false)).not.toContain("frame");
});

test("bộ khuôn: đủ nhiều, có đủ ba kiểu, và giới từ chỉ đi với cách nó cho phép", () => {
  const all = [...deck.frames.values()];
  expect(all.length).toBeGreaterThanOrEqual(90);
  for (const [kind, least] of [["+ Dativ", 8], ["ai: Dativ, cái gì: Akkusativ", 8]] as const) expect(all.filter(({ text }) => text === kind).length, kind).toBeGreaterThanOrEqual(least);
  const only: Record<string, string> = { mit: "Dativ", bei: "Dativ", von: "Dativ", zu: "Dativ", aus: "Dativ", für: "Akkusativ", über: "Akkusativ" };
  const preps = all.flatMap(({ text }) => /^(\p{L}+) \+ (\p{L}+)$/u.exec(text)?.slice(1) as [string, string] | undefined ?? []);
  expect(preps.length / 2).toBeGreaterThanOrEqual(25);
  for (const { text } of all) {
    const [, prep, kase] = /^(\p{L}+) \+ (\p{L}+)$/u.exec(text) ?? [];
    if (prep && only[prep]) expect(kase, text).toBe(only[prep]);
  }
});

test("câu của khuôn cho thấy đúng khuôn đó", () => {
  const AKK = ["den", "einen", "meinen", "deinen", "ihren", "mich", "dich", "ihn", "keinen", "test", "sätze"], DAT = ["dem", "der", "einem", "einer", "meinem", "meinen", "meiner", "deinem", "deiner", "seiner", "ihrem", "mir", "dir", "ihm", "ihr"];
  for (const [id, { text, example }] of deck.frames) {
    const words = wordsOf(example), name = `${id}: ${example}`;
    const prep = /^(\p{L}+) \+/u.exec(text)?.[1];
    if (prep) expect(words, name).toContain(prep);
    const after = prep ? words.slice(words.indexOf(prep) + 1) : words;
    if (text.endsWith("+ Dativ") || text.startsWith("ai: Dativ")) expect(after.some((word) => DAT.includes(word)), name).toBe(true);
    if (text.endsWith("+ Akkusativ")) expect(after.some((word) => AKK.includes(word)), name).toBe(true);
  }
});

test("mỗi khuôn gắn với một động từ có thật, và nghĩa nói rõ đi với gì", () => {
  for (const [id, { meaning, exampleMeaning }] of deck.frames) {
    expect(cards.get(id)?.forms ?? (id === "de-moechten" ? "ok" : undefined), id).toBeDefined();
    expect(meaning.length, id).toBeLessThanOrEqual(34);
    expect(exampleMeaning, id).not.toBe("");
  }
  for (const id of deck.frameNeeds) expect(deck.grammar.some((point) => point.id === id), id).toBe(true);
});
