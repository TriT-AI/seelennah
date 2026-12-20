import { describe, expect, test } from "vitest";
import type { Letter } from "../../../src/jobs/draft";
import { cleanText, cvDoc, fileName, formatDate, formatPeriod, letterDoc, wrapText } from "../../../src/jobs/document";
import { WRITING } from "../../../src/jobs/writing";
import { sampleContact, sampleCv, sampleDraft, sampleLetter } from "./sample";

// Mối đe dọa: chữ không đáng tin (tin dán từ web, chữ AI) mang ký tự rộng 0, NBSP, gạch nối mềm, BOM, emoji, chữ ghép kiểu
// u + dấu ¨. Chúng không được làm PDF hiện ô vuông hay DOCX hỏng. Tên file cũng là chữ không đáng tin (đi vào hệ thống file).

const de = WRITING.de, en = WRITING.en;
const today = new Date(2026, 11, 18);
const draftWith = (letter: Partial<Letter> = {}, patch: object = {}) => ({ ...sampleDraft(), ad: "Ansprechpartnerin: Frau Müller und Herr Meier.", letter: { ...sampleLetter(), ...letter }, ...patch });

describe("formatPeriod / formatDate", () => {
  test("tiếng Đức: bis và heute", () => {
    expect(formatPeriod("2021-03", "2024-06", de)).toBe("03/2021 bis 06/2024");
    expect(formatPeriod("2021-03", "now", de)).toBe("03/2021 bis heute");
  });
  test("tiếng Anh: to và present", () => {
    expect(formatPeriod("2021-03", "2024-06", en)).toBe("03/2021 to 06/2024");
    expect(formatPeriod("2021-03", "now", en)).toBe("03/2021 to present");
  });
  test("không bao giờ có gạch", () => {
    for (const rules of [de, en]) for (const to of ["now", "2024-06"]) expect(formatPeriod("2021-03", to, rules)).not.toMatch(/[-–—]/);
  });
  test("ngày theo từng ngôn ngữ", () => {
    expect(formatDate(new Date(2026, 11, 18), de)).toBe("18.12.2026");
    expect(formatDate(new Date(2026, 0, 5), de)).toBe("05.01.2026");
    expect(formatDate(new Date(2026, 11, 18), en)).toBe("18 December 2026");
    expect(formatDate(new Date(2026, 0, 5), en)).toBe("5 January 2026");
  });
});

describe("letterDoc", () => {
  test("tiêu đề, lời chào, kết thư theo ngôn ngữ", () => {
    const doc = letterDoc(draftWith(), sampleContact(), today);
    expect(doc.subject).toBe("Bewerbung als Backend-Entwickler");
    expect(doc.title).toBe(doc.subject);
    expect(doc.salutation).toBe("Sehr geehrte Damen und Herren,");
    expect(doc.closing).toBe("Mit freundlichen Grüßen");
    expect(doc.name).toBe("Trương Thị Ánh");
    expect(doc.paragraphs).toHaveLength(4);
    expect(doc.langTag).toBe("de-DE");
  });
  test.each<[string, string | null, string]>([
    ["bà", "Frau Müller", "Sehr geehrte Frau Müller,"],
    ["ông", "Herr Meier", "Sehr geehrter Herr Meier,"],
    ["tên khác", "Dr. Müller", "Guten Tag Dr. Müller,"],
    ["không có", null, "Sehr geehrte Damen und Herren,"],
    ["tên không có trong tin (unknown_contact)", "Frau Schmidt", "Sehr geehrte Damen und Herren,"],
  ])("lời chào tiếng Đức, %s", (_n, contactPerson, expected) => {
    const doc = letterDoc(draftWith({ contactPerson }), sampleContact(), today);
    expect(doc.salutation).toBe(expected);
    expect(doc.recipient).toEqual(expected.startsWith("Sehr geehrte Damen") ? ["Beispiel GmbH"] : ["Beispiel GmbH", contactPerson!]);
  });
  test("tiếng Anh: Dear {name}, giữ nguyên cả tiền tố; không có người nhận thì Dear Hiring Team", () => {
    const base = { lang: "en" as const, ad: "Contact: Frau Müller" };
    expect(letterDoc(draftWith({ contactPerson: "Frau Müller" }, base), sampleContact(), today).salutation).toBe("Dear Frau Müller,");
    expect(letterDoc(draftWith({ contactPerson: null }, base), sampleContact(), today).salutation).toBe("Dear Hiring Team,");
    const doc = letterDoc(draftWith({ contactPerson: null }, base), sampleContact(), today);
    expect(doc.closing).toBe("Kind regards");
    expect(doc.subject).toBe("Application for Backend-Entwickler");
    expect(doc.placeDate).toBe("Berlin, 18 December 2026");
    expect(doc.langTag).toBe("en-GB");
  });
  test("ms/mr tiếng Anh nhận ra tiền tố", () => {
    const doc = letterDoc(draftWith({ contactPerson: "Ms Smith" }, { lang: "en", ad: "Ask Ms Smith" }), sampleContact(), today);
    expect(doc.salutation).toBe("Dear Ms Smith,");
  });
  test("placeDate bỏ mã bưu chính; thành phố trống thì chỉ còn ngày", () => {
    expect(letterDoc(draftWith(), sampleContact(), today).placeDate).toBe("Berlin, 18.12.2026");
    expect(letterDoc(draftWith(), { ...sampleContact(), city: "" }, today).placeDate).toBe("18.12.2026");
  });
  test("returnLine là họ tên, đường, thành phố cách nhau bằng dấu phẩy; sender có đủ dòng", () => {
    const doc = letterDoc(draftWith(), sampleContact(), today);
    expect(doc.returnLine).toBe("Trương Thị Ánh, Musterstraße 1, 10115 Berlin");
    expect(doc.sender).toEqual(["Trương Thị Ánh", "Musterstraße 1", "10115 Berlin", "anh@example.org", "+49 30 1234567"]);
    expect(letterDoc(draftWith(), { ...sampleContact(), email: "", phone: "" }, today).sender).toHaveLength(3);
  });
  test("mọi chuỗi đi qua cleanText: ký tự rộng 0 và NBSP của chữ AI bị dọn", () => {
    const paragraphs = sampleLetter().paragraphs.map((p, i) => (i === 0 ? { ...p, text: "Ihr Team​ baut­ ein über﻿ System" } : p));
    const doc = letterDoc(draftWith({ paragraphs }), { ...sampleContact(), name: "Ánh‮" }, today);
    expect(doc.paragraphs[0]).toBe("Ihr Team baut ein über System");
    expect(doc.name).toBe("Ánh");
  });
  test("letterDoc không ném lỗi khi chưa có thư (trả khung trống)", () => {
    expect(() => letterDoc({ ...sampleDraft(), letter: null }, sampleContact(), today)).not.toThrow();
  });
});

