// Kiểu dữ liệu của một bản soạn hồ sơ, mục lục bản soạn, thông tin liên hệ, và các hàm KIỂM KHUÔN.
// Mọi giá trị đọc từ server (hay từ máy khác của chính người dùng) hoặc từ AI là dữ liệu KHÔNG đáng tin dù đã mở được.
// Theo khuôn parseLeanProfile: trường lạ thì bỏ cả đối tượng (không âm thầm lọc), chuỗi có ký tự điều khiển thì từ chối,
// đếm ký tự theo code point, và đo trần byte của từng phần bằng jsonBytes.
// Thuần logic: không đụng DOM, mạng hay React.
import { cleanChars, isPlainObject, jsonBytes } from "./frame";
import { isLang, type Lang } from "./writing";

export type Warmth = "neutral" | "warm" | "personal";
export type SourceKind = "cv" | "answer" | "ad" | "ai" | "user";
export type Source = { from: SourceKind; quote?: string };
export type Hypothesis = { text: string; status: "open" | "confirmed" | "dropped"; byUser: boolean };
export type AdReading = { role: string; company: string; lang: Lang | "other"; must: string[]; culture: string[]; hypotheses: string[]; aiNotice: boolean };
export const PARAGRAPH_KINDS = ["problem", "evidence", "person", "close"] as const;
export type ParagraphKind = (typeof PARAGRAPH_KINDS)[number];
export type Paragraph = { kind: ParagraphKind; text: string; source: Source };
export type Letter = { warmth: Warmth; contactPerson: string | null; paragraphs: Paragraph[] };
export type CvItem = { text: string; source: Source };
/** `from` dạng YYYY-MM; `to` dạng YYYY-MM hoặc "now". */
export type CvEntry = { from: string; to: string; title: string; org: string; place: string; items: CvItem[]; source: Source };
export type CvBody = { headline: CvItem | null; experience: CvEntry[]; education: CvEntry[]; skills: { label: string; text: string; source: Source }[] };
export type Draft = {
  v: 1; id: string; market: "de"; lang: Lang; createdAt: number; updatedAt: number;
  ad: string; extra: string; role: string; company: string;
  reading: AdReading | null; hypotheses: Hypothesis[]; story: number | null; warmth: Warmth;
  letter: Letter | null; cv: CvBody | null; reviewedAt: number | null;
};
export type DraftIndex = { v: 1; items: { id: string; role: string; company: string; updatedAt: number }[] };
export type Contact = { name: string; street: string; city: string; email: string; phone: string };

// Server giữ nhiều nhất 32 ô mỗi người (9 ô cố định, kể cả tracker và written: 29 ô khi đủ 20 bản soạn) và 400.000 ký tự: 20 bản soạn vừa chỗ (xem docs/protocol.md).
export const MAX_DRAFTS = 20;
export const MAX_AD_BYTES = 9_000;
export const MAX_EXTRA_BYTES = 2_000;
export const MAX_HYPOTHESES = 5;
export const MAX_HYPOTHESIS = 300;
export const MAX_PARAGRAPH = 900;
export const MAX_QUOTE = 200;
export const MAX_EXPERIENCE = 10;
export const MAX_EDUCATION = 6;
export const MAX_ITEMS = 4;
export const MAX_ITEM_TEXT = 240;
export const MAX_SKILL_GROUPS = 6;
export const MAX_READING_BYTES = 3_000;
export const MAX_LETTER_BYTES = 5_000;
export const MAX_CV_BYTES = 9_000;
/**
 * Giả thuyết của bản soạn: 5 x 300 ký tự có dấu là 4.500 byte, nên cần trần riêng.
 * Các trần byte cộng lại (9.000 + 2.000 + 3.000 + 3.000 + 5.000 + 9.000 = 31.000) cộng phần còn lại dưới 1.000 byte
 * vẫn không vượt 32.000 byte của một ô khi mọi phần đều đầy.
 */
export const MAX_HYPOTHESES_BYTES = 3_000;
export const MAX_DRAFT_BYTES = 32_000;
export const DRAFT_ID = /^[\w-]{22}$/;

const MAX_LABEL = 80; // role, company, contactPerson
const MAX_STORY = 100;

// ---------- Cắt tỉa chữ người dùng dán vào ----------

