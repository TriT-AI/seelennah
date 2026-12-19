// Dựng thư và CV thành mô hình tài liệu KHÔNG phụ thuộc định dạng (PDF và DOCX cùng đọc mô hình này).
// Chữ cố định (lời chào, đầu mục, "bis"/"to", định dạng ngày) lấy từ WRITING[lang]. Mọi chuỗi đi vào tài liệu
// đều qua `cleanText`: chữ do AI hay tin tuyển dụng mang tới có thể chứa ký tự rộng 0, NBSP, ký tự đổi hướng chữ...
// Thuần logic: không đụng DOM, mạng hay React.
import type { Contact, CvEntry, Draft } from "./draft";
import { contactInAd } from "./truth";
import { WRITING, type WritingRules } from "./writing";

export type LetterDoc = {
  sender: string[]; returnLine: string; recipient: string[]; placeDate: string; subject: string; salutation: string;
  paragraphs: string[]; closing: string; name: string; title: string; langTag: string;
};
export type CvRow = { dates: string; title: string; org: string; lines: string[] };
export type CvDoc = {
  title: string; name: string; contact: string[]; headline: string | null;
  sections: { heading: string; rows: CvRow[] }[]; skillsHeading: string; skills: { label: string; text: string }[]; langTag: string;
};

const LANG_TAG = { de: "de-DE", en: "en-GB" } as const;

/**
 * Dọn chữ trước khi vào file: NFC (u + ¨ thành ü), bỏ ký tự rộng 0, gạch nối mềm, BOM, ký tự đổi hướng chữ (U+202E làm
 * chữ đảo ngược) và ký tự điều khiển (trừ xuống dòng), đổi mọi loại khoảng trắng lạ (NBSP...) thành khoảng trắng thường.
 * Phông không có glyph cho các ký tự này (ô vuông trong PDF) và XML 1.0 cấm một số trong chúng (DOCX hỏng).
 */
export const cleanText = (text: string): string =>
  text
    .normalize("NFC")
    .replace(/[   -   　]/g, " ")
    .replace(/[­͏؜᠎​-‏‪-‮⁠-⁩﻿]/g, "")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, (ch) => (ch === "\n" ? "\n" : ""));

const clean = (text: string) => cleanText(text).trim();
const compact = (parts: string[]) => parts.map(clean).filter((p) => p !== "");

export function formatPeriod(from: string, to: string, rules: WritingRules): string {
  const month = (value: string) => `${value.slice(5, 7)}/${value.slice(0, 4)}`;
  return `${month(from)} ${rules.labels.until} ${to === "now" ? rules.labels.present : month(to)}`;
}

export function formatDate(d: Date, rules: WritingRules): string {
  const day = d.getDate(), month = d.getMonth(), year = d.getFullYear();
  if (rules.date === "dd.mm.yyyy") return `${String(day).padStart(2, "0")}.${String(month + 1).padStart(2, "0")}.${year}`;
  return `${day} ${rules.months[month]} ${year}`;
}

