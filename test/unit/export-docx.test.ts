import { strFromU8, unzipSync } from "fflate";
import { describe, expect, test } from "vitest";
import { cvDocx, letterDocx } from "../../src/client/export/docx";
import { escapeXml, xmlText } from "../../src/client/export/xml";
import { cvDoc, type CvDoc, letterDoc, type LetterDoc } from "../../src/jobs/document";
import { sampleContact, sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

// Mối đe dọa: DOCX là XML. Chữ không đáng tin (tin tuyển dụng, chữ AI) mà vào XML không thoát thì có thể đóng thẻ <w:t> rồi
// mở thẻ khác, ví dụ <w:fldSimple w:instr="INCLUDEPICTURE http://..."/>: Word sẽ tự tải ảnh từ ngoài khi mở file, tức là báo
// cho người lạ biết lúc bạn mở. Ký tự điều khiển XML 1.0 cấm thì làm Word báo file hỏng. File cũng không được có quan hệ
// trỏ ra ngoài, macro, trường (field) hay phần ghép (altChunk).

const today = new Date(2026, 11, 18);
const letter = (): LetterDoc => letterDoc({ ...sampleDraft(), letter: sampleLetter() }, sampleContact(), today);
const cv = (): CvDoc => cvDoc({ ...sampleDraft(), cv: sampleCv() }, sampleContact());
const parts = (bytes: Uint8Array) => Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, data]) => [name, strFromU8(data)]));
const ATTACK = `</w:t><w:fldSimple w:instr="INCLUDEPICTURE http://x"/> & "x"`;
const EXPECTED = ["[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels", "word/document.xml", "word/styles.xml", "docProps/core.xml", "docProps/app.xml"].sort();
const count = (text: string, tag: string) => (text.match(new RegExp(`<${tag}[ >/]`, "g")) ?? []).length;
const closes = (text: string, tag: string) => (text.match(new RegExp(`</${tag}>`, "g")) ?? []).length;

describe("xmlText / escapeXml", () => {
  test("thoát năm ký tự đặc biệt", () => {
    expect(escapeXml(`a & b < c > d " e '`)).toBe("a &amp; b &lt; c &gt; d &quot; e &apos;");
  });
  test("bỏ ký tự XML 1.0 cấm", () => {
    expect(xmlText("a\u0001b\u000bc")).toBe("abc");
    expect(xmlText("a\u0000b\u0008c\u000cd\u000ee\u001ff")).toBe("abcdef");
    expect(xmlText("a￾b￿c")).toBe("abc");
  });
  test("bỏ nửa cặp thay thế lẻ, giữ cặp đầy đủ", () => {
    expect(xmlText("a\uD800b")).toBe("ab");
    expect(xmlText("a\uDC00b")).toBe("ab");
    expect(xmlText("a😀b")).toBe("a😀b");
  });
  test("giữ tab, xuống dòng và chữ Đức, Việt", () => {
    expect(xmlText("ä ö ü ß Trương Thị Ánh")).toBe("ä ö ü ß Trương Thị Ánh");
    expect(xmlText("a\tb\nc\rd")).toBe("a\tb\nc\rd");
  });
  test("ký tự cấm nằm giữa thẻ không ghép lại thành thẻ", () => {
    expect(xmlText("<\u0001w:t>")).toBe("&lt;w:t&gt;");
  });
});

