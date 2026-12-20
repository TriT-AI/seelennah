import { describe, expect, test } from "vitest";
import {
  checkCvTruth, checkLetterTruth, corpusOf, isBlocking, normalize, numbersIn, sourceOf, unknownNumbers, verifySource,
} from "../../../src/jobs/truth";
import { SKIPPED } from "../../../src/jobs/prompts";
import { sampleCv, sampleLetter } from "./sample";

// Mối đe dọa: AI bịa một con số ("tăng doanh thu 40 %"), một nơi làm, một năm, hay một người liên hệ.
// Nó còn TỰ KHAI rằng chữ đó lấy "từ CV". Lời khai của AI cũng không đáng tin: code phải kiểm lại.

const CV = [
  "Nordpay GmbH, Berlin, seit 03/2021: Backend-Entwickler.",
  "Ich habe ein Zahlungssystem für 2 Mio. Nutzer betrieben und den Umsatz um 30% gesteigert.",
  "Kleinwerk AG, Hamburg, 10/2018 bis 02/2021. TU Dresden, B.Sc. Informatik, 2014 bis 2018.",
].join("\n");
const QA = [
  { q: "Chuyện tự hào?", a: "Ich habe Ausfälle in einem Jahr auf null gebracht." },
  { q: "Điều không nhượng bộ?", a: "Ehrlichkeit im Team ist mir wichtig." },
  { q: "Mẫu giọng?", a: SKIPPED },
];
const AD = "Wir suchen Verstärkung für unser Team von 8 Leuten. Ansprechpartnerin: Frau Müller. Zahlungen verarbeiten.";
const corpus = () => corpusOf(CV, QA, AD, "Über uns: Gründung 1999.");

describe("corpusOf", () => {
  test("bỏ câu trả lời SKIPPED; tin cộng đoạn giới thiệu công ty", () => {
    const c = corpus();
    expect(c.answers).toEqual(["Ich habe Ausfälle in einem Jahr auf null gebracht.", "Ehrlichkeit im Team ist mir wichtig."]);
    expect(c.ad).toContain("Frau Müller");
    expect(c.ad).toContain("Gründung 1999");
    expect(c.cv).toBe(CV);
  });
});

test("normalize: NFC, chữ thường, gộp khoảng trắng, dấu nháy cong thành thẳng, bỏ ký tự rộng 0", () => {
  expect(normalize("  Zahlungssystem \n für​ „Nutzer“  ")).toBe('zahlungssystem für "nutzer"');
  expect(normalize("ü")).toBe("ü");
  expect(normalize("It’s ‚x‘")).toBe("it's 'x'");
});

describe("verifySource", () => {
  const c = corpus();
  test("giữ cv khi câu trích có trong CV, dù khác hoa thường và khoảng trắng", () => {
    expect(verifySource({ from: "cv", quote: "zahlungssystem  FÜR 2 mio. Nutzer" }, c)).toEqual({ from: "cv", quote: "zahlungssystem  FÜR 2 mio. Nutzer" });
  });
  test("đổi thành ai khi câu trích không có trong CV", () => {
    expect(verifySource({ from: "cv", quote: "Zahlungssystem für 5 Mio. Kunden" }, c)).toEqual({ from: "ai" });
  });
  test("câu trích quá ngắn (dưới 3 chữ) hoặc thiếu thì ai", () => {
    expect(verifySource({ from: "cv", quote: "und" }, c)).toEqual({ from: "ai" });
    expect(verifySource({ from: "cv", quote: "Backend-Entwickler" }, c)).toEqual({ from: "ai" });
    expect(verifySource({ from: "cv" }, c)).toEqual({ from: "ai" });
  });
  test("khai answer: giữ khi nằm trong một câu trả lời thật; câu chỉ nằm trong CV thì ai", () => {
    expect(verifySource({ from: "answer", quote: "Ehrlichkeit im Team" }, c).from).toBe("answer");
    expect(verifySource({ from: "answer", quote: "Zahlungssystem für 2 Mio." }, c)).toEqual({ from: "ai" });
  });
  test("câu hỏi và câu (bỏ qua) không phải nguồn: chỉ chữ người dùng trả lời mới là nguồn", () => {
    expect(verifySource({ from: "answer", quote: "Chuyện tự hào" }, c)).toEqual({ from: "ai" });
    expect(verifySource({ from: "answer", quote: `${SKIPPED} thêm gì đó` }, c)).toEqual({ from: "ai" });
  });
  test("ad: giữ khi câu có trong tin", () => {
    expect(verifySource({ from: "ad", quote: "Team von 8 Leuten" }, c).from).toBe("ad");
    expect(verifySource({ from: "ad", quote: "Team von 9 Leuten" }, c).from).toBe("ai");
  });
  test("AI khai user cũng bị đổi thành ai; ai giữ ai", () => {
    expect(verifySource({ from: "user", quote: "Zahlungssystem für 2 Mio." }, c)).toEqual({ from: "ai" });
    expect(verifySource({ from: "ai", quote: "x" }, c)).toEqual({ from: "ai" });
  });
});