/**
 * Chữ dán từ web hay mang tab, \r, ký tự điều khiển. Bản đã lưu không được chứa chúng (parse từ chối), nên làm sạch
 * TRƯỚC khi lưu: \r\n thành \n, tab thành khoảng trắng, các ký tự điều khiển khác bị bỏ, và `cleanChars` bỏ chữ vô hình, đổi
 * chữ số lạ sang 0-9. Bộ kiểm số liệu và `cleanText` lúc in nhờ vậy thấy cùng một chữ (review I5).
 */
export const tidy = (text: string): string =>
  cleanChars(text.replace(/\r\n?/g, "\n").replace(/\t/g, " "));

/** Cỡ một đoạn chữ trong ô, tính như JSON (byte UTF-8, xuống dòng thành `\\n`, bỏ hai dấu nháy). Dùng cho trần của tin và đoạn giới thiệu. */
export const textBytes = (text: string): number => jsonBytes(text) - 2;

// ---------- Công cụ kiểm khuôn ----------

const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const length = (text: string) => Array.from(text).length;

type StrOpts = { min?: number; newline?: boolean };
/** Chuỗi dài min..max ký tự (đếm code point), không ký tự điều khiển (trừ \n nếu cho phép). Không cắt khoảng trắng: bản lưu phải bằng đúng bản gốc. */
const str = (value: unknown, max: number, { min = 0, newline = false }: StrOpts = {}): string | null => {
  if (typeof value !== "string") return null;
  const size = length(value);
  if (size < min || size > max) return null;
  if (CONTROL.test(newline ? value.replaceAll("\n", "") : value)) return null;
  return value;
};

const uint = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null);

const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(value).every((key) => keys.includes(key)) && keys.every((key) => key in value);
/** Như onlyKeys nhưng cho phép thiếu các khóa tùy chọn. */
const allowedKeys = (value: Record<string, unknown>, required: readonly string[], optional: readonly string[] = []): boolean =>
  required.every((key) => key in value) && Object.keys(value).every((key) => required.includes(key) || optional.includes(key));

const SOURCE_KINDS: readonly string[] = ["cv", "answer", "ad", "ai", "user"];
const parseSource = (value: unknown, allowUser: boolean): Source | null => {
  if (!isPlainObject(value) || !allowedKeys(value, ["from"], ["quote"])) return null;
  const from = value.from;
  if (typeof from !== "string" || !SOURCE_KINDS.includes(from) || (from === "user" && !allowUser)) return null;
  if (value.quote === undefined) return { from: from as SourceKind };
  const quote = str(value.quote, MAX_QUOTE);
  return quote === null ? null : { from: from as SourceKind, quote };
};

const WARMTH: readonly string[] = ["neutral", "warm", "personal"];
const isWarmth = (value: unknown): value is Warmth => typeof value === "string" && WARMTH.includes(value);

/** Dãy chuỗi ngắn: tối đa `max` mục, mỗi mục 1..`each` ký tự. */
const strings = (value: unknown, max: number, each: number, min = 0): string[] | null => {
  if (!Array.isArray(value) || value.length > max || value.length < min) return null;
  const out: string[] = [];
  for (const item of value) {
    const text = str(item, each, { min: 1 });
    if (text === null) return null;
    out.push(text);
  }
  return out;
};

// ---------- Tin tuyển dụng đã đọc ----------

/** `minHypotheses`: AI phải trả 2 đến 3 giả thuyết; bản đã lưu của người dùng có thể có ít hơn. */
export const parseReadingShape = (value: unknown, minHypotheses = 0): AdReading | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["role", "company", "lang", "must", "culture", "hypotheses", "aiNotice"])) return null;
  const role = str(value.role, MAX_LABEL), company = str(value.company, MAX_LABEL);
  const must = strings(value.must, 8, 150), culture = strings(value.culture, 5, 150);
  const hypotheses = strings(value.hypotheses, 3, MAX_HYPOTHESIS, minHypotheses);
  const lang = value.lang === "other" || isLang(value.lang) ? value.lang : null;
  if (role === null || company === null || must === null || culture === null || hypotheses === null || lang === null || typeof value.aiNotice !== "boolean") return null;
  const reading: AdReading = { role, company, lang, must, culture, hypotheses, aiNotice: value.aiNotice };
  return jsonBytes(reading) <= MAX_READING_BYTES ? reading : null;
};

// ---------- Thư ----------

