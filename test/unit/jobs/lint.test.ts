import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Issue, lintCv, lintLetter, type RuleId, sentences, wordCount } from "../../../src/jobs/lint";
import { WRITING } from "../../../src/jobs/writing";
import { sampleCv } from "./sample";

// Mối đe dọa: AI không làm theo lời dặn. Luật văn phong phải là CODE chạy sau mỗi lần AI viết, không phải một câu trong prompt.

const de = WRITING.de, en = WRITING.en;
const ofRule = (paragraphs: string[], rule: RuleId, rules = de): Issue[] => lintLetter(paragraphs, rules).filter((i) => i.rule === rule);
const words = (n: number) => Array.from({ length: n }, (_, i) => `wort${"abcdefghij"[i % 10]}`).join(" ") + ".";

describe("mỗi luật: một ca bắt được, một ca không báo nhầm", () => {
  test.each<[RuleId, string, number, string]>([
    ["dash", "Ich habe — ehrlich gesagt — viel gelernt.", 2, "E-Mail und Know-how gehören dazu."],
    ["dash", "In den Jahren 2021–2024 war ich dort.", 1, "In den Jahren 2021 bis 2024 war ich dort."],
    ["dash", "Das war gut - sehr gut.", 1, "Das war gut und sehr gut."],
    ["bullet", "Erfolge\n- Umsatz gesteigert", 1, "Version 1.5 läuft stabil."],
    ["bullet", "• Planung gemacht", 1, "Die Planung war gut."],
    ["bullet", "1. Erstens\n2) Zweitens", 2, "Im Jahr 2021 begann ich."],
    ["emoji", "Danke 🙂 für Ihre Zeit.", 1, "Danke für Ihre Zeit."],
    ["markup", "Das ist **wichtig** für mich.", 1, "Ich nutze C# und C++ täglich."],
    ["markup", "Das ist *wichtig* für mich.", 1, "Ich schreibe 3 * 4 = 12 auf."],
    ["markup", "## Überschrift\nText", 1, "Ich nutze die Sprache C# gern."],
    ["paren", "Ich bewerbe mich als Entwickler (m/w/d) bei Ihnen.", 1, "Ich bewerbe mich als Entwickler bei Ihnen."],
    ["colon_list", "Meine Stärken: Analyse, Planung und Umsetzung.", 1, "Wir treffen uns um 10:30 Uhr."],
    ["not_only", "Ich arbeite nicht nur schnell, sondern auch gründlich.", 1, "Ich arbeite nicht nur gern, aber ruhig."],
    ["cliche", "Ich bin leidenschaftliche Entwicklerin.", 1, "Mir gefällt die Dynamik im Team."],
    ["cliche", "Ich suche ein dynamischen Umfeld.", 1, "Ich suche ein ruhiges Umfeld."],
  ])("%s: %s", (rule, bad, expected, good) => {
    expect(ofRule([bad], rule)).toHaveLength(expected);
    expect(ofRule([good], rule)).toHaveLength(0);
  });

  test("cliche: bắt cả cụm mở đầu của spec, không phân biệt hoa thường", () => {
    expect(ofRule(["Hiermit bewerbe ich mich als Entwickler."], "cliche")).toHaveLength(1);
    expect(ofRule(["Ich bin ein TEAMFÄHIGER Mensch."], "cliche")).toHaveLength(1);
  });

  test("not_only tiếng Anh, và không báo khi chỉ có một nửa", () => {
    expect(ofRule(["I am not only fast but also careful."], "not_only", en)).toHaveLength(1);
    expect(ofRule(["I am not only fast."], "not_only", en)).toHaveLength(0);
    expect(ofRule(["but also careful."], "not_only", en)).toHaveLength(0);
  });

  test("tricolon: hai câu cùng mẫu 'A, B und C' thì đúng một lỗi, ở câu thứ hai; một câu thì không", () => {
    const one = "Ich plane, teste und liefere gern. Danach ruhe ich mich aus.";
    expect(ofRule([one], "tricolon")).toHaveLength(0);
    const two = "Ich plane, teste und liefere gern. Zuhause koche ich, lese und schlafe viel.";
    const issues = ofRule([two], "tricolon");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.position).toBeGreaterThan(two.indexOf("Zuhause") - 1);
  });

  test("tricolon: câu 'Wenn es brennt, rufe ich Anna und Tom an' một mình không bị báo", () => {
    expect(ofRule(["Wenn es brennt, rufe ich Anna und Tom an. Danach schreibe ich auf, was geschah."], "tricolon")).toHaveLength(0);
  });

  test("cliche tiếng Anh: leveraging, delved; nhưng thư tiếng Anh có chữ Đức thì không báo", () => {
    expect(ofRule(["I delved into logs, leveraging metrics."], "cliche", en)).toHaveLength(2);
    expect(ofRule(["I am passionate about it."], "cliche", en)).toHaveLength(1);
    expect(ofRule(["Ich bin leidenschaftlich."], "cliche", en)).toHaveLength(0); // luật đọc danh sách của đúng ngôn ngữ
    expect(ofRule(["I am passionate about it."], "cliche", de)).toHaveLength(0);
  });

  test("same_length: 12, 12, 13, 12 chữ thì báo ở câu thứ tư; 12, 12, 13, 20 thì không", () => {
    const parts = [words(12), words(12), words(13), words(12)];
    const same = parts.join(" ");
    const issues = ofRule([same], "same_length");
    expect(issues).toHaveLength(1);
    expect(same.slice(issues[0]!.position, issues[0]!.position + issues[0]!.text.length)).toBe(issues[0]!.text);
    expect(issues[0]!.position).toBe(parts[0]!.length + parts[1]!.length + parts[2]!.length + 3); // đầu câu thứ tư
    expect(ofRule([[words(12), words(12), words(13), words(20)].join(" ")], "same_length")).toHaveLength(0);
  });

  test("same_length tính qua ranh giới đoạn", () => {
    expect(ofRule([[words(12), words(12)].join(" "), [words(12), words(12)].join(" ")], "same_length")).toHaveLength(1);
  });

  test("length: 249 và 331 chữ có lỗi; 250 và 330 thì không", () => {
    const length = (n: number) => lintLetter([Array.from({ length: n }, (_, i) => (i % 9 === 8 ? "wort." : "wort")).join(" ")], de).filter((i) => i.rule === "length");
    expect(length(249)).toHaveLength(1);
    expect(length(331)).toHaveLength(1);
    expect(length(250)).toHaveLength(0);
    expect(length(330)).toHaveLength(0);
  });

  test("câu viết tắt không bị tách: 'z. B.' không kết thúc câu", () => {
    const text = "Ich nutze viele Sprachen, z. B. Go. " + words(5);
    expect(wordCount(text)).toBeGreaterThan(8);
    expect(ofRule([text], "same_length")).toHaveLength(0);
  });
});

