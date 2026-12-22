// Dựng DOCX TRÊN MÁY: WordprocessingML tự viết + fflate (chỉ dùng `zipSync`, không giải nén file lạ).
//
// Mối đe dọa chính: chữ không đáng tin thành cú pháp XML, ví dụ `</w:t><w:fldSimple w:instr="INCLUDEPICTURE http://...">`,
// khiến Word tự tải ảnh từ ngoài khi mở file (báo cho người lạ biết lúc bạn mở). Phòng bằng cách:
//   1. MỌI chữ của người dùng/AI chỉ đi vào XML qua `xmlText` (xml.ts). Khung XML là chuỗi cố định trong file này.
//   2. File không có quan hệ ngoài (TargetMode), macro, trường (field), hyperlink, ảnh hay phần ghép: không có chỗ nào để
//      Word chạy hay tải thứ gì.
//   3. Siêu dữ liệu chỉ có tiêu đề và tên. Không tên công cụ, không id, không người sửa cuối, không giờ.
// Bản DOCX là bản để SỬA; bản đặt đúng từng milimét theo DIN 5008 là PDF. Khoảng cách dùng w:spacing, không dùng khung (frame).
import { strToU8, type ZippableFile, zipSync } from "fflate";
import type { CvDoc, LetterDoc } from "../../jobs/document";
import { escapeXml, xmlText } from "./xml";

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const TAB = 2551; // 45 mm
const BULLET = 227; // 4 mm: dấu đầu dòng rồi chữ thụt vào
const PT = (n: number) => n * 20; // pt sang twip

type Run = { text: string; bold?: boolean; size?: number } | "tab";
type Para = { runs: Run[]; align?: "right"; before?: number; after?: number; hang?: boolean; indent?: boolean; bullet?: boolean; keep?: boolean };

/** Một đoạn chữ. `\n` thành <w:br/>; mọi chữ qua xmlText. */
function run(r: Run): string {
  if (r === "tab") return "<w:r><w:tab/></w:r>";
  const props = `${r.bold ? "<w:b/>" : ""}${r.size ? `<w:sz w:val="${r.size * 2}"/>` : ""}`;
  const pieces = r.text.split("\n").map((line) => `<w:t xml:space="preserve">${xmlText(line)}</w:t>`);
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${pieces.join("<w:br/>")}</w:r>`;
}

function para(p: Para): string {
  const spacing = `<w:spacing w:before="${PT(p.before ?? 0)}" w:after="${PT(p.after ?? 0)}"/>`;
  const stop = p.hang ? TAB : p.bullet ? TAB + BULLET : null;
  const tabs = stop === null ? "" : `<w:tabs><w:tab w:val="left" w:pos="${stop}"/></w:tabs>`;
  const ind = p.hang ? `<w:ind w:left="${TAB}" w:hanging="${TAB}"/>` : p.bullet ? `<w:ind w:left="${TAB + BULLET}" w:hanging="${BULLET}"/>` : p.indent ? `<w:ind w:left="${TAB}"/>` : "";
  const jc = p.align ? `<w:jc w:val="${p.align}"/>` : "";
  const keep = p.keep ? "<w:keepNext/>" : "";
  return `<w:p><w:pPr>${keep}${tabs}${spacing}${ind}${jc}</w:pPr>${p.runs.map(run).join("")}</w:p>`;
}

const SECTION = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1417" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>';
const documentXml = (paras: Para[]) => `${HEAD}<w:document ${NS}><w:body>${paras.map(para).join("")}${SECTION}</w:body></w:document>`;

const stylesXml = (langTag: string) =>
  `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="${escapeXml(langTag)}" w:eastAsia="${escapeXml(langTag)}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;

const CONTENT_TYPES = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`;
const ROOT_RELS = `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`;
// Quan hệ duy nhất của document.xml là tới styles.xml, cùng gói (không có TargetMode="External").
const DOC_RELS = `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
const APP = `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"></Properties>`;
const core = (title: string, author: string) =>
  `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xmlText(title)}</dc:title><dc:creator>${xmlText(author)}</dc:creator></cp:coreProperties>`;

// Giờ cố định (1980-01-01, mốc nhỏ nhất của zip): header zip không để lộ lúc bạn tạo file, và hai lần tạo cho cùng byte.
const MTIME = new Date(1980, 0, 1, 0, 0, 0);
function pack(body: string, title: string, author: string, langTag: string): Uint8Array {
  const file = (text: string): ZippableFile => [strToU8(text), { level: 6, mtime: MTIME }];
  return zipSync({
    "[Content_Types].xml": file(CONTENT_TYPES),
    "_rels/.rels": file(ROOT_RELS),
    "word/_rels/document.xml.rels": file(DOC_RELS),
    "word/document.xml": file(body),
    "word/styles.xml": file(stylesXml(langTag)),
    "docProps/core.xml": file(core(title, author)),
    "docProps/app.xml": file(APP),
  });
}

export function letterDocx(doc: LetterDoc): Uint8Array {
  const paras: Para[] = [
    ...doc.sender.map((text, i): Para => ({ runs: [{ text, bold: i === 0, size: 10 }], align: "right" })),
    { runs: [{ text: doc.returnLine, size: 8 }], before: 24 },
    ...doc.recipient.map((text, i): Para => ({ runs: [{ text }], before: i === 0 ? 6 : 0 })),
    { runs: [{ text: doc.placeDate }], align: "right", before: 12, after: 24 },
    { runs: [{ text: doc.subject, bold: true }], after: 11 },
    { runs: [{ text: doc.salutation }], after: 11 },
    ...doc.paragraphs.map((text): Para => ({ runs: [{ text }], after: 11 })),
    { runs: [{ text: doc.closing }], after: 33 },
    { runs: [{ text: doc.name }] },
  ];
  return pack(documentXml(paras), doc.title, doc.name, doc.langTag);
}

export function cvDocx(doc: CvDoc): Uint8Array {
  const paras: Para[] = [
    { runs: [{ text: doc.name, bold: true, size: 16 }], after: 4 },
    ...doc.contact.map((text): Para => ({ runs: [{ text, size: 10 }] })),
    ...(doc.headline ? [{ runs: [{ text: doc.headline }], before: 10 } satisfies Para] : []),
  ];
  for (const section of doc.sections) {
    paras.push({ runs: [{ text: section.heading, bold: true, size: 12 }], before: 14, after: 6, keep: true });
    for (const row of section.rows) {
      paras.push({ runs: [{ text: row.dates }, "tab", { text: row.title, bold: true }], hang: true, before: 6, keep: true });
      if (row.org !== "") paras.push({ runs: [{ text: row.org }], indent: true, keep: row.lines.length > 0 });
      row.lines.forEach((text, i) => paras.push({ runs: [{ text: "•" }, "tab", { text }], bullet: true, before: i === 0 ? 4 : 2 }));
    }
  }
  if (doc.skills.length > 0) {
    paras.push({ runs: [{ text: doc.skillsHeading, bold: true, size: 12 }], before: 14, after: 6, keep: true });
    for (const skill of doc.skills) paras.push({ runs: [{ text: skill.label, bold: true }, "tab", { text: skill.text }], hang: true, before: 2 });
  }
  return pack(documentXml(paras), doc.title, doc.name, doc.langTag);
}