export const parseLetterShape = (value: unknown, allowUser: boolean): Letter | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["warmth", "contactPerson", "paragraphs"])) return null;
  if (!isWarmth(value.warmth)) return null;
  const contactPerson = value.contactPerson === null ? null : str(value.contactPerson, MAX_LABEL, { min: 1 });
  if (value.contactPerson !== null && contactPerson === null) return null;
  const raw = value.paragraphs;
  if (!Array.isArray(raw) || raw.length !== PARAGRAPH_KINDS.length) return null;
  const paragraphs: Paragraph[] = [];
  for (const [i, item] of raw.entries()) {
    if (!isPlainObject(item) || !onlyKeys(item, ["kind", "text", "source"]) || item.kind !== PARAGRAPH_KINDS[i]) return null;
    // Người dùng xóa hết chữ của một đoạn thì bản lưu vẫn phải mở lại được; chữ do AI viết thì phải có nội dung.
    const text = str(item.text, MAX_PARAGRAPH, { min: allowUser ? 0 : 1, newline: true });
    const source = parseSource(item.source, allowUser);
    if (text === null || source === null) return null;
    paragraphs.push({ kind: PARAGRAPH_KINDS[i]!, text, source });
  }
  const letter: Letter = { warmth: value.warmth, contactPerson, paragraphs };
  return jsonBytes(letter) <= MAX_LETTER_BYTES ? letter : null;
};

// ---------- CV ----------

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const parseItem = (value: unknown, allowUser: boolean): CvItem | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["text", "source"])) return null;
  const text = str(value.text, MAX_ITEM_TEXT, { min: allowUser ? 0 : 1 }), source = parseSource(value.source, allowUser);
  return text === null || source === null ? null : { text, source };
};

const parseEntry = (value: unknown, allowUser: boolean): CvEntry | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["from", "to", "title", "org", "place", "items", "source"])) return null;
  if (typeof value.from !== "string" || !MONTH.test(value.from)) return null;
  if (typeof value.to !== "string" || !(value.to === "now" || (MONTH.test(value.to) && value.to >= value.from))) return null;
  const title = str(value.title, 100, { min: 1 }), org = str(value.org, 100), place = str(value.place, 60);
  const source = parseSource(value.source, allowUser);
  if (title === null || org === null || place === null || source === null) return null;
  if (!Array.isArray(value.items) || value.items.length > MAX_ITEMS) return null;
  const items: CvItem[] = [];
  for (const raw of value.items) {
    const item = parseItem(raw, allowUser);
    if (!item) return null;
    items.push(item);
  }
  return { from: value.from, to: value.to, title, org, place, items, source };
};

const parseEntries = (value: unknown, max: number, allowUser: boolean): CvEntry[] | null => {
  if (!Array.isArray(value) || value.length > max) return null;
  const out: CvEntry[] = [];
  for (const raw of value) {
    const entry = parseEntry(raw, allowUser);
    if (!entry) return null;
    out.push(entry);
  }
  return out;
};

export const parseCvShape = (value: unknown, allowUser: boolean): CvBody | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["headline", "experience", "education", "skills"])) return null;
  const headline = value.headline === null ? null : parseItem(value.headline, allowUser);
  if (value.headline !== null && headline === null) return null;
  const experience = parseEntries(value.experience, MAX_EXPERIENCE, allowUser), education = parseEntries(value.education, MAX_EDUCATION, allowUser);
  if (!experience || !education) return null;
  if (!Array.isArray(value.skills) || value.skills.length > MAX_SKILL_GROUPS) return null;
  const skills: CvBody["skills"] = [];
  for (const raw of value.skills) {
    if (!isPlainObject(raw) || !onlyKeys(raw, ["label", "text", "source"])) return null;
    const label = str(raw.label, 40, { min: 1 }), text = str(raw.text, MAX_ITEM_TEXT, { min: allowUser ? 0 : 1 }), source = parseSource(raw.source, allowUser);
    if (label === null || text === null || source === null) return null;
    skills.push({ label, text, source });
  }
  const cv: CvBody = { headline, experience, education, skills };
  return jsonBytes(cv) <= MAX_CV_BYTES ? cv : null;
};

// ---------- Bản soạn ----------

const parseHypotheses = (value: unknown): Hypothesis[] | null => {
  if (!Array.isArray(value) || value.length > MAX_HYPOTHESES) return null;
  const out: Hypothesis[] = [];
  for (const raw of value) {
    if (!isPlainObject(raw) || !onlyKeys(raw, ["text", "status", "byUser"])) return null;
    const text = str(raw.text, MAX_HYPOTHESIS, { min: 1 });
    if (text === null || (raw.status !== "open" && raw.status !== "confirmed" && raw.status !== "dropped") || typeof raw.byUser !== "boolean") return null;
    out.push({ text, status: raw.status, byUser: raw.byUser });
  }
  return jsonBytes(out) <= MAX_HYPOTHESES_BYTES ? out : null;
};

