import { describe, expect, test } from "vitest";
import {
  type Draft, DRAFT_ID, draftBytes, MAX_CV_BYTES, MAX_DRAFTS, MAX_HYPOTHESES_BYTES, MAX_LETTER_BYTES, MAX_READING_BYTES, newDraftId, parseContact, parseCvShape, parseDraft, parseDraftIndex, parseLetterShape,
} from "../../../src/jobs/draft";
import { jsonBytes } from "../../../src/jobs/frame";
import { ID, sampleContact, sampleCv, sampleDraft, sampleLetter } from "./sample";

// Mối đe dọa: server, hoặc một máy khác của chính bạn chạy bản app lỗi, trả về ô mở được nhưng sai khuôn
// (trường lạ, chuỗi rất dài, __proto__, market hay lang lạ). Máy này không được tin nó, và không được ghi đè nó.

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const mut = (fn: (d: any) => void) => { const d: any = clone(sampleDraft()); fn(d); return d; };

test("bản mẫu đi một vòng JSON rồi parseDraft thì bằng đúng bản gốc", () => {
  const d = sampleDraft();
  expect(parseDraft(JSON.parse(JSON.stringify(d)))).toEqual(d);
});

test("bản chưa có thư, CV, reading cũng hợp lệ (mới tạo)", () => {
  const d: Draft = { ...sampleDraft(), reading: null, hypotheses: [], story: null, letter: null, cv: null, role: "", company: "" };
  expect(parseDraft(clone(d))).toEqual(d);
});

describe("parseDraft từ chối", () => {
  test.each<[string, (d: any) => void]>([
    ["trường lạ token", (d) => { d.token = "x"; }],
    ["v: 2", (d) => { d.v = 2; }],
    ["market vn", (d) => { d.market = "vn"; }],
    ["thiếu market", (d) => { delete d.market; }],
    ["lang fr", (d) => { d.lang = "fr"; }],
    ["lang __proto__", (d) => { d.lang = "__proto__"; }],
    ["id 21 ký tự", (d) => { d.id = ID.slice(1); }],
    ["id có /", (d) => { d.id = `${ID.slice(1)}/`; }],
    ["6 giả thuyết", (d) => { d.hypotheses = Array.from({ length: 6 }, () => ({ text: "a", status: "open", byUser: false })); }],
    ["status maybe", (d) => { d.hypotheses[0].status = "maybe"; }],
    ["giả thuyết 301 ký tự", (d) => { d.hypotheses[0].text = "a".repeat(301); }],
    ["thư 3 đoạn", (d) => { d.letter.paragraphs.pop(); }],
    ["thư sai thứ tự", (d) => { d.letter.paragraphs.reverse(); }],
    ["đoạn 901 ký tự", (d) => { d.letter.paragraphs[0].text = "a".repeat(901); }],
    ["source.from server", (d) => { d.letter.paragraphs[0].source.from = "server"; }],
    ["quote 201 ký tự", (d) => { d.letter.paragraphs[0].source.quote = "a".repeat(201); }],
    ["ngày 2021-13", (d) => { d.cv.experience[0].from = "2021-13"; }],
    ["ngày 21-03", (d) => { d.cv.experience[0].from = "21-03"; }],
    ["to heute", (d) => { d.cv.experience[0].to = "heute"; }],
    ["to trước from", (d) => { d.cv.experience[1].to = "2018-09"; }],
    ["11 mục kinh nghiệm", (d) => { d.cv.experience = Array.from({ length: 11 }, () => clone(sampleCv().experience[0])); }],
    ["5 câu trong một mục", (d) => { d.cv.experience[0].items = Array.from({ length: 5 }, () => ({ text: "a", source: { from: "ai" } })); }],
    ["ad 9.003 byte", (d) => { d.ad = "ệ".repeat(3001); }],
    ["khóa __proto__", (d) => { Object.defineProperty(d, "__proto__", { value: { x: 1 }, enumerable: true }); }],
    ["createdAt -1", (d) => { d.createdAt = -1; }],
    ["createdAt 1.5", (d) => { d.createdAt = 1.5; }],
    ["createdAt NaN", (d) => { d.createdAt = Number.NaN; }],
    ["story -1", (d) => { d.story = -1; }],
    ["warmth lạ", (d) => { d.warmth = "hot"; }],
    ["ký tự điều khiển trong role", (d) => { d.role = "a\u0000b"; }],
    ["ảnh chân dung trong cv", (d) => { d.cv.photo = "data:image/png;base64,AAAA"; }],
    ["source user trong thư AI nhưng ở sai chỗ", (d) => { d.letter.paragraphs[0].source = { from: "user", extra: 1 }; }],
  ])("%s", (_name, fn) => {
    expect(parseDraft(mut(fn))).toBeNull();
  });

  test.each([[null], [[]], ["x"], [5], [undefined]])("không phải đối tượng: %j", (v) => {
    expect(parseDraft(v)).toBeNull();
  });

  test("đối tượng JSON có khóa __proto__ thật (JSON.parse tạo khóa riêng)", () => {
    const raw = JSON.stringify(sampleDraft()).replace("{", '{"__proto__":{"x":1},');
    expect(parseDraft(JSON.parse(raw))).toBeNull();
  });
});

test("nguồn user được nhận trong bản đã lưu (người dùng đã sửa), nhưng không phải từ AI", () => {
  const saved = mut((d) => { d.letter.paragraphs[0].source = { from: "user" }; });
  expect(parseDraft(saved)?.letter?.paragraphs[0]?.source).toEqual({ from: "user" });
  const letter = sampleLetter();
  letter.paragraphs[0]!.source = { from: "user" };
  expect(parseLetterShape(clone(letter), false)).toBeNull();
  expect(parseLetterShape(clone(letter), true)).toEqual(letter);
  const cv = sampleCv();
  cv.skills[0]!.source = { from: "user" };
  expect(parseCvShape(clone(cv), false)).toBeNull();
  expect(parseCvShape(clone(cv), true)).toEqual(cv);
});