describe("cvDoc", () => {
  test("mục 'now' đứng đầu, rồi theo to giảm dần, rồi from giảm dần; thứ tự AI trả không được tin", () => {
    const cv = sampleCv();
    const [now, old] = cv.experience;
    const mk = (from: string, to: string, title: string) => ({ ...now!, from, to, title });
    cv.experience = [old!, mk("2015-01", "2016-01", "A"), mk("2015-06", "2016-01", "B"), mk("2020-01", "2020-06", "C"), now!];
    const doc = cvDoc({ ...sampleDraft(), cv }, sampleContact());
    const rows = doc.sections.find((s) => s.heading === "Berufserfahrung")!.rows;
    expect(rows.map((r) => r.title)).toEqual(["Backend-Entwickler", "Junior-Entwickler", "C", "B", "A"]);
    expect(rows[0]!.dates).toBe("03/2021 bis heute");
  });
  test("đầu mục theo ngôn ngữ; đầu mục rỗng thì bỏ", () => {
    const doc = cvDoc({ ...sampleDraft(), lang: "en" }, sampleContact());
    expect(doc.sections.map((s) => s.heading)).toEqual(["Experience", "Education"]);
    expect(doc.title).toBe("Curriculum Vitae");
    expect(doc.skills[0]).toEqual({ label: "Sprachen", text: "TypeScript, Go, SQL" });
    expect(doc.skillsHeading).toBe("Skills");
    const empty = cvDoc({ ...sampleDraft(), cv: { ...sampleCv(), education: [] } }, sampleContact());
    expect(empty.sections.map((s) => s.heading)).toEqual(["Berufserfahrung"]);
    expect(empty.langTag).toBe("de-DE");
  });
  test("mỗi câu thành tích là một dòng riêng, org kèm nơi, headline và liên hệ", () => {
    const doc = cvDoc({ ...sampleDraft() }, sampleContact());
    expect(doc.sections[0]!.rows[0]).toEqual({ dates: "03/2021 bis heute", title: "Backend-Entwickler", org: "Nordpay GmbH, Berlin", lines: ["Zahlungssystem für 2 Mio. Nutzer betrieben."] });
    expect(doc.headline).toBe("Backend-Entwickler mit Schwerpunkt Zahlungen.");
    expect(doc.contact).toEqual(["Musterstraße 1", "10115 Berlin", "anh@example.org", "+49 30 1234567"]);
    expect(doc.name).toBe("Trương Thị Ánh");
  });
});