const DRAFT_KEYS = ["v", "id", "market", "lang", "createdAt", "updatedAt", "ad", "extra", "role", "company", "reading", "hypotheses", "story", "warmth", "letter", "cv", "reviewedAt"];

export const parseDraft = (value: unknown): Draft | null => {
  if (!isPlainObject(value) || !onlyKeys(value, DRAFT_KEYS)) return null;
  if (value.v !== 1 || value.market !== "de" || !isLang(value.lang)) return null;
  if (typeof value.id !== "string" || !DRAFT_ID.test(value.id) || !isWarmth(value.warmth)) return null;
  const createdAt = uint(value.createdAt), updatedAt = uint(value.updatedAt);
  const ad = str(value.ad, MAX_AD_BYTES, { newline: true }), extra = str(value.extra, MAX_EXTRA_BYTES, { newline: true });
  const role = str(value.role, MAX_LABEL), company = str(value.company, MAX_LABEL);
  if (createdAt === null || updatedAt === null || ad === null || extra === null || role === null || company === null) return null;
  // Trần là BYTE UTF-8 (cỡ trong ô), nên kiểm lại sau khi đếm ký tự.
  if (textBytes(ad) > MAX_AD_BYTES || textBytes(extra) > MAX_EXTRA_BYTES) return null;

  const reading = value.reading === null ? null : parseReadingShape(value.reading);
  const hypotheses = parseHypotheses(value.hypotheses);
  const story = value.story === null ? null : uint(value.story);
  const letter = value.letter === null ? null : parseLetterShape(value.letter, true);
  const cv = value.cv === null ? null : parseCvShape(value.cv, true);
  const reviewedAt = value.reviewedAt === null ? null : uint(value.reviewedAt);
  if ((value.reading !== null && !reading) || !hypotheses || (value.story !== null && (story === null || story > MAX_STORY))) return null;
  if ((value.letter !== null && !letter) || (value.cv !== null && !cv) || (value.reviewedAt !== null && reviewedAt === null)) return null;

  const draft: Draft = { v: 1, id: value.id, market: "de", lang: value.lang, createdAt, updatedAt, ad, extra, role, company, reading, hypotheses, story, warmth: value.warmth, letter, cv, reviewedAt };
  return draftBytes(draft) <= MAX_DRAFT_BYTES ? draft : null;
};

/** Cỡ của bản soạn khi thành JSON (byte UTF-8), cùng thước với trần 32.000 byte của một ô. */
export const draftBytes = (d: Draft): number => jsonBytes(d);

export const parseDraftIndex = (value: unknown): DraftIndex | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["v", "items"]) || value.v !== 1) return null;
  if (!Array.isArray(value.items) || value.items.length > MAX_DRAFTS) return null;
  const seen = new Set<string>(), items: DraftIndex["items"] = [];
  for (const raw of value.items) {
    if (!isPlainObject(raw) || !onlyKeys(raw, ["id", "role", "company", "updatedAt"])) return null;
    if (typeof raw.id !== "string" || !DRAFT_ID.test(raw.id) || seen.has(raw.id)) return null;
    const role = str(raw.role, MAX_LABEL), company = str(raw.company, MAX_LABEL), updatedAt = uint(raw.updatedAt);
    if (role === null || company === null || updatedAt === null) return null;
    seen.add(raw.id);
    items.push({ id: raw.id, role, company, updatedAt });
  }
  return { v: 1, items };
};

// ---------- Liên hệ ----------

export const parseContact = (value: unknown): Contact | null => {
  if (!isPlainObject(value) || !onlyKeys(value, ["name", "street", "city", "email", "phone"])) return null;
  const name = str(value.name, MAX_LABEL), street = str(value.street, MAX_LABEL), city = str(value.city, MAX_LABEL);
  const email = str(value.email, 120), phone = str(value.phone, 30);
  if (name === null || street === null || city === null || email === null || phone === null) return null;
  if (email !== "" && !/^[^\s@]+@[^\s@]+$/.test(email)) return null;
  if (!/^[+\d\s()\/.-]*$/.test(phone)) return null;
  return { name, street, city, email, phone };
};

/** 16 byte ngẫu nhiên từ crypto.getRandomValues, dạng base64url (22 ký tự). */
export const newDraftId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
