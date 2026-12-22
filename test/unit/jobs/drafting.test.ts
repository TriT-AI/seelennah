import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import type { CvBody, Letter } from "../../../src/jobs/draft";
import type { Draft } from "../../../src/jobs/draft";
import { cvIssues, exportBlockers, letterIssues, MAX_REWRITES, writeCv, writeLetter, writeMissing } from "../../../src/jobs/drafting";
import { SKIPPED } from "../../../src/jobs/prompts";
import { cvSchema, fixesSchema, letterSchema, plannedCvSchema, plannedLetterSchema } from "../../../src/jobs/schemas";
import type { WriteInput } from "../../../src/jobs/writePrompts";
import { sampleContact, sampleCv, sampleDraft } from "./sample";

// Mối đe dọa: AI trả lời sai mãi, app cứ gọi lại và đốt tiền AI của người dùng. Hoặc một lượt viết lại tệ hơn lượt trước
// mà vẫn thay chỗ bản tốt.

const CV = [
  "Nordpay GmbH, Berlin, seit 03/2021: Backend-Entwickler. Zahlungssystem für 2 Mio. Nutzer betrieben.",
  "Kleinwerk AG, Hamburg, 10/2018 bis 02/2021. Schnittstellen für den Versand gebaut. TU Dresden, B.Sc. Informatik, 2014 bis 2018.",
  "Sprachen: TypeScript, Go, SQL. Backend-Entwickler mit Schwerpunkt Zahlungen. Ein Wochenende pro Monat Bereitschaft, 1 Team.",
].join("\n");
const QA = [{ q: "Chuyện tự hào?", a: "Ich habe Ausfälle in einem Jahr auf null gebracht, ohne Sorge einschlafen können." }, { q: "x", a: SKIPPED }];
const draft = () => ({ ...sampleDraft(), story: 0, ad: "Wir suchen Backend-Entwickler. Zahlungen verarbeiten. Ansprechpartnerin Frau Müller." });
const input = (): WriteInput => ({
  cv: CV, qa: QA,
  profile: { titles: ["x"], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "unknown" },
  draft: draft(),
});

// Thư mẫu 250-330 chữ (viết tay, TẠM) làm "thư sạch", mỗi đoạn có nguồn cv với câu trích có thật trong CV.
const fixture = readFileSync(new URL("./fixtures/letter-de.txt", import.meta.url), "utf8").trim().split(/\n\s*\n/);
const QUOTES = ["Zahlungssystem für 2 Mio. Nutzer", "Nordpay GmbH, Berlin, seit", "Backend-Entwickler mit Schwerpunkt Zahlungen", "Kleinwerk AG, Hamburg, 10/2018"];
const KINDS = ["problem", "evidence", "person", "close"] as const;
const letter = (patch: (texts: string[]) => string[] = (t) => t): Letter => ({
  warmth: "warm", contactPerson: null,
  paragraphs: patch(fixture).map((text, i) => ({ kind: KINDS[i]!, text, source: { from: "cv" as const, quote: QUOTES[i]! } })),
});
const reply = (l: Letter) => JSON.stringify({ contactPerson: l.contactPerson, paragraphs: l.paragraphs });
const withParen = () => letter((t) => t.map((x, i) => (i === 0 ? x.replace("Genau dort", "Genau (dort)") : x)));
const fixes = (...list: [string, string][]) => JSON.stringify({ fixes: list.map(([field, text]) => ({ field, text })) });
const fixParen = () => fixes(["paragraphs.0", letter().paragraphs[0]!.text]);
const with99 = () => letter((t) => t.map((x, i) => (i === 1 ? x.replace("Im folgenden Jahr", "Im folgenden Jahr, bei 99 Prozent,") : x)));

/** `ask` giả: một hàng đợi câu trả lời; hết hàng thì lặp câu cuối. Đếm số lần gọi. */
const fakeAsk = (replies: string[]) => {
  const ask = vi.fn(async () => replies[Math.min(ask.mock.calls.length - 1, replies.length - 1)]!);
  return ask;
};