test("mọi lỗi: text đúng bằng đoạn cắt từ position, kể cả khi ß và ü đứng trước", () => {
  const paragraphs = [
    "Größe und Übung — wichtig. Meine Stärken: Straße, Fuß und Maß. ⚠️ Danke 🙂",
    "• Erster Punkt (m/w/d) mit **Fett** und leidenschaftlicher Grüße. Nicht nur das, sondern auch dies.",
  ];
  const issues = lintLetter(paragraphs, de);
  expect(issues.length).toBeGreaterThanOrEqual(7);
  for (const issue of issues.filter((i) => i.rule !== "length")) {
    const [, index] = issue.field.split(".");
    const source = paragraphs[Number(index)]!;
    expect(issue.field).toMatch(/^paragraphs\.\d$/);
    expect(source.slice(issue.position, issue.position + issue.text.length)).toBe(issue.text);
    expect(issue.text.length).toBeGreaterThan(0);
  }
});

describe("thư mẫu viết tay (TẠM)", () => {
  // TẠM: chưa phải thư do người ứng tuyển thật viết. Hai thư này do người làm tự viết để thử "không báo nhầm".
  // Chủ dự án sẽ đưa thư thật (đã xóa tên) thay vào, và test này phải giữ nguyên xanh.
  test.each([["de", de], ["en", en]] as const)("%s: không có lỗi nào, kể cả độ dài", (lang, rules) => {
    const text = readFileSync(new URL(`./fixtures/letter-${lang}.txt`, import.meta.url), "utf8").trim();
    const issues = lintLetter(text.split(/\n\s*\n/), rules);
    expect(issues).toEqual([]);
    expect(wordCount(text)).toBeGreaterThanOrEqual(250);
    expect(wordCount(text)).toBeLessThanOrEqual(330);
  });
});

