// Câu hỏi mỗi ngày, phần tính trên máy. Mối đe dọa: người đọc được mã nguồn tính ra hôm nay hỏi gì; máy người kia gửi dữ liệu lạ.
import { describe, expect, test } from "vitest";
import { type Daily, MAX_ANSWER, nudgeOf, parseAnswer, questionFor } from "../../src/chat/daily";
import { shiftDay, utcDay } from "../../src/chat/day";
import { SETS, questionText } from "../../src/chat/questions";
import { randomBytes } from "../../src/crypto/encoding";

const key = randomBytes(32), DAY = "2026-12-27";
const round = async (k: typeof key, from: string, days: number) => { const out: string[] = []; for (let i = 0; i < days; i++) out.push(await questionFor(k, shiftDay(from, i))); return out; };
const size = SETS[0]!.ids.length;
const start = shiftDay("1970-01-01", Math.ceil(20_814 / size) * size); // đầu một vòng

describe("chọn câu", () => {
  test("cùng khóa cùng ngày thì cùng câu; một vòng không lặp; vòng sau xếp khác", async () => {
    expect(await questionFor(key, DAY)).toBe(await questionFor(key.slice(), DAY));
    const first = await round(key, start, size), second = await round(key, shiftDay(start, size), size);
    expect(new Set(first).size).toBe(size);
    expect(new Set(second).size).toBe(size);
    expect(second).not.toEqual(first);
  });
  test("tấn công: không có khóa cặp thì không biết hôm nay hỏi gì", async () => {
    const guesses = await Promise.all(Array.from({ length: 30 }, () => questionFor(randomBytes(32), DAY)));
    expect(new Set(guesses).size).toBeGreaterThan(10);
  });
  test("bộ câu mới chỉ áp dụng từ ngày của nó", async () => {
    const sets = [{ from: "1970-01-01", ids: ["a01", "a02"] }, { from: "2027-02-01", ids: ["b01", "b02"] }];
    expect(["a01", "a02"]).toContain(await questionFor(key, "2027-01-31", sets));
    expect(["b01", "b02"]).toContain(await questionFor(key, "2027-02-01", sets));
  });
  test("bộ câu: đủ 120, không trùng, vừa hai dòng, đều là câu hỏi", () => {
    const texts = SETS[0]!.ids.map((id) => questionText(id)!);
    expect(texts).toHaveLength(120);
    expect(new Set(texts).size).toBe(120);
    for (const text of texts) expect(text).toMatch(/^\p{Lu}.{8,78}\?$/u);
    expect(questionText("toString")).toBeNull();
  });
});

describe("đọc câu trả lời", () => {
  test("đúng khuôn thì nhận, chữ được làm sạch", () => expect(parseAnswer({ q: "a01", text: "  cười duyên\u202e " })).toEqual({ q: "a01", text: "cười duyên" }));
  test("HTML chỉ là chữ; mã câu lạ vẫn nhận để hiện câu trả lời", () => expect(parseAnswer({ q: "z99", text: "<img onerror=alert(1)>" })).toEqual({ q: "z99", text: "<img onerror=alert(1)>" }));
  test.each<[string, unknown]>([
    ["quá dài", { q: "a01", text: "x".repeat(MAX_ANSWER + 1) }], ["rỗng", { q: "a01", text: " \u200b " }], ["thừa khóa", { q: "a01", text: "x", html: "" }], ["thiếu mã", { text: "x" }],
    ["mã sai khuôn", { q: "../a", text: "x" }], ["chữ là số", { q: "a01", text: 1 }], ["null", null], ["mảng", ["a01", "x"]],
  ])("tấn công: %s thì bỏ", (_, value) => expect(parseAnswer(value)).toBeNull());
});

describe("nhắc gì", () => {
  const now = Date.parse(`${DAY}T10:00:00Z`), before = shiftDay(DAY, -1), a = { q: "a01", text: "x" };
  const daily = (...days: [string, boolean, boolean][]): Daily => ({ skew: 0, days: Object.fromEntries(days.map(([day, mine, theirs]) => [day, { day, mine: mine ? a : null, theirs: mine && theirs ? a : null, locked: !mine && theirs }])) });
  test.each<[string, Daily, string[], unknown]>([
    ["chưa ai trả lời", daily(), [], { kind: "ask", day: DAY }],
    ["người ấy trả lời trước", daily([DAY, false, true]), [], { kind: "locked", day: DAY }],
    ["mình xong, chờ người ấy", daily([DAY, true, false]), [], null],
    ["đủ hai câu, chưa xem", daily([DAY, true, true]), [], { kind: "open", day: DAY }],
    ["đủ hai câu, đã xem", daily([DAY, true, true]), [DAY], null],
    ["người ấy chờ câu hôm qua", daily([before, false, true], [DAY, false, false]), [], { kind: "locked", day: before }],
    ["hôm qua vừa mở", daily([before, true, true], [DAY, true, false]), [DAY], { kind: "open", day: before }],
    ["hôm qua chỉ mình trả lời", daily([before, true, false]), [], { kind: "ask", day: DAY }],
  ])("%s", (_, value, seen, want) => expect(nudgeOf(value, now, seen)).toEqual(want));
  test("đồng hồ máy sai một ngày: vẫn theo ngày của server", () => {
    const wrong = now - 86_400_000;
    expect(nudgeOf({ skew: now - wrong, days: {} }, wrong, [])).toEqual({ kind: "ask", day: utcDay(now) });
  });
});