const stripPrefix = (name: string, prefix: string) => (new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.?\\s+`).test(name) ? name.replace(new RegExp(`^${prefix}\\.?\\s+`), "") : null);

function salutation(rules: WritingRules, contactPerson: string | null, ad: string): { text: string; person: string | null } {
  const s = rules.salutation;
  // Tên không có trong tin (AI bịa) thì không dùng, kể cả cho dòng người nhận.
  if (contactPerson === null || !contactInAd(contactPerson, ad)) return { text: s.none, person: null };
  const person = clean(contactPerson);
  for (const [prefix, template] of [[s.femalePrefix, s.female], [s.malePrefix, s.male]] as const) {
    const rest = stripPrefix(person, prefix);
    if (rest === null) continue;
    // Mẫu có sẵn danh xưng ("Sehr geehrte Frau {name},") thì chỉ điền họ; mẫu không có ("Dear {name},") thì điền cả danh xưng.
    return { text: template.replace("{name}", template.includes(prefix) ? rest : person), person };
  }
  return { text: s.named.replace("{name}", person), person };
}

export function letterDoc(d: Draft, c: Contact, today: Date): LetterDoc {
  const rules = WRITING[d.lang];
  const role = clean(d.role || d.reading?.role || "");
  const subject = clean(rules.labels.subject.replace("{role}", role));
  const greeting = salutation(rules, d.letter?.contactPerson ?? null, `${d.ad}\n${d.extra}`);
  const city = clean(c.city).replace(/^\d{4,5}\s+/, "");
  const date = formatDate(today, rules);
  return {
    sender: compact([c.name, c.street, c.city, c.email, c.phone]),
    returnLine: compact([c.name, c.street, c.city]).join(", "),
    recipient: compact([d.company, greeting.person ?? ""]),
    placeDate: city === "" ? date : `${city}, ${date}`,
    subject,
    salutation: clean(greeting.text),
    paragraphs: (d.letter?.paragraphs ?? []).map((p) => cleanText(p.text).trim()),
    closing: clean(rules.labels.closing),
    name: clean(c.name),
    title: subject,
    langTag: LANG_TAG[d.lang],
  };
}

/** "now" đứng đầu, rồi `to` giảm dần, rồi `from` giảm dần. Thứ tự AI trả về không được tin. */
const newestFirst = (a: CvEntry, b: CvEntry) => {
  const key = (e: CvEntry) => (e.to === "now" ? "9999-99" : e.to);
  return key(b).localeCompare(key(a)) || b.from.localeCompare(a.from);
};

export function cvDoc(d: Draft, c: Contact): CvDoc {
  const rules = WRITING[d.lang];
  const rows = (entries: CvEntry[]): CvRow[] =>
    [...entries].sort(newestFirst).map((e) => ({
      dates: formatPeriod(e.from, e.to, rules),
      title: clean(e.title),
      org: compact([e.org, e.place]).join(", "),
      lines: e.items.map((item) => clean(item.text)).filter((line) => line !== ""),
    }));
  const sections = [
    { heading: rules.labels.experience, rows: rows(d.cv?.experience ?? []) },
    { heading: rules.labels.education, rows: rows(d.cv?.education ?? []) },
  ].filter((s) => s.rows.length > 0);
  return {
    title: clean(rules.labels.cvTitle),
    name: clean(c.name),
    contact: compact([c.street, c.city, c.email, c.phone]),
    headline: d.cv?.headline ? clean(d.cv.headline.text) || null : null,
    sections,
    skillsHeading: clean(rules.labels.skills),
    skills: (d.cv?.skills ?? []).map((s) => ({ label: clean(s.label), text: clean(s.text) })),
    langTag: LANG_TAG[d.lang],
  };
}

const SPECIAL: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss", Ä: "Ae", Ö: "Oe", Ü: "Ue", đ: "d", Đ: "D" };
const MAX_STEM = 80;

/**
 * Tên file chỉ có chữ ASCII, số và gạch dưới (dùng được với hệ thống nhận hồ sơ và email; không còn `/`, `\`, `..`).
 * Tên và tên công ty là chữ không đáng tin, nên chỉ chữ cái và số của chúng đi vào.
 */
export function fileName(kind: "letter" | "cv", rules: WritingRules, name: string, company: string, ext: "pdf" | "docx"): string {
  const slug = (text: string) =>
    text
      .replace(/[äöüßÄÖÜđĐ]/g, (ch) => SPECIAL[ch]!)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  const label = kind === "letter" ? rules.labels.letterFile : rules.labels.cvFile;
  const stem = [label, slug(name), slug(company)].filter((p) => p !== "").join("_").slice(0, MAX_STEM).replace(/_+$/, "");
  return `${stem}.${ext}`;
}
export { wrapText } from "./wrap";