describe("cleanText", () => {
  test("bỏ ký tự rộng 0, gạch nối mềm, BOM, điều khiển hướng chữ và điều khiển, giữ \\n", () => {
    expect(cleanText("a​b­c﻿d‮e\u0001f\u000bg\nh")).toBe("abcdefg\nh");
  });
  test("chuẩn hóa NFC và đổi NBSP thành khoảng trắng", () => {
    expect(cleanText("ü")).toBe("ü");
    expect(cleanText("a b c d")).toBe("a b c d");
  });
  test("giữ nguyên ä ö ü ß và tiếng Việt", () => {
    expect(cleanText("Grüße, Straße, Trương Thị Ánh, ạ ơ ư")).toBe("Grüße, Straße, Trương Thị Ánh, ạ ơ ư");
  });
});

describe("wrapText", () => {
  const measure = (s: string) => s.length;
  test("từ ghép dài không chỗ ngắt: mọi dòng không quá width và nối lại đúng bằng chuỗi gốc", () => {
    const word = "Donaudampfschifffahrtsgesellschaft";
    const lines = wrapText(word, 10, measure);
    expect(lines.every((l) => measure(l) <= 10)).toBe(true);
    expect(lines.join("")).toBe(word);
  });
  test("'ab cd ef' vừa một dòng", () => {
    expect(wrapText("ab cd ef", 10, measure)).toEqual(["ab cd ef"]);
  });
  test("ngắt ở khoảng trắng, không chữ nào mất, không dòng nào vượt width", () => {
    const text = "Ihr Team baut eine Zahlungsplattform und dazu gehört Donaudampfschifffahrtsgesellschaft sowie Ruhe";
    for (const width of [8, 12, 25]) {
      const lines = wrapText(text, width, measure);
      expect(lines.every((l) => measure(l) <= width)).toBe(true);
      expect(lines.join(" ").replaceAll(/\s+/g, "").length).toBe(text.replaceAll(/\s+/g, "").length);
    }
  });
  test("xuống dòng cứng được giữ; chuỗi rỗng cho một dòng rỗng", () => {
    expect(wrapText("a\nb", 10, measure)).toEqual(["a", "b"]);
    expect(wrapText("a\n\nb", 10, measure)).toEqual(["a", "", "b"]);
    expect(wrapText("", 10, measure)).toEqual([""]);
  });
  test("không cắt đôi cặp thay thế (emoji) khi bẻ từ dài", () => {
    const lines = wrapText("😀😀😀😀😀😀", 3, (s) => Array.from(s).length);
    expect(lines.join("")).toBe("😀😀😀😀😀😀");
    expect(lines.every((l) => !/[\ud800-\udbff]$/.test(l))).toBe(true);
  });
  test("URL dài không có khoảng trắng cũng được bẻ", () => {
    const url = "https://example.org/a/very/long/path/with/many/segments/index.html";
    const lines = wrapText(`Xem ${url}`, 20, measure);
    expect(lines.every((l) => l.length <= 20)).toBe(true);
    expect(lines.join("").replaceAll(" ", "")).toBe(`Xem${url}`);
  });
});

describe("fileName", () => {
  test("ví dụ của kế hoạch", () => {
    expect(fileName("letter", de, "Trương Thị Ánh", "Müller & Söhne GmbH", "pdf")).toBe("Anschreiben_Truong_Thi_Anh_Mueller_Soehne_GmbH.pdf");
    expect(fileName("cv", de, "Trương Thị Ánh", "Müller & Söhne GmbH", "docx")).toBe("Lebenslauf_Truong_Thi_Anh_Mueller_Soehne_GmbH.docx");
    expect(fileName("letter", en, "Anh", "Acme", "pdf")).toBe("Cover_letter_Anh_Acme.pdf");
  });
  test("đường dẫn lẻ không thoát ra ngoài: không còn / hay ..", () => {
    const out = fileName("letter", de, "../../etc", "a/b\\c..d", "pdf");
    expect(out).not.toMatch(/[\\/]|\.\./);
    expect(out).toMatch(/^[A-Za-z0-9_]+\.pdf$/);
  });
  test("tên rỗng: chỉ còn nhãn", () => {
    expect(fileName("letter", de, "", "", "pdf")).toBe("Anschreiben.pdf");
    expect(fileName("letter", de, "  ", "###", "docx")).toBe("Anschreiben.docx");
  });
  test("phần trước đuôi tối đa 80 ký tự, và chỉ có ký tự ASCII an toàn", () => {
    const out = fileName("cv", de, "ệ".repeat(200), "x".repeat(200), "pdf");
    expect(out.slice(0, -".pdf".length).length).toBeLessThanOrEqual(80);
    expect(out).toMatch(/^[A-Za-z0-9_]+\.pdf$/);
  });
});