describe.each([
  ["thư", () => letterDocx(letter()), () => { const d = letter(); d.paragraphs[1] = ATTACK; d.subject = ATTACK; d.sender[0] = ATTACK; return letterDocx(d); }],
  ["CV", () => cvDocx(cv()), () => { const d = cv(); d.sections[0]!.rows[0]!.lines[0] = ATTACK; d.skills[0]!.text = ATTACK; d.name = ATTACK; return cvDocx(d); }],
])("%s DOCX", (_name, make, makeAttack) => {
  test("đúng các phần, không macro", () => {
    const p = parts(make());
    expect(Object.keys(p).sort()).toEqual(EXPECTED);
    expect(Object.keys(p).some((n) => /vba/i.test(n) || /\.bin$/i.test(n))).toBe(false);
    expect(p["[Content_Types].xml"]).not.toContain("macroEnabled");
  });

  test("không quan hệ ra ngoài, không phần ghép, không trường", () => {
    const p = parts(make());
    for (const [name, text] of Object.entries(p)) {
      if (name.endsWith(".rels")) expect(text, name).not.toContain("TargetMode");
      for (const word of ["altChunk", "w:fldSimple", "w:fldChar", "w:instrText", "w:hyperlink", "w:object", "w:pict", "w:drawing", "INCLUDEPICTURE"]) {
        expect(text, `${name} ${word}`).not.toContain(word);
      }
    }
  });

  test("chữ tấn công chỉ thành chữ đã thoát", () => {
    const p = parts(makeAttack());
    const document = p["word/document.xml"]!;
    expect(document).toContain("&lt;/w:t&gt;&lt;w:fldSimple");
    expect(count(document, "w:fldSimple")).toBe(0);
    // Chữ "INCLUDEPICTURE" còn đó nhưng chỉ là chữ: không có thẻ nào mang thuộc tính w:instr.
    for (const [name, text] of Object.entries(p)) expect(text, name).not.toMatch(/<[^>]*w:instr=/);
    expect(count(document, "w:p")).toBe(closes(document, "w:p"));
    expect(count(document, "w:r")).toBe(closes(document, "w:r"));
    expect(count(document, "w:t")).toBe(closes(document, "w:t"));
  });

  test("giữ nguyên từng byte UTF-8 của chữ Đức và Việt", () => {
    const p = parts(make());
    expect(p["word/document.xml"]).toContain("Trương Thị Ánh");
    expect(p["word/document.xml"]).toContain("Musterstraße");
  });

  test("siêu dữ liệu: tên và tiêu đề, không người sửa cuối, không id, không tên công cụ", () => {
    const p = parts(make());
    const core = p["docProps/core.xml"]!;
    expect(core).toContain("<dc:creator>Trương Thị Ánh</dc:creator>");
    expect(core).toMatch(/<dc:title>(Bewerbung als Backend-Entwickler|Lebenslauf)<\/dc:title>/);
    expect(core).not.toContain("lastModifiedBy");
    for (const [name, text] of Object.entries(p)) {
      expect(text, name).not.toContain("AAAAAAAAAAAAAAAAAAAAAA");
      expect(text, name).not.toMatch(/fflate|pdf-lib|seelennah/i);
    }
    expect(p["docProps/app.xml"]).not.toContain("<Application>");
  });

  test("trang A4, ngôn ngữ theo tài liệu, phông Arial 11 pt", () => {
    const p = parts(make());
    expect(p["word/document.xml"]).toContain('w:w="11906" w:h="16838"');
    expect(p["word/styles.xml"]).toContain('w:lang w:val="de-DE"');
    expect(p["word/styles.xml"]).toContain('w:ascii="Arial"');
    expect(p["word/styles.xml"]).toContain('w:sz w:val="22"');
  });

  test("không ghi giờ tạo vào gói zip (giờ cố định, kết quả lặp lại được)", () => {
    expect(Buffer.from(make()).equals(Buffer.from(make()))).toBe(true);
  });
});

describe("DOCX: bố cục", () => {
  test("thư: có đủ các khối theo thứ tự", () => {
    const text = parts(letterDocx(letter()))["word/document.xml"]!;
    const order = ["Beispiel GmbH", "Bewerbung als Backend-Entwickler", "Sehr geehrte Damen und Herren,", "Ihre Plattform", "Mit freundlichen Grüßen"].map((s) => text.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  test("CV: ngày và nội dung cách nhau bằng tab, thụt treo ở 2551 twip", () => {
    const text = parts(cvDocx(cv()))["word/document.xml"]!;
    expect(text).toContain('w:tab w:val="left" w:pos="2551"');
    expect(text).toContain('w:hanging="2551"');
    expect(text).toContain("03/2021 bis heute");
    expect(text).toContain("<w:tab/>");
  });
  test("CV: mỗi câu thành tích có dấu đầu dòng, thụt treo; tên nơi làm dính với câu đầu", () => {
    const text = parts(cvDocx(cv()))["word/document.xml"]!;
    expect(count(text, "w:p")).toBeGreaterThan(0);
    expect(text.split("•").length - 1).toBe(2); // CV mẫu có hai câu
    expect(text).toMatch(/w:hanging="227"[\s\S]*?•<\/w:t><\/w:r><w:r><w:tab\/><\/w:r>[\s\S]*?Zahlungssystem/);
    expect(text).toMatch(/<w:keepNext\/>(?:(?!<w:p>).)*Nordpay GmbH/);
  });
  test("xuống dòng cứng trong đoạn thành <w:br/>, không thành ký tự thô", () => {
    const d = letter();
    d.paragraphs[0] = "Zeile eins\nZeile zwei";
    const text = parts(letterDocx(d))["word/document.xml"]!;
    expect(text).toContain("Zeile eins</w:t><w:br/>");
    expect(text).not.toMatch(/Zeile eins\nZeile zwei/);
  });
});
