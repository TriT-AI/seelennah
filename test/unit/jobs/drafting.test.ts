import { readFileSync } from "node:fs";
import { describe, expect, test, vi } from "vitest";
import type { CvBody, Letter } from "../../../src/jobs/draft";
import { cvIssues, exportBlockers, letterIssues, MAX_REWRITES, writeCv, writeLetter } from "../../../src/jobs/drafting";
import { SKIPPED } from "../../../src/jobs/prompts";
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
const withDash = () => letter((t) => t.map((x, i) => (i === 0 ? x.replace("Genau dort", "Genau — dort") : x)));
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
  test("lần đầu có —, lần sau sạch: 2 lượt, kết quả sạch", async () => {
    const ask = fakeAsk([reply(withDash()), reply(letter())]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(2);
    expect(out!.calls).toBe(2);
    expect(out!.issues).toEqual([]);
  });
  test("lần viết lại nhận lời nhắn viết lại, không có CV", async () => {
    const ask = fakeAsk([reply(withDash()), reply(letter())]);
    await writeLetter(ask, input(), "warm");
    const second = JSON.stringify((ask.mock.calls as unknown as [unknown][])[1]![0]);
    expect(second).toContain("Problems");
    expect(second).not.toContain("Nordpay GmbH, Berlin, seit 03/2021");
  });
  test("luôn có —: đúng 3 lượt, trả bản cuối kèm lỗi", async () => {
    const ask = fakeAsk([reply(withDash())]);
    const out = await writeLetter(ask, input(), "warm");
    expect(ask).toHaveBeenCalledTimes(1 + MAX_REWRITES);
    expect(out!.calls).toBe(3);
    expect(out!.issues.map((i) => i.rule)).toContain("dash");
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
  test("bản viết lại tệ hơn (thêm lỗi chặn) thì giữ bản trước", async () => {
    const first = withDash();
    const worse = letter((t) => t.map((x, i) => (i === 0 ? x.replace("Genau dort", "Genau — dort") : i === 1 ? x.replace("Im folgenden Jahr", "Im folgenden Jahr, bei 99 Prozent,") : x)));
    const out = await writeLetter(fakeAsk([reply(first), reply(worse)]), input(), "warm");
    expect(out!.letter.paragraphs[1]!.text).not.toContain("99");
    expect(out!.issues.map((i) => i.rule)).toEqual(["dash"]);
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
      if (++n === 1) return reply(withDash());
      throw new Error("ai_busy");
    });
    const out = await writeLetter(ask, input(), "warm");
    expect(out!.issues.map((i) => i.rule)).toEqual(["dash"]);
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
  test("ba lần sai khuôn thì null", async () => {
    const ask = fakeAsk(["{}"]);
    expect(await writeCv(ask, input())).toBeNull();
    expect(ask).toHaveBeenCalledTimes(3);
  });
  test("cvIssues chạy độc lập trên CV đã lưu", () => {
    expect(cvIssues(sampleCv(), input()).filter((i) => i.rule !== "unsourced")).toEqual([]);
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