describe("numbersIn / unknownNumbers", () => {
  test("numbersIn đổi mỗi số thành chuỗi chữ số", () => {
    expect(numbersIn("1.000 Nutzer, 2,5 Mio., 30 %, 24/7, 2021.")).toEqual(["1000", "25", "30", "24", "7", "2021"]);
  });
  test("số có trong nguồn thì không lạ (30 và 30%)", () => {
    expect(unknownNumbers("Umsatz um 30 % gesteigert, Team von 5", corpusOf("Umsatz +30%", [], "", ""))).toEqual(["5"]);
  });
  test("1.000 và 1000 là một số; 2,5 và 2.5 là một số", () => {
    expect(unknownNumbers("1.000 Nutzer", corpusOf("1000 users", [], "", ""))).toEqual([]);
    expect(unknownNumbers("2,5 Mio.", corpusOf("2.5 million", [], "", ""))).toEqual([]);
  });
  test("24/7 cần cả 24 và 7 có trong nguồn", () => {
    expect(unknownNumbers("Betrieb 24/7", corpusOf("24 Stunden", [], "", ""))).toEqual(["7"]);
    expect(unknownNumbers("Betrieb 24/7", corpusOf("24 Stunden an 7 Tagen", [], "", ""))).toEqual([]);
  });
  test("số lấy từ tin tuyển dụng, câu trả lời và CV đều tính là có nguồn", () => {
    expect(unknownNumbers("8 und 1999 und 2 und 40", corpus())).toEqual(["40"]);
  });
  test("số không dùng 'chứa chuỗi con': 5 không nằm trong 2015", () => {
    expect(unknownNumbers("5", corpusOf("seit 2015", [], "", ""))).toEqual(["5"]);
  });
});

