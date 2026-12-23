import { readFileSync } from "node:fs";
import { PDFDocument, PDFPage } from "pdf-lib";
import { afterEach, describe, expect, test, vi } from "vitest";
import { cvDoc, type CvDoc, letterDoc, type LetterDoc } from "../../src/jobs/document";
import { cvPdf, letterPdf, missingChars } from "../../src/client/export/pdf";
import { sampleContact, sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

// Mối đe dọa: (1) chữ của AI hay của tin tuyển dụng thành cú pháp PDF, ví dụ ") Tj /OpenAction << /S /JavaScript ...";
// (2) file mang siêu dữ liệu lộ thông tin (tên công cụ, id, token); (3) phông thiếu chữ nên in ô vuông mà không báo;
// (4) thư tràn trang mà không ai thấy. pdf-lib vẽ chữ thành mã glyph của phông, nên (1) không xảy ra: test này giữ nguyên điều đó.

const FONTS = {
  regular: new Uint8Array(readFileSync("src/client/fonts/Arimo-Regular.ttf")),
  bold: new Uint8Array(readFileSync("src/client/fonts/Arimo-Bold.ttf")),
};
const today = new Date(2026, 11, 18);
const letter = (): LetterDoc => letterDoc({ ...sampleDraft(), letter: sampleLetter() }, sampleContact(), today);
const cv = (): CvDoc => cvDoc({ ...sampleDraft(), cv: sampleCv() }, sampleContact());
const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString("latin1");
const INJECTION = `) Tj /OpenAction << /S /JavaScript /JS (app.alert(1)) >> (`;
const FORBIDDEN = ["/JavaScript", "/JS", "/OpenAction", "/AA", "/Launch", "/URI", "/EmbeddedFile", "/AcroForm", "/XFA"];

afterEach(() => vi.restoreAllMocks());

describe("letterPdf", () => {
  test("PDF hợp lệ, một trang A4, siêu dữ liệu chỉ có tiêu đề và tên", async () => {
    const bytes = await letterPdf(letter(), FONTS);
    expect(latin1(bytes).startsWith("%PDF-")).toBe(true);
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(pdf.getPageCount()).toBe(1);
    const { width, height } = pdf.getPage(0).getSize();
    expect(Math.abs(width - 595.28)).toBeLessThan(0.01);
    expect(Math.abs(height - 841.89)).toBeLessThan(0.01);
    expect(pdf.getTitle()).toBe("Bewerbung als Backend-Entwickler");
    expect(pdf.getAuthor()).toBe("Trương Thị Ánh");
    expect(pdf.getProducer() ?? "").toBe("");
    expect(pdf.getCreator() ?? "").toBe("");
    expect(pdf.getSubject() ?? "").toBe("");
    expect(pdf.getKeywords() ?? "").toBe("");
    const raw = latin1(bytes);
    expect(raw).not.toContain("pdf-lib");
    expect(raw).not.toContain("AAAAAAAAAAAAAAAAAAAAAA"); // id bản soạn
  });

  test("chữ độc hại chỉ thành mã glyph: không có hành động, JavaScript, link, form hay file đính kèm", async () => {
    const doc = letter();
    doc.paragraphs[1] = INJECTION;
    doc.subject = INJECTION;
    const bytes = await letterPdf(doc, FONTS);
    // Lưu không dùng object stream: mọi từ khóa của PDF nằm ở dạng chữ, nếu có thì grep thấy.
    const reloaded = await PDFDocument.load(bytes);
    const plain = latin1(await reloaded.save({ useObjectStreams: false }));
    for (const word of FORBIDDEN) expect(plain, word).not.toContain(word);
    for (const word of FORBIDDEN) expect(latin1(bytes), word).not.toContain(word);
  });

  test("vẽ đúng từng chữ, giữ ä ö ü ß và dấu tiếng Việt", async () => {
    const spy = vi.spyOn(PDFPage.prototype, "drawText");
    const doc = letter();
    doc.sender[0] = "Trương Thị Ánh";
    doc.paragraphs[0] = "Die Straße in Köln ist schön.";
    await letterPdf(doc, FONTS);
    const drawn = spy.mock.calls.map((call) => call[0]);
    expect(drawn).toContain("Mit freundlichen Grüßen");
    expect(drawn).toContain("Trương Thị Ánh");
    expect(drawn.join(" ")).toContain("Straße");
  });

  test("thư quá dài: too_long, không cắt chữ", async () => {
    const doc = letter();
    doc.paragraphs = Array.from({ length: 4 }, () => "Wort ".repeat(180).trim());
    await expect(letterPdf(doc, FONTS)).rejects.toThrow("too_long");
  });

  test("rút gọn phông: thư mẫu dưới 150 KB", async () => {
    const bytes = await letterPdf(letter(), FONTS);
    expect(bytes.length).toBeLessThan(150_000);
  });

  test("ký tự phông không có thì từ chối, không in ô vuông", async () => {
    const doc = letter();
    doc.paragraphs[0] = "Hallo 😀";
    await expect(letterPdf(doc, FONTS)).rejects.toThrow("missing_chars");
  });
});

describe("cvPdf", () => {
  test("CV mẫu: một trang, tiêu đề và tên đúng", async () => {
    const bytes = await cvPdf(cv(), FONTS);
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe("Lebenslauf");
    expect(pdf.getAuthor()).toBe("Trương Thị Ánh");
    expect(pdf.getProducer() ?? "").toBe("");
  });

  test("chữ độc hại trong CV cũng chỉ thành glyph", async () => {
    const doc = cv();
    doc.sections[0]!.rows[0]!.lines[0] = INJECTION;
    doc.skills[0]!.text = INJECTION;
    const bytes = await cvPdf(doc, FONTS);
    const plain = latin1(await (await PDFDocument.load(bytes)).save({ useObjectStreams: false }));
    for (const word of FORBIDDEN) expect(plain, word).not.toContain(word);
  });

  test("CV 10 mục, mỗi mục 4 câu 240 ký tự: too_long (quá 2 trang)", async () => {
    const doc = cv();
    const line = "Wort ".repeat(48).trim();
    doc.sections = [{ heading: "Berufserfahrung", rows: Array.from({ length: 10 }, () => ({ dates: "01/2020 bis 01/2021", title: "Entwickler", org: "Firma, Berlin", lines: [line, line, line, line] })) }];
    await expect(cvPdf(doc, FONTS)).rejects.toThrow("too_long");
  });

  test("CV vừa hai trang thì xuất được và có đúng hai trang", async () => {
    const doc = cv();
    const line = "Wort ".repeat(20).trim();
    doc.sections = [{ heading: "Berufserfahrung", rows: Array.from({ length: 7 }, () => ({ dates: "01/2020 bis 01/2021", title: "Entwickler", org: "Firma, Berlin", lines: [line, line, line] })) }];
    const pdf = await PDFDocument.load(await cvPdf(doc, FONTS));
    expect(pdf.getPageCount()).toBeLessThanOrEqual(2);
    expect(pdf.getPageCount()).toBeGreaterThan(1);
  });
});

// Lỗi thấy ở file thật: "Education" nằm trơ cuối trang 1 còn mục của nó sang trang 2; câu thành tích dính liền tên công ty.
describe("cvPdf: bố cục đọc được", () => {
  type Drawn = { page: number; text: string; x: number; y: number };
  const draw = async (doc: CvDoc): Promise<Drawn[]> => {
    const spy = vi.spyOn(PDFPage.prototype, "drawText");
    const last = (await PDFDocument.load(await cvPdf(doc, FONTS))).getPageCount();
    spy.mockClear();
    await cvPdf(doc, FONTS);
    const pages: unknown[] = [];
    const out = spy.mock.calls.map(([text, o], i) => {
      const page = spy.mock.contexts[i];
      if (!pages.includes(page)) pages.push(page);
      return { page: pages.indexOf(page), text, x: o!.x! / (72 / 25.4), y: o!.y! / (72 / 25.4) };
    });
    const skip = pages.length - last; // vẽ lại ở cỡ nhỏ hơn: chỉ xét lần vẽ cuối
    return out.filter((d) => d.page >= skip);
  };
  const row = (n: number) => ({ dates: "01/2020 bis 01/2021", title: "Entwickler", org: "Firma, Berlin", lines: Array.from({ length: n }, () => "Wort ".repeat(30).trim()) });

  test("đầu mục luôn cùng trang với mục đầu tiên của nó, ở mọi độ đầy của trang 1", async () => {
    for (let n = 0; n <= 12; n++) {
      const doc = cv();
      doc.skills = [{ label: "Tools", text: "Wort ".repeat(60).trim() }];
      doc.sections = [{ heading: "Berufserfahrung", rows: [row(4), row(4), row(n % 5), row(Math.min(4, Math.floor(n / 3)))] }, { heading: "Ausbildung", rows: [{ ...row(4), title: "ERSTER" }] }];
      const drawn = await draw(doc);
      const page = (text: string) => drawn.find((d) => d.text === text)!.page;
      expect(page("Ausbildung"), `n=${n}`).toBe(page("ERSTER"));
      expect(page("Kenntnisse"), `n=${n}`).toBe(page("Tools"));
      vi.restoreAllMocks();
    }
  }, 30_000); // dựng 13 file PDF: máy CI chậm từng mất hơn 5 giây

  test("CV hơi quá hai trang ở 10,5 pt thì thu về 10 pt thay vì báo quá dài", async () => {
    const doc = cv();
    Object.assign(doc, { skills: [], headline: null, contact: ["Berlin"], name: "Ánh" });
    doc.sections = [{ heading: "Berufserfahrung", rows: Array.from({ length: 10 }, () => row(2)) }];
    const spy = vi.spyOn(PDFPage.prototype, "drawText");
    expect((await PDFDocument.load(await cvPdf(doc, FONTS))).getPageCount()).toBe(2);
    expect(spy.mock.calls.at(-1)![1]!.size).toBe(10);
  });

  test("mỗi câu có dấu đầu dòng, chữ thụt vào, và cách tên công ty hơn một dòng thường", async () => {
    const doc = cv();
    doc.sections = [{ heading: "Berufserfahrung", rows: [row(2)] }];
    const drawn = await draw(doc);
    const bullets = drawn.filter((d) => d.text === "•");
    expect(bullets).toHaveLength(2);
    const org = drawn.find((d) => d.text === "Firma, Berlin")!, title = drawn.find((d) => d.text === "Entwickler")!;
    const first = drawn.find((d) => d.text.startsWith("Wort"))!;
    expect(first.y).toBeCloseTo(bullets[0]!.y);
    expect(first.x).toBeGreaterThan(bullets[0]!.x);
    expect(org.y - first.y).toBeGreaterThan(title.y - org.y);
  });
});

describe("missingChars", () => {
  test("chữ Việt, Đức và € đều có trong phông", async () => {
    expect(await missingChars(["Trương ạ ä ö ü ß €"], FONTS)).toEqual([]);
  });
  test("chữ ngoài phông được liệt kê, không lặp", async () => {
    expect(await missingChars(["𝔘 😀", "😀"], FONTS)).toEqual(["𝔘", "😀"]);
  });
});

describe("kiểm chứng bộ kiểm tra", () => {
  test("lưu không object stream thì từ khóa PDF hiện ra dạng chữ (nên grep ở trên không mù)", async () => {
    const plain = latin1(await (await PDFDocument.load(await letterPdf(letter(), FONTS))).save({ useObjectStreams: false }));
    expect(plain).toContain("/Type");
    expect(plain).toContain("/FontFile2");
  });
  test("phông ghim: đúng mã SHA-256 thì qua, sửa một byte thì không", async () => {
    const { checkFont, FONT_SHA256 } = await import("../../src/client/export/fonts");
    expect(await checkFont(FONTS.regular, FONT_SHA256.regular)).toBe(true);
    expect(await checkFont(FONTS.bold, FONT_SHA256.bold)).toBe(true);
    const bad = FONTS.regular.slice();
    bad[1000] = bad[1000]! ^ 1;
    expect(await checkFont(bad, FONT_SHA256.regular)).toBe(false);
    expect(await checkFont(FONTS.bold, FONT_SHA256.regular)).toBe(false);
  });
});

// M1: dòng người gửi (x 125), dòng cửa sổ (x 20), dòng gửi trả và dòng liên hệ của CV từng được vẽ KHÔNG ngắt dòng: địa chỉ
// 80 ký tự hay email 120 ký tự chạy ra ngoài mép giấy, bị cắt khi in mà không ai báo. Mỗi dòng phải nằm trong lề của nó.
describe("M1: không dòng nào chạy ra ngoài lề", () => {
  const MM = 72 / 25.4;
  const LONG = { name: "Nguyễn Thị Hồng Ánh Dương Quỳnh Trang", street: "Musterstraße Musterstraße Musterstraße 12", city: "10115 Berlin-Charlottenburg", email: `${"lange.adresse".repeat(4)}@beispiel.de`, phone: "" };
  const overflows = (spy: { mock: { calls: unknown[][] } }, rightMm: (xMm: number) => number) =>
    spy.mock.calls.flatMap(([text, options]: unknown[]) => {
      const o = options as { x: number; size: number; font: { widthOfTextAtSize: (s: string, n: number) => number } };
      const x = o.x / MM;
      return x + o.font.widthOfTextAtSize(text as string, o.size) / MM > rightMm(x) + 0.01 ? [`${x.toFixed(0)}: ${text}`] : [];
    });
  test("thư: người gửi ngắt dòng trong 65 mm bên phải; cửa sổ và dòng gửi trả không tràn quá 105 mm", async () => {
    const spy = vi.spyOn(PDFPage.prototype, "drawText");
    const doc = letterDoc({ ...sampleDraft(), company: "Beispiel Software und Beratung Gesellschaft mit beschränkter Haftung", letter: sampleLetter() }, LONG, today);
    await letterPdf(doc, FONTS);
    expect(overflows(spy, (x) => (Math.abs(x - 20) < 0.5 ? 105 : 190))).toEqual([]); // x 20 là cửa sổ và dòng gửi trả; còn lại tới lề phải 190
  });
  test("thư: người gửi dài tới mức không còn chỗ (quá 7 dòng sau khi ngắt): line_too_long, không in đè lên ngày", async () => {
    const doc = letter();
    doc.sender = Array.from({ length: 6 }, () => "Sehr lange Zeile ".repeat(8).trim());
    await expect(letterPdf(doc, FONTS)).rejects.toThrow("line_too_long");
  });
  test("CV: tên và dòng liên hệ ngắt dòng, không tràn quá 190 mm", async () => {
    const spy = vi.spyOn(PDFPage.prototype, "drawText");
    await cvPdf(cvDoc({ ...sampleDraft(), cv: sampleCv() }, LONG), FONTS);
    expect(overflows(spy, () => 190)).toEqual([]);
  });
});