describe("lintCv", () => {
  const withText = (text: string) => {
    const cv = sampleCv();
    cv.experience[0]!.items[0]!.text = text;
    return cv;
  };
  test("'Umsatz um 20 % gesteigert.' không lỗi", () => {
    expect(lintCv(withText("Umsatz um 20 % gesteigert."), de)).toEqual([]);
    expect(lintCv(sampleCv(), de)).toEqual([]);
  });
  test("một câu có — thì lỗi với đúng field", () => {
    const issues = lintCv(withText("Umsatz — stark — gesteigert."), de);
    expect(issues.map((i) => [i.rule, i.field])).toEqual([["dash", "experience.0.items.0"], ["dash", "experience.0.items.0"]]);
  });
  test("câu 31 chữ thì cv_item_long, 30 chữ thì không", () => {
    expect(lintCv(withText(words(31)), de).map((i) => i.rule)).toEqual(["cv_item_long"]);
    expect(lintCv(withText(words(30)), de)).toEqual([]);
  });
  test("lỗi ở kỹ năng và tiêu đề có field riêng", () => {
    const cv = sampleCv();
    cv.skills[0]!.text = "• Go";
    cv.headline!.text = "Entwickler 🙂";
    expect(lintCv(cv, de).map((i) => [i.rule, i.field])).toEqual([["emoji", "headline"], ["bullet", "skills.0.text"]]);
    cv.education[0]!.items = [{ text: "Note — gut.", source: { from: "ai" } }];
    expect(lintCv(cv, de).some((i) => i.field === "education.0.items.0")).toBe(true);
  });
});

test("chữ khổng lồ không làm treo máy (không có regex lồng lượng từ)", () => {
  const nasty = [`${"(".repeat(5000)}${"*".repeat(5000)}${", a und ".repeat(2000)}${"_".repeat(5000)}${"- ".repeat(5000)}`];
  const start = performance.now();
  lintLetter(nasty, de);
  expect(performance.now() - start).toBeLessThan(500);
});

describe("sentences: chữ viết tắt nhiều mảnh", () => {
  // Lỗi do review tìm ra: "z. B." bị cắt thành hai câu ngay ở "z." vì lúc đó chưa thấy hết cụm.
  test("z. B. và u. a. không cắt câu", () => {
    expect(sentences("Ich arbeite z. B. mit Python und Java.", de.abbreviations).map((x) => x.text)).toEqual(["Ich arbeite z. B. mit Python und Java."]);
    expect(sentences("Wir nutzen u. a. Go. Danach SQL.", de.abbreviations).map((x) => x.text)).toEqual(["Wir nutzen u. a. Go.", "Danach SQL."]);
  });
  test("chữ cái dính liền không phải viết tắt: 'Prinz. B. ...' vẫn cắt", () => {
    expect(sentences("Das ist Prinz. B. kommt später.", de.abbreviations).length).toBeGreaterThanOrEqual(2);
  });
});