describe("checkCvTruth", () => {
  test("CV mẫu khớp CV nguồn: không lỗi ngoài nguồn ai", () => {
    expect(checkCvTruth(sampleCv(), corpus()).filter((i) => i.rule !== "unsourced")).toEqual([]);
  });
  test("org không có trong CV là unknown_org; bỏ hậu tố GmbH vẫn khớp", () => {
    const cv = sampleCv();
    cv.experience[0]!.org = "Siemens";
    cv.experience[1]!.org = "Kleinwerk"; // CV viết "Kleinwerk AG"
    const issues = checkCvTruth(cv, corpus());
    expect(issues.filter((i) => i.rule === "unknown_org").map((i) => [i.field, i.text])).toEqual([["experience.0.org", "Siemens"]]);
  });
  test("M2: tên nơi chỉ trùng MỘT ĐOẠN của từ trong CV (Nord, pay, AG, Dresd) là unknown_org; tên đủ và tên bỏ hậu tố thì khớp", () => {
    const orgs = (names: string[]) => {
      const cv = sampleCv();
      names.forEach((name, i) => { cv.experience[i]!.org = name; });
      return checkCvTruth(cv, corpus()).filter((i) => i.rule === "unknown_org").map((i) => i.text);
    };
    expect(orgs(["Nord", "Kleinwerk AG"])).toEqual(["Nord"]);
    expect(orgs(["Nordpay GmbH", "Kleinwerk"])).toEqual([]);
    expect(orgs(["pay GmbH", "AG"])).toEqual(["pay GmbH", "AG"]);
    expect(orgs(["TU Dresd", "x"])).toEqual(["TU Dresd", "x"]);
  });
  test("Minor 2: số lạ trong chức danh, thành phố và nhãn kỹ năng (cũng được in) bị bắt, đúng field", () => {
    const cv = sampleCv();
    cv.experience[0]!.title = "Teamleitung (12 Personen)";
    cv.experience[0]!.place = "Berlin 77";
    cv.skills[0]!.label = "Top 99 Sprachen";
    const issues = checkCvTruth(cv, corpus()).filter((i) => i.rule === "unknown_number");
    expect(issues.map((i) => [i.field, i.text])).toEqual(expect.arrayContaining([["experience.0.title", "12"], ["experience.0.place", "77"], ["skills.0.label", "99"]]));
  });
  test("năm của from không có trong CV là unknown_year; tháng thì không kiểm", () => {
    const cv = sampleCv();
    cv.experience[1]!.from = "2018-05"; // tháng khác CV: không sao
    cv.experience[0]!.from = "2019-03";
    const issues = checkCvTruth(cv, corpus()).filter((i) => i.rule === "unknown_year");
    expect(issues.map((i) => [i.field, i.text])).toEqual([["experience.0.from", "2019"]]);
  });
  test("số lạ trong câu thành tích thì unknown_number, đúng field và position; số trong tin KHÔNG làm CV hợp lệ", () => {
    const cv = sampleCv();
    cv.experience[0]!.items[0]!.text = "Team von 8 geführt, Umsatz um 40 % gesteigert.";
    const issues = checkCvTruth(cv, corpus()).filter((i) => i.rule === "unknown_number");
    const text = cv.experience[0]!.items[0]!.text;
    expect(issues.map((i) => [i.field, i.text, text.slice(i.position, i.position + i.text.length)])).toEqual([
      ["experience.0.items.0", "8", "8"], ["experience.0.items.0", "40", "40"],
    ]);
  });
  test("nguồn ai thì unsourced", () => {
    const cv = sampleCv();
    cv.skills[0]!.source = { from: "ai" };
    expect(checkCvTruth(cv, corpus()).map((i) => [i.rule, i.field])).toContainEqual(["unsourced", "skills.0.text"]);
  });
});

describe("checkLetterTruth", () => {
  test("contactPerson không có trong tin là unknown_contact; có thì không", () => {
    const letter = sampleLetter();
    letter.contactPerson = "Frau Schmidt";
    expect(checkLetterTruth(letter, corpus()).filter((i) => i.rule === "unknown_contact").map((i) => i.field)).toEqual(["contactPerson"]);
    letter.contactPerson = "Frau Müller";
    expect(checkLetterTruth(letter, corpus()).filter((i) => i.rule === "unknown_contact")).toEqual([]);
    letter.contactPerson = "Dr. Müller";
    expect(checkLetterTruth(letter, corpus()).filter((i) => i.rule === "unknown_contact")).toEqual([]);
  });
  test("đoạn có nguồn ai là unsourced (không chặn)", () => {
    const issues = checkLetterTruth(sampleLetter(), corpus());
    expect(issues.filter((i) => i.rule === "unsourced").map((i) => i.field)).toEqual(["paragraphs.3"]);
  });
  test("số lạ trong đoạn là unknown_number, năm lạ là unknown_year, đúng field và position", () => {
    const letter = sampleLetter();
    letter.paragraphs[1]!.text = "Seit 2015 steigerte ich den Umsatz um 40 % bei 2 Mio. Nutzern.";
    const issues = checkLetterTruth(letter, corpus()).filter((i) => i.rule.startsWith("unknown"));
    expect(issues.map((i) => [i.rule, i.field, i.text])).toEqual([["unknown_year", "paragraphs.1", "2015"], ["unknown_number", "paragraphs.1", "40"]]);
    for (const i of issues) expect(letter.paragraphs[1]!.text.slice(i.position, i.position + i.text.length)).toBe(i.text);
  });
});

