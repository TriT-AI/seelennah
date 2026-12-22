import { expect, test } from "vitest";
import { parseAdReading, parseStoryPick } from "../../../src/jobs/adPrompts";
import { parseDraft, parseLetterShape } from "../../../src/jobs/draft";
import { parseAnalysis, parseTurn } from "../../../src/jobs/prompts";
import * as schemas from "../../../src/jobs/schemas";
import { parseScores } from "../../../src/jobs/scoring";
import { parseCv, parseLetter } from "../../../src/jobs/writePrompts";

type Node = Record<string, any>;
const all = Object.values(schemas) as { name: string; schema: Node }[];

/** Luật strict của OpenAI. */
function strict(node: Node, path: string) {
  for (const word of ["maxLength", "minLength", "pattern", "format", "minimum", "maximum", "maxItems", "minItems"]) expect(node, path).not.toHaveProperty(word);
  if (node.anyOf) return void node.anyOf.forEach((n: Node, i: number) => strict(n, `${path}|${i}`));
  const types: string[] = [node.type].flat();
  expect(types.length, path).toBeGreaterThan(0);
  for (const t of types) expect(["object", "array", "string", "integer", "boolean", "null"], path).toContain(t);
  if (node.enum) for (const v of node.enum) expect(types, path).toContain(v === null ? "null" : typeof v);
  if (types.includes("object")) {
    expect(node.additionalProperties, path).toBe(false);
    expect([...node.required].sort(), path).toEqual(Object.keys(node.properties).sort());
    for (const [key, child] of Object.entries(node.properties)) strict(child as Node, `${path}.${key}`);
  }
  if (types.includes("array")) strict(node.items, `${path}[]`);
}

test("đủ mười khuôn, tên hợp lệ, không quá 8000 ký tự, đúng luật strict", () => {
  expect(all).toHaveLength(10);
  expect(new Set(all.map((s) => s.name)).size).toBe(10);
  for (const { name, schema } of all) {
    expect(name).toMatch(/^[\w-]{1,64}$/);
    expect(JSON.stringify(schema).length, name).toBeLessThanOrEqual(8000);
    expect(schema.type, name).toBe("object");
    strict(schema, name);
  }
});

/** Dựng câu trả lời đúng khuôn: trường nullable thành null nếu `nulls`, mảng `size` mục. */
function shaped(node: Node, key: string, nulls: boolean): unknown {
  if (node.anyOf) return shaped(nulls ? node.anyOf.find((n: Node) => n.type === "null") : node.anyOf[0], key, nulls);
  const types: string[] = [node.type].flat();
  if (types.includes("null") && (nulls || types.length === 1)) return null;
  if (node.enum) return node.enum[0];
  if (types[0] === "object") return Object.fromEntries(Object.entries(node.properties).map(([k, child]) => [k, shaped(child as Node, k, nulls)]));
  if (types[0] === "array") {
    if (key === "paragraphs") return ["problem", "evidence", "person", "close"].map((kind) => ({ ...(shaped(node.items, key, nulls) as Node), kind }));
    return [shaped(node.items, key, nulls), shaped(node.items, key, nulls)];
  }
  if (types[0] === "integer") return key === "salaryMin" ? 50000 : 1;
  if (types[0] === "boolean") return true;
  return key === "from" || key === "to" ? "2020-01" : key === "ad" ? "a1" : "chữ";
}
const reply = (s: { schema: Node }, nulls: boolean) => JSON.stringify(shaped(s.schema, "", nulls));
const qa = [{ q: "a?", a: "a" }, { q: "b?", a: "b" }];

test.each([true, false])("câu trả lời đúng khuôn (nulls=%s) qua được bộ đọc", (nulls) => {
  expect(parseAnalysis(reply(schemas.analysisSchema, nulls))).not.toBeNull();
  expect(parseAdReading(reply(schemas.adReadingSchema, nulls))).not.toBeNull();
  expect(parseStoryPick(reply(schemas.storySchema, nulls), qa)).toEqual({ answer: 1, reason: nulls ? null : "chữ" });
  expect(parseLetter(reply(schemas.plannedLetterSchema, nulls), "warm")).not.toBeNull();
  expect(parseCv(reply(schemas.plannedCvSchema, nulls))).not.toBeNull();
  const letter = parseLetter(reply(schemas.letterSchema, nulls), "warm");
  expect(letter).not.toBeNull();
  expect("quote" in letter!.paragraphs[0]!.source).toBe(!nulls);
  const cv = parseCv(reply(schemas.cvSchema, nulls));
  expect(cv).not.toBeNull();
  expect(cv!.headline === null).toBe(nulls);
  expect(parseScores(reply(schemas.scoresSchema, nulls), 1)?.size).toBe(1);
});

test("lượt hỏi: khóa kia là null thì nhận, còn lại bỏ", () => {
  expect(parseTurn('{"question":"Bạn thích gì?","done":null}')).toEqual({ question: "Bạn thích gì?" });
  expect(parseTurn('{"question":null,"done":true}')).toEqual({ done: true });
  for (const bad of ['{"question":null,"done":null}', '{"question":"x","done":true}', '{"question":"x","done":false}', '{"question":null,"done":false}', '{"question":"x","done":null,"z":null}']) {
    expect(parseTurn(bad), bad).toBeNull();
  }
});

test("done không dùng enum; trình độ nullable là anyOf (strict của OpenAI kén enum trên kiểu ghép)", () => {
  expect((schemas.turnSchema.schema as Node).properties.done).toEqual({ type: ["boolean", "null"] });
  const { de, en } = (schemas.analysisSchema.schema as Node).properties.profile.properties.languages.properties;
  for (const level of [de, en]) expect(level).toEqual({ anyOf: [{ type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2", "native"] }, { type: "null" }] });
});

test("null ở trường không nullable vẫn bị từ chối", () => {
  const broken = (s: { schema: Node }, edit: (v: any) => void) => {
    const v = shaped(s.schema, "", false) as any;
    edit(v);
    return JSON.stringify(v);
  };
  expect(parseAnalysis(broken(schemas.analysisSchema, (v) => (v.summary = null)))).toBeNull();
  expect(parseAnalysis(broken(schemas.analysisSchema, (v) => (v.profile.regions = null)))).toBeNull();
  expect(parseAdReading(broken(schemas.adReadingSchema, (v) => (v.company = null)))).toBeNull();
  expect(parseStoryPick(broken(schemas.storySchema, (v) => (v.answer = null)), qa)).toBeNull();
  expect(parseLetter(broken(schemas.letterSchema, (v) => (v.paragraphs[0].text = null)), "warm")).toBeNull();
  expect(parseLetter(broken(schemas.letterSchema, (v) => (v.paragraphs[0].source = null)), "warm")).toBeNull();
  expect(parseLetter(broken(schemas.letterSchema, (v) => (v.paragraphs[0].source.from = null)), "warm")).toBeNull();
  expect(parseCv(broken(schemas.cvSchema, (v) => (v.experience[0].place = null)))).toBeNull();
  expect(parseScores(broken(schemas.scoresSchema, (v) => (v.scores[0].reasons = null)), 1)).toBeNull();
});

test("bản đã lưu không được nới: quote null vẫn bị từ chối", () => {
  const letter = { warmth: "warm", ...(shaped(schemas.letterSchema.schema as Node, "", true) as object) };
  expect(parseLetterShape(letter, true)).toBeNull();
  expect(parseDraft({ letter })).toBeNull();
});