describe("writeLetter", () => {
  test("điểm xuất phát: thư mẫu sạch qua bộ kiểm tra", () => {
    expect(letterIssues(letter(), input())).toEqual([]);
  });
  test("trả lời sạch: 1 lượt, không lỗi", async () => {
    const ask = fakeAsk([reply(letter())]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ calls: 1, issues: [] });
  });
  test("lần đầu có ngoặc đơn, lượt sửa trả đúng chỗ: 2 lượt, kết quả sạch", async () => {
    const ask = fakeAsk([reply(withParen()), fixParen()]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(out).toMatchObject({ calls: 2, issues: [] });
    expect(out!.letter).toEqual(letter());
  });
  test("lượt sửa chỉ gửi đoạn lỗi (không CV, không đoạn khác) với fixesSchema; lượt đầu dùng plannedLetterSchema", async () => {
    const ask = fakeAsk([reply(withParen()), fixParen()]);
    await writeLetter(ask, input(), "warm");
    const calls = ask.mock.calls as unknown as [unknown, unknown][];
    expect(calls.map((c) => c[1])).toEqual([plannedLetterSchema, fixesSchema]);
    const second = JSON.stringify(calls[1]![0]);
    expect(second).toContain("Problems");
    expect(second).toContain("Genau (dort)");
    expect(second).not.toContain("Nordpay GmbH, Berlin, seit 03/2021");
    expect(second).not.toContain(letter().paragraphs[3]!.text.slice(0, 30));
  });
  test("AI sửa lấn sang chỗ không hỏi: bị bỏ qua, chỗ đó và nguồn giữ nguyên", async () => {
    const ask = fakeAsk([reply(withParen()), fixes(["paragraphs.0", letter().paragraphs[0]!.text], ["paragraphs.1", "Bei 99 Prozent."], ["contactPerson", "Frau Lạ"], ["__proto__", "x"])]);
    const out = await writeLetter(ask, input(), "warm");
    expect(out!.letter).toEqual(letter());
  });
  test("lỗi không gắn với một chỗ chữ (độ dài cả thư): viết lại cả bản", async () => {
    const short = letter((t) => t.map((x, i) => (i === 3 ? "Ich freue mich auf das Gespräch." : `${x.split(".")[0]}.`)));
    const ask = fakeAsk([reply(short), reply(letter())]);
    const out = await writeLetter(ask, input(), "warm");
    expect((ask.mock.calls as unknown as [unknown, unknown][]).map((c) => c[1])).toEqual([plannedLetterSchema, letterSchema]);
    expect(out!.issues).toEqual([]);
  });
  test("gạch ngang giữa hai từ và đậm do code tự sửa: 1 lượt", async () => {
    const marked = letter((t) => t.map((x, i) => (i === 0 ? x.replace("Genau dort", "**Genau** — dort") : x)));
    const ask = fakeAsk([reply(marked)]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(out!.letter.paragraphs[0]!.text).toContain("Genau, dort");
    expect(out!.issues).toEqual([]);
  });
  test("luôn có ngoặc: đúng 3 lượt, trả bản cuối kèm lỗi", async () => {
    const ask = fakeAsk([reply(withParen()), fixes(["paragraphs.0", withParen().paragraphs[0]!.text])]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(1 + MAX_REWRITES);
    expect(out!.calls).toBe(3);
    expect(out!.issues.map((i) => i.rule)).toContain("paren");
  });
  test("lần đầu sai khuôn, lần hai sạch: 2 lượt, có thư", async () => {
    const ask = fakeAsk(["đây không phải JSON", reply(letter())]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(out).toMatchObject({ calls: 2, issues: [] });
  });
  test("ba lần đều sai khuôn: null, đúng 3 lượt", async () => {
    const ask = fakeAsk(["không phải JSON"]);
    expect(await writeLetter(ask, input(), "warm")).toBeNull();
    expect(ask).toHaveBeenCalledTimes(3);
  });
  test("số 99 không có nguồn: lỗi unknown_number", async () => {
    const out = await writeLetter(fakeAsk([reply(with99())]), input(), "warm");
    expect(out!.issues.map((i) => i.rule)).toContain("unknown_number");
  });
  test("lượt sửa tệ hơn (thêm lỗi chặn) thì giữ bản trước", async () => {
    const worse = fixes(["paragraphs.0", `${withParen().paragraphs[0]!.text} Bei 99 Prozent.`]);
    const out = await writeLetter(fakeAsk([reply(withParen()), worse]), input(), "warm");
    expect(out!.letter.paragraphs[0]!.text).not.toContain("99");
    expect(out!.issues.map((i) => i.rule)).toEqual(["paren"]);
  });
  test("AI khai cv với câu trích bịa: đoạn đó có nguồn ai và lỗi unsourced (không chặn, không gọi lại vì nó)", async () => {
    const bogus = letter();
    bogus.paragraphs[2]!.source = { from: "cv", quote: "ganz anderer Satz aus dem Nichts" };
    const ask = fakeAsk([reply(bogus)]);
    const out = await writeLetter(ask, input(), "warm");
    expect(out!.letter.paragraphs[2]!.source).toEqual({ from: "ai" });
    expect(out!.issues.map((i) => [i.rule, i.field])).toEqual([["unsourced", "paragraphs.2"]]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
  test("không có giả thuyết đã xác nhận: null mà KHÔNG gọi ask", async () => {
    const ask = fakeAsk([reply(letter())]);
    const noGuess = input();
    noGuess.draft.hypotheses = [{ text: "x", status: "open", byUser: false }];
    expect(await writeLetter(ask, noGuess, "warm")).toBeNull();
    expect(ask).not.toHaveBeenCalled();
  });
  test("lượt viết lại hỏng mạng nhưng đã có bản: trả bản đó, không ném lỗi và không mất", async () => {
    let n = 0;
    const ask = vi.fn(async () => {
      if (++n === 1) return reply(withParen());
      throw new Error("ai_busy");
    });
    const out = await writeLetter(ask, input(), "warm");
    expect(out!.issues.map((i) => i.rule)).toEqual(["paren"]);
    expect(out!.calls).toBe(2); // lượt hỏng vẫn tính là một lần gọi
  });
  test("lượt đầu hỏng mạng thì ném lỗi cho người gọi", async () => {
    await expect(writeLetter(async () => { throw new Error("ai_auth"); }, input(), "warm")).rejects.toThrow("ai_auth");
  });
});

describe("writeCv", () => {
  const reply = (cv: CvBody) => JSON.stringify(cv);
  test("trả lời sạch: 1 lượt", async () => {
    const ask = fakeAsk([reply(sampleCv())]);
    const out = await writeCv(ask, input());
    expect(out).toMatchObject({ calls: 1 });
    expect(out!.issues.filter((i) => i.rule !== "unsourced")).toEqual([]);
  });
  test("CV có số 77 không có nguồn thì có lỗi unknown_number; luôn vậy thì 3 lượt", async () => {
    const bad = sampleCv();
    bad.experience[0]!.items[0]!.text = "Umsatz um 77 % gesteigert.";
    const ask = fakeAsk([reply(bad)]);
    const out = await writeCv(ask, input());
    expect(out!.issues.map((i) => i.rule)).toContain("unknown_number");
    expect(ask).toHaveBeenCalledTimes(3);
  });
  test("câu trích bịa trong CV bị đổi thành nguồn ai; org lạ bị báo", async () => {
    const cv = sampleCv();
    cv.experience[1]!.org = "Siemens";
    cv.skills[0]!.source = { from: "cv", quote: "ein erfundener Satz hier" };
    const out = await writeCv(fakeAsk([reply(cv)]), input());
    expect(out!.cv.skills[0]!.source).toEqual({ from: "ai" });
    expect(out!.issues.map((i) => i.rule)).toEqual(expect.arrayContaining(["unknown_org", "unsourced"]));
  });
  test("sửa đúng chỗ trong CV: chỉ ý lỗi được gửi và được thay; format đúng từng lượt", async () => {
    const bad = sampleCv();
    bad.experience[0]!.items[0]!.text = "Zahlungssystem für 77 Mio. Nutzer betrieben.";
    const ask = fakeAsk([reply(bad), fixes(["experience.0.items.0", "Zahlungssystem für 2 Mio. Nutzer betrieben."], ["skills.0.text", "Cobol"])]);
    const out = await writeCv(ask, input());
    const calls = ask.mock.calls as unknown as [unknown, unknown][];
    expect(calls.map((c) => c[1])).toEqual([plannedCvSchema, fixesSchema]);
    expect(JSON.stringify(calls[1]![0])).not.toContain("Schnittstellen");
    expect(out!.cv.experience[0]!.items[0]!.text).toContain("für 2 Mio");
    expect(out!.cv.skills[0]!.text).toBe(sampleCv().skills[0]!.text);
  });
  test("năm lạ ở from (không phải ô chữ): viết lại cả CV", async () => {
    const bad = sampleCv();
    bad.experience[0]!.from = "1999-03";
    const ask = fakeAsk([reply(bad), reply(sampleCv())]);
    const out = await writeCv(ask, input());
    expect((ask.mock.calls as unknown as [unknown, unknown][]).map((c) => c[1])).toEqual([plannedCvSchema, cvSchema]);
    expect(out!.cv.experience[0]!.from).toBe("2021-03");
  });
  test("ba lần sai khuôn thì null", async () => {
    const ask = fakeAsk(["{}"]);
    expect(await writeCv(ask, input())).toBeNull();
    expect(ask).toHaveBeenCalledTimes(3);
  });
  test("cvIssues chạy độc lập trên CV đã lưu", () => {
    expect(cvIssues(sampleCv(), input()).filter((i) => i.rule !== "unsourced")).toEqual([]);
  });
});

// Mối đe dọa: hai bản viết xong lệch giờ, lần lưu sau đè mất bản trước (hay đè lên bản máy khác vừa ghi).
describe("writeMissing: thư và CV song song", () => {
  const empty = (): WriteInput => ({ ...input(), draft: { ...draft(), letter: null, cv: null } });
  const cvReply = JSON.stringify(sampleCv());
  const deferred = () => {
    let resolve!: (v: string) => void, reject!: (e: unknown) => void;
    const promise = new Promise<string>((a, b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
  };
  const setup = () => {
    const letterCall = deferred(), cvCall = deferred();
    const saved: Draft[] = [];
    const ask = vi.fn((_: unknown, format: unknown) => (format === plannedLetterSchema ? letterCall.promise : cvCall.promise));
    let active = 0, overlap = false;
    const save = async (d: Draft) => {
      overlap ||= ++active > 1;
      await new Promise((done) => setTimeout(done, 1));
      saved.push(structuredClone(d));
      active--;
    };
    return { letterCall, cvCall, saved, ask, save, overlapped: () => overlap };
  };
  const settle = () => new Promise((done) => setTimeout(done, 10));

  test("gọi cả hai cùng lúc; cái nào xong lưu ngay; lưu nối đuôi, bản sau giữ cả hai", async () => {
    const t = setup();
    const done = writeMissing(t.ask, empty(), t.save);
    expect(t.ask).toHaveBeenCalledTimes(2);
    t.cvCall.resolve(cvReply);
    await settle();
    expect(t.saved).toHaveLength(1);
    expect(t.saved[0]).toMatchObject({ letter: null, reviewedAt: null });
    expect(t.saved[0]!.cv).not.toBeNull();
    t.letterCall.resolve(reply(letter()));
    expect(await done).toBe(true);
    expect(t.saved[1]!.cv).not.toBeNull();
    expect(t.saved[1]!.letter).not.toBeNull();
  });
  test("xong cùng lúc: hai lần lưu không chồng nhau", async () => {
    const t = setup();
    const done = writeMissing(t.ask, empty(), t.save);
    t.letterCall.resolve(reply(letter()));
    t.cvCall.resolve(cvReply);
    await done;
    expect(t.overlapped()).toBe(false);
    expect(t.saved.at(-1)!.letter).not.toBeNull();
    expect(t.saved.at(-1)!.cv).not.toBeNull();
  });
  test("thư bị ai_busy: chờ CV xong và lưu, rồi mới ném ai_busy", async () => {
    const t = setup();
    const done = writeMissing(t.ask, empty(), t.save);
    const failed = expect(done).rejects.toThrow("ai_busy");
    t.letterCall.reject(new Error("ai_busy"));
    await settle();
    t.cvCall.resolve(cvReply);
    await failed;
    expect(t.saved).toHaveLength(1);
    expect(t.saved[0]!.cv).not.toBeNull();
  });
  test("CV sai khuôn cả ba lần: thư vẫn lưu, trả false", async () => {
    const saved: Draft[] = [];
    const out = await writeMissing(async (_, format) => (format === plannedLetterSchema ? reply(letter()) : "hỏng"), empty(), async (d) => void saved.push(d));
    expect(out).toBe(false);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.letter).not.toBeNull();
  });
  test("lưu hỏng (stale): không lưu tiếp bằng bản cũ", async () => {
    const save = vi.fn(async () => { throw new Error("stale"); });
    await expect(writeMissing(async (_, format) => (format === plannedLetterSchema ? reply(letter()) : cvReply), empty(), save, () => true)).rejects.toThrow("stale");
    expect(save).toHaveBeenCalledTimes(1);
  });
  test("lưu hỏng tạm thời (mạng): phần kia đã trả tiền AI vẫn được lưu, rồi mới báo lỗi", async () => {
    const saved: Draft[] = [];
    const save = vi.fn(async (d: Draft) => {
      if (save.mock.calls.length === 1) throw new Error("mang");
      saved.push(d);
    });
    await expect(writeMissing(async (_, format) => (format === plannedLetterSchema ? reply(letter()) : cvReply), empty(), save)).rejects.toThrow("mang");
    expect(save).toHaveBeenCalledTimes(2);
    expect(saved).toHaveLength(1);
  });
  test("đã có thư: chỉ viết CV", async () => {
    const ask = fakeAsk([cvReply]);
    const saved: Draft[] = [];
    await writeMissing(ask, { ...input(), draft: { ...draft(), letter: letter(), cv: null } }, async (d) => void saved.push(d));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(saved[0]!.letter).toEqual(letter());
  });
});

describe("kiểm lại nguồn theo dữ liệu hiện tại (mở lại bản cũ sau khi CV đổi)", () => {
  test("nguồn cv mà câu trích không còn trong CV thì thành ai; nguồn user được giữ", () => {
    const l = letter();
    l.paragraphs[2]!.source = { from: "user" };
    const changed = { ...input(), cv: "CV hoàn toàn khác bây giờ" };
    const issues = letterIssues(l, changed);
    expect(issues.filter((i) => i.rule === "unsourced").map((i) => i.field)).toEqual(["paragraphs.0", "paragraphs.1", "paragraphs.3"]);
  });
});

describe("exportBlockers", () => {
  const reviewed = () => ({ ...draft(), letter: letter(), cv: sampleCv(), reviewedAt: 1_700_000_200_000 });
  test("đã xem, đủ liên hệ: không chặn", () => {
    expect(exportBlockers(reviewed(), sampleContact(), input(), "letter")).toEqual([]);
    expect(exportBlockers(reviewed(), sampleContact(), input(), "cv")).toEqual([]);
  });
  test("chưa xem (reviewedAt null): có câu yêu cầu xem lại và lưu", () => {
    expect(exportBlockers({ ...reviewed(), reviewedAt: null }, sampleContact(), input(), "letter")).toContain("Hãy xem lại và lưu bản soạn trước khi xuất.");
  });
  test("đoạn nguồn ai có số lạ 40: có câu chứa 40. Cùng đoạn với nguồn user: không chặn", () => {
    const d = reviewed();
    d.letter!.paragraphs[1] = { kind: "evidence", text: d.letter!.paragraphs[1]!.text.replace("Im folgenden Jahr", "Im folgenden Jahr, bei 40 Prozent,"), source: { from: "ai" } };
    const blockers = exportBlockers(d, sampleContact(), input(), "letter");
    expect(blockers.some((b) => b.includes("40"))).toBe(true);
    d.letter!.paragraphs[1]!.source = { from: "user" };
    expect(exportBlockers(d, sampleContact(), input(), "letter").some((b) => b.includes("40"))).toBe(false);
  });
  test("số lạ trong thư không chặn việc xuất CV, và ngược lại", () => {
    const d = reviewed();
    d.letter!.paragraphs[1]!.source = { from: "ai" };
    d.letter!.paragraphs[1]!.text += " Bei 40 Prozent.";
    expect(exportBlockers(d, sampleContact(), input(), "cv")).toEqual([]);
    const e = reviewed();
    e.cv!.experience[0]!.items[0] = { text: "Umsatz um 40 % gesteigert.", source: { from: "ai" } };
    expect(exportBlockers(e, sampleContact(), input(), "letter")).toEqual([]);
    expect(exportBlockers(e, sampleContact(), input(), "cv").some((b) => b.includes("40"))).toBe(true);
  });
  test("I4: ý trong CV (hay dòng giới thiệu, kỹ năng) còn trống: chặn xuất CV, không chặn thư", () => {
    const e = reviewed();
    e.cv!.experience[0]!.items.push({ text: "  ", source: { from: "user" } });
    expect(exportBlockers(e, sampleContact(), input(), "cv").some((b) => b.includes("CV còn trống"))).toBe(true);
    expect(exportBlockers(e, sampleContact(), input(), "letter")).toEqual([]);
    const f = reviewed();
    f.cv!.headline = { text: "", source: { from: "user" } };
    expect(exportBlockers(f, sampleContact(), input(), "cv").some((b) => b.includes("CV còn trống"))).toBe(true);
  });
  test("Minor 2: chức danh có số lạ chặn xuất CV khi nguồn là AI, không chặn khi bạn tự viết", () => {
    const e = reviewed();
    e.cv!.experience[0]!.title = "Teamleitung (12 Personen)";
    e.cv!.experience[0]!.source = { from: "ai" };
    expect(exportBlockers(e, sampleContact(), input(), "cv").some((b) => b.includes("12"))).toBe(true);
    e.cv!.experience[0]!.source = { from: "user" };
    expect(exportBlockers(e, sampleContact(), input(), "cv").some((b) => b.includes("12"))).toBe(false);
  });
  test("Minor 1: số giấu bằng dấu kết hợp hay khoanh tròn vẫn bị bắt (chữ được in là 12)", () => {
    for (const hidden of ["1\u03322", "1\u20e32", "\u246b"]) {
      const e = reviewed();
      e.cv!.experience[0]!.items[0] = { text: `Umsatz um ${hidden} % gesteigert.`, source: { from: "ai" } };
      expect(exportBlockers(e, sampleContact(), input(), "cv").some((b) => b.includes("12")), hidden).toBe(true);
    }
  });
  test("M10: thiếu tên vị trí: nói đúng nơi điền (màn Xem lại, không phải màn đọc tin)", () => {
    const out = exportBlockers({ ...reviewed(), role: "" }, sampleContact(), input(), "letter");
    expect(out.some((b) => b.includes("Xem lại") && b.includes("tên vị trí"))).toBe(true);
    expect(out.join(" ")).not.toContain("màn đọc tin");
  });
  test("thiếu họ tên hoặc chưa có liên hệ: chặn", () => {
    expect(exportBlockers(reviewed(), { ...sampleContact(), name: "  " }, input(), "letter").length).toBeGreaterThan(0);
    expect(exportBlockers(reviewed(), undefined, input(), "cv").length).toBeGreaterThan(0);
  });
  test("chưa có thư hoặc CV: chặn; đoạn thư trống: chặn", () => {
    expect(exportBlockers({ ...reviewed(), letter: null }, sampleContact(), input(), "letter").length).toBeGreaterThan(0);
    expect(exportBlockers({ ...reviewed(), cv: null }, sampleContact(), input(), "cv").length).toBeGreaterThan(0);
    const d = reviewed();
    d.letter!.paragraphs[2]!.text = "  ";
    expect(exportBlockers(d, sampleContact(), input(), "letter").length).toBeGreaterThan(0);
  });
});

describe("exportBlockers: kiểm đúng chữ sẽ được in (review I5, M3)", () => {
  const withText = (text: string) => {
    const l = letter();
    l.paragraphs[1] = { kind: "evidence", text, source: { from: "ai" } };
    return { ...draft(), letter: l, cv: sampleCv(), reviewedAt: 1 };
  };
  test("'1<ZWSP>2 %' in ra thành '12 %': số 12 không có nguồn thì chặn", () => {
    const d = withText("Ich habe den Umsatz um 1\u200b2 % gesteigert.");
    expect(exportBlockers(d, sampleContact(), { ...input(), draft: d }, "letter").some((b) => b.includes("12"))).toBe(true);
  });
  test("chữ số toàn chiều rộng '１２' cũng bị coi là 12", () => {
    const d = withText("Ich habe den Umsatz um １２ % gesteigert.");
    expect(exportBlockers(d, sampleContact(), { ...input(), draft: d }, "letter").some((b) => b.includes("12"))).toBe(true);
  });
  test("chữ sạch có số đã biết thì không chặn", () => {
    const d = withText("Ich habe 2 Mio. Nutzer betreut.");
    expect(exportBlockers(d, sampleContact(), { ...input(), draft: d }, "letter")).toEqual([]);
  });
});