describe("isBlocking", () => {
  const issue = (rule: "unknown_number" | "unknown_year" | "unknown_org" | "unsourced" | "dash" | "unknown_contact") => ({ rule, field: "paragraphs.0", position: 0, text: "x" });
  test.each(["unknown_number", "unknown_year", "unknown_org"] as const)("%s chặn khi nguồn là ai hay cv", (rule) => {
    expect(isBlocking(issue(rule), { from: "ai" })).toBe(true);
    expect(isBlocking(issue(rule), { from: "cv" })).toBe(true);
  });
  test("không chặn khi người dùng tự sửa (nguồn user)", () => {
    expect(isBlocking(issue("unknown_number"), { from: "user" })).toBe(false);
  });
  test("unsourced, unknown_contact và luật văn phong không bao giờ chặn", () => {
    for (const rule of ["unsourced", "unknown_contact", "dash"] as const) expect(isBlocking(issue(rule), { from: "ai" })).toBe(false);
  });
});

test("sourceOf trỏ field về đúng nguồn", () => {
  const letter = sampleLetter(), cv = sampleCv();
  expect(sourceOf("paragraphs.1", letter, cv)).toBe(letter.paragraphs[1]!.source);
  expect(sourceOf("experience.0.items.0", letter, cv)).toBe(cv.experience[0]!.items[0]!.source);
  expect(sourceOf("experience.0.org", letter, cv)).toBe(cv.experience[0]!.source);
  expect(sourceOf("skills.0.text", letter, cv)).toBe(cv.skills[0]!.source);
  expect(sourceOf("headline", letter, cv)).toBe(cv.headline!.source);
  expect(sourceOf("contactPerson", letter, cv)).toBeNull();
  expect(sourceOf("paragraphs.9", letter, cv)).toBeNull();
});

describe("năm trong ngày kiểu Đức (MM.YYYY)", () => {
  // Lỗi do review tìm ra: "03.2020" thành "032020" nên năm 2020 không bao giờ "đã biết", và mọi năm của CV đó bị chặn xuất.
  const german = corpusOf("Entwickler bei Foo GmbH 03.2020 - 05.2022", [], "", "");
  test("CV viết 03.2020 - 05.2022: các năm 2020 và 2022 là năm đã biết", () => {
    const cv = sampleCv();
    cv.experience = [{ from: "2020-03", to: "2022-05", title: "Entwickler", org: "Foo GmbH", place: "", items: [{ text: "Seit 2020 bei Foo.", source: { from: "ai" } }], source: { from: "ai" } }];
    cv.education = [];
    cv.headline = null;
    cv.skills = [];
    expect(checkCvTruth(cv, german).filter((i) => i.rule === "unknown_year")).toEqual([]);
  });
  test("năm không có trong CV vẫn bị bắt, và 2.000.000 không biến 2 thành số đã biết", () => {
    expect(unknownNumbers("Seit 2019.", german)).toEqual(["2019"]);
    expect(unknownNumbers("Wir haben 2 Kunden.", corpusOf("2.000.000 Nutzer", [], "", ""))).toEqual(["2"]);
  });
  test("numbersIn giữ dạng ghép như cũ", () => {
    expect(numbersIn("03.2020")).toEqual(["032020"]);
  });
});
