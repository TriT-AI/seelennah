import { describe, expect, test } from "vitest";
import { fitGaps } from "../../../src/jobs/fit";
import type { LeanProfile } from "../../../src/jobs/profile";

// Mối đe dọa: (1) báo sót, người dùng tốn công và tiền AI cho một job chắc bị loại; (2) báo nhầm nhiều, người dùng quen tay bỏ qua;
// (3) tin là chữ của người lạ: không được làm treo máy hay chèn chữ lạ dài vào cảnh báo.
const me = (de?: LeanProfile["languages"]["de"], en: LeanProfile["languages"]["en"] = "B2", seniority: LeanProfile["seniority"] = "mid") =>
  ({ languages: { ...(de && { de }), en }, seniority });
const kinds = (ad: string, p = me("A1")) => fitGaps(ad, p).map((g) => (g.kind === "language" ? `${g.lang}:${g.need}` : `years:${g.years}`));

describe("fitGaps: ngôn ngữ", () => {
  test.each([
    ["Native-level or near-native German language skills, with the ability to confidently engage German-speaking customers.", "de:C2"],
    ["Verhandlungssichere Deutschkenntnisse in Wort und Schrift", "de:C1"],
    ["Fließend Deutsch und gutes Englisch", "de:C1"],
    ["Sehr gute Deutsch- und Englischkenntnisse", "de:C1"],
    ["Deutsch mindestens B2", "de:B2"],
    ["German (C1) and English (B2)", "de:C1"],
    ["C1 German and B2 English", "de:C1"],
    ["You are fluent in German and English", "de:C1"],
    ["Gute Deutschkenntnisse", "de:B2"],
    ["Muttersprache Deutsch", "de:C2"],
    ["Deutsch B1-B2", "de:B1"],
    ["Fluent German required, French is a plus", "de:C1"],
  ])("%j", (ad, need) => expect(kinds(ad)).toEqual([need]));

  test.each([
    "Deutschkenntnisse von Vorteil, sehr gutes Englisch",
    "Fluent English, German is a plus",
    "German C1 is nice to have",
    "German, ideally C1",
    "No German required. Good English.",
    "Fluent German is not required",
    "Cloud-native platform for a German company",
    "Fluent English and good knowledge of the German market",
    "Wir sind ein deutsches Unternehmen mit sehr guten Kunden",
    "Basic German (A1)",
  ])("không báo: %j", (ad) => expect(kinds(ad)).toEqual([]));

  test("trình độ đủ thì không báo; mức ghi bằng chữ lệch một bậc thì cũng không (chữ 'fließend' không phải thước đo)", () => {
    expect(kinds("Deutsch B2", me("B2"))).toEqual([]);
    expect(kinds("Fließend Deutsch", me("B2"))).toEqual([]);
    expect(kinds("Fließend Deutsch", me("B1"))).toEqual(["de:C1"]);
    expect(kinds("Deutsch C1", me("B2"))).toEqual(["de:C1"]);
    expect(kinds("Native German", me("native"))).toEqual([]);
  });
  test("hồ sơ chưa ghi trình độ: vẫn báo, have là null", () => expect(fitGaps("Deutsch C1", me())[0]).toMatchObject({ need: "C1", have: null }));
  test("tiếng Anh cũng kiểm", () => expect(kinds("Fluent English", me("C1", "A2"))).toEqual(["en:C1"]));
  test("nhiều chỗ nhắc thì lấy mức cao nhất, một cảnh báo mỗi tiếng", () => expect(kinds("Deutsch B1.\nDeutsch C1")).toEqual(["de:C1"]));
});

describe("fitGaps: số năm", () => {
  test.each([
    ["5+ years of experience in consulting", "years:5"],
    ["Mindestens 5 Jahre Berufserfahrung", "years:5"],
    ["5-7 years of professional experience", "years:5"],
    ["mehrjährige Erfahrung, 6 Jahre einschlägige Erfahrung", "years:6"],
  ])("%j", (ad, need) => expect(kinds(ad)).toEqual([need]));
  test.each(["3 years of experience", "With 10 years of experience we build software", "Wir haben 8 Jahre Erfahrung", "5 years of experience is a plus", "Seit 5 Jahren am Markt"])("không báo: %j", (ad) => expect(kinds(ad)).toEqual([]));
  test("junior báo từ 3 năm; senior và lead không báo", () => {
    expect(kinds("3 years of experience", me("A1", "B2", "junior"))).toEqual(["years:3"]);
    expect(kinds("8 years of experience", me("A1", "B2", "senior"))).toEqual([]);
  });
});

test("câu trích là một dòng ngắn của chính tin; tin độc hại dài không làm treo máy", () => {
  const [gap] = fitGaps(`Intro.\n${"x".repeat(400)} German C1 ${"y".repeat(400)}`, me("A1"));
  expect(gap!.quote.length).toBeLessThanOrEqual(161);
  expect(gap!.quote).toContain("German C1");
  const started = performance.now();
  fitGaps("German native ".repeat(700), me("A1"));
  fitGaps("5 5 5 years ".repeat(800), me("A1"));
  fitGaps(" ".repeat(9000) + "German", me("A1"));
  expect(performance.now() - started).toBeLessThan(500);
});