test("đoạn thư trống chỉ nhận ở bản đã lưu (người dùng xóa chữ), không nhận từ AI", () => {
  const letter = sampleLetter();
  letter.paragraphs[1]!.text = "";
  letter.paragraphs[1]!.source = { from: "user" };
  expect(parseLetterShape(clone(letter), false)).toBeNull();
  expect(parseLetterShape(clone(letter), true)).toEqual(letter);
});

describe("parseDraftIndex", () => {
  const item = (id: string) => ({ id, role: "r", company: "c", updatedAt: 1 });
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `${String(i).padStart(2, "A")}${"A".repeat(20)}`);
  test("nhận mục lục hợp lệ", () => {
    const index = { v: 1, items: ids(MAX_DRAFTS).map(item) };
    expect(parseDraftIndex(clone(index))).toEqual(index);
    expect(parseDraftIndex({ v: 1, items: [] })).toEqual({ v: 1, items: [] });
  });
  test.each<[string, unknown]>([
    ["quá số bản tối đa", { v: 1, items: ids(MAX_DRAFTS + 1).map(item) }],
    ["id trùng", { v: 1, items: [item(ID), item(ID)] }],
    ["role 81 ký tự", { v: 1, items: [{ ...item(ID), role: "a".repeat(81) }] }],
    ["trường lạ", { v: 1, items: [{ ...item(ID), x: 1 }] }],
    ["trường lạ ở ngoài", { v: 1, items: [], x: 1 }],
    ["id sai", { v: 1, items: [item("short")] }],
    ["v 2", { v: 2, items: [] }],
  ])("từ chối: %s", (_n, v) => expect(parseDraftIndex(v)).toBeNull());
});

describe("parseContact", () => {
  test("nhận liên hệ mẫu và liên hệ trống", () => {
    expect(parseContact(clone(sampleContact()))).toEqual(sampleContact());
    expect(parseContact({ name: "", street: "", city: "", email: "", phone: "" })).not.toBeNull();
  });
  test.each<[string, Partial<ReturnType<typeof sampleContact>>]>([
    ["name 81 ký tự", { name: "a".repeat(81) }],
    ["email không có @", { email: "anh.example.org" }],
    ["phone có chữ cái", { phone: "030 abc" }],
    ["ký tự điều khiển", { street: "a\nb" }],
  ])("từ chối: %s", (_n, patch) => expect(parseContact({ ...sampleContact(), ...patch })).toBeNull());
  test("từ chối trường lạ và không phải đối tượng", () => {
    expect(parseContact({ ...sampleContact(), x: 1 })).toBeNull();
    expect(parseContact(null)).toBeNull();
  });
});

test("newDraftId khớp DRAFT_ID và khác nhau mỗi lần", () => {
  const a = newDraftId(), b = newDraftId();
  expect(a).toMatch(DRAFT_ID);
  expect(a).not.toBe(b);
});

test("mọi phần đầy tới trần byte của nó, toàn chữ có dấu: bản vẫn qua parse và không quá 32.000 byte", () => {
  const c = "ệ"; // 3 byte UTF-8, tệ nhất cho cỡ
  /** Lớn dần phần `build(n)` tới khi sắp vượt trần `cap` byte, rồi lấy cỡ vừa trước đó. */
  const fill = <T>(cap: number, build: (n: number) => T): T => {
    let n = 1;
    while (jsonBytes(build(n + 1)) <= cap) n++;
    return build(n);
  };
  const worst = sampleDraft();
  worst.ad = c.repeat(3000); // đúng 9.000 byte
  worst.extra = c.repeat(666);
  worst.role = worst.company = c.repeat(80);
  worst.hypotheses = Array.from({ length: 5 }, () => ({ text: c.repeat(MAX_HYPOTHESES_BYTES / 5 / 3 - 20), status: "confirmed" as const, byUser: true }));
  worst.reading = fill(MAX_READING_BYTES, (n) => ({ role: c.repeat(80), company: c.repeat(80), lang: "de" as const, must: Array.from({ length: Math.min(n, 8) }, () => c.repeat(Math.min(150, n * 5))), culture: [], hypotheses: [], aiNotice: true }));
  worst.letter = fill(MAX_LETTER_BYTES, (n) => ({ warmth: "warm" as const, contactPerson: c.repeat(80), paragraphs: sampleLetter().paragraphs.map((p) => ({ ...p, text: c.repeat(Math.min(n, 900)), source: { from: "user" as const, quote: c.repeat(Math.min(n, 200)) } })) }));
  worst.cv = fill(MAX_CV_BYTES, (n) => {
    const entry = (k: number) => ({ ...sampleCv().experience[0]!, title: c.repeat(Math.min(k, 100)), org: c.repeat(Math.min(k, 100)), place: c.repeat(Math.min(k, 60)), items: Array.from({ length: 4 }, () => ({ text: c.repeat(Math.min(k, 240)), source: { from: "user" as const } })) });
    return { headline: { text: c.repeat(Math.min(n, 240)), source: { from: "user" as const } }, experience: Array.from({ length: 10 }, () => entry(n)), education: Array.from({ length: 6 }, () => entry(n)), skills: [] };
  });
  expect(jsonBytes(worst.letter)).toBeGreaterThan(MAX_LETTER_BYTES - 400);
  expect(jsonBytes(worst.cv)).toBeGreaterThan(MAX_CV_BYTES - 400);
  expect(draftBytes(worst)).toBeLessThanOrEqual(32_000);
  expect(parseDraft(clone(worst))).not.toBeNull();
});
