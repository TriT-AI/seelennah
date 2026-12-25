// Logic thuần của các màn soạn hồ sơ: bước kế tiếp, tạo và sửa bản soạn, đếm byte tin tuyển dụng.
// Không import React hay gọi mạng, để test chạy được trong Node. Mọi hàm sửa trả BẢN MỚI (không đổi bản cũ),
// đặt `updatedAt` mới và `reviewedAt: null`: sửa bất cứ gì thì phải xem lại trước khi xuất.
import {
  type AdReading, type CvEntry, type Draft, type Hypothesis, MAX_AD_BYTES, MAX_CV_BYTES, MAX_EDUCATION, MAX_EXPERIENCE, MAX_ITEMS, parseDraft, MAX_HYPOTHESES, MAX_HYPOTHESES_BYTES, MAX_HYPOTHESIS, newDraftId, textBytes, tidy,
} from "../jobs/draft";
import { clip, jsonBytes } from "../jobs/frame";
import { userError } from "./errors";
import type { CvBody, Letter, SourceKind, Warmth } from "../jobs/draft";
import type { Issue, RuleId } from "../jobs/lint";
import { type Qa, SKIPPED } from "../jobs/prompts";
import { isLang, type Lang } from "../jobs/writing";

export type DraftStep = "ad" | "guess" | "story" | "write" | "review" | "export";

/** Chữ giao diện tiếng Việt (không phải luật viết). */
export const LANG_LABEL: Record<Lang, string> = { de: "Tiếng Đức", en: "Tiếng Anh" };

/** `story` phải trỏ vào một câu trả lời có thật và không phải "(bỏ qua)": CV hay câu trả lời có thể đã đổi sau khi chọn. */
export const storyValid = (d: Draft, qa: Qa[]): boolean => d.story !== null && Number.isInteger(d.story) && d.story >= 0 && d.story < qa.length && qa[d.story]!.a !== SKIPPED;

/** `review`: người dùng bấm "Xem lại bản soạn" ở bước xuất. Mở lại màn xem lại mà chưa ghi gì (ghi xảy ra khi họ lưu ở đó). */
export function draftStep(d: Draft, qa: Qa[], review = false): DraftStep {
  if (!d.reading) return "ad";
  if (!d.hypotheses.some((h) => h.status === "confirmed")) return "guess";
  if (!storyValid(d, qa)) return "story";
  if (!d.letter || !d.cv) return "write";
  if (d.reviewedAt === null || review) return "review";
  return "export";
}

const edited = (d: Draft, patch: Partial<Draft>, now: number): Draft => ({ ...d, ...patch, updatedAt: now, reviewedAt: null });

/** Danh sách giả thuyết có vừa trần byte của bản soạn không (parseDraft từ chối bản vượt trần, nên không được lưu vượt). */
const fits = (hypotheses: Hypothesis[]) => jsonBytes(hypotheses) <= MAX_HYPOTHESES_BYTES;

export function newDraft(ad: string, extra: string, now: number, id: string = newDraftId()): Draft {
  return {
    v: 1, id, market: "de", lang: "de", createdAt: now, updatedAt: now,
    ad: tidy(ad).trim(), extra: tidy(extra).trim(), role: "", company: "",
    reading: null, hypotheses: [], story: null, warmth: "warm", letter: null, cv: null, reviewedAt: null,
  };
}

/** `read`: AI đã đọc xong tin này nhưng chưa ghi được. Bấm lại với đúng chữ đó thì ghi tiếp, không gọi AI nữa. */
export type Pending = { id: string | null; read?: { ad: string; extra: string; reading: AdReading } };

/**
 * Tạo bản soạn từ tin đã dán: AI đọc, rồi mới ghi. `pending.id` sống suốt màn dán tin: ghi hỏng giữa chừng (ô bản soạn đã lên
 * server, mục lục chưa) rồi bấm lại thì VẪN là id đó, ghi đè đúng ô đó. Nếu mỗi lần bấm sinh id mới, ô lần trước nằm lại trên
 * server không có trong mục lục, chiếm một trong 32 ô và không màn nào xóa được. Ghi xong thì quên id: lần sau là bản mới.
 */
export async function createFromAd(
  pending: Pending, ad: string, extra: string, now: number,
  read: (draft: Draft) => Promise<AdReading | null>, save: (draft: Draft) => Promise<void>,
): Promise<Draft> {
  const draft = newDraft(ad, extra, now, pending.id ?? undefined);
  const known = pending.read?.ad === draft.ad && pending.read.extra === draft.extra ? pending.read.reading : null;
  const reading = known ?? (await read(draft));
  if (!reading) throw userError("AI trả lời lỗi. Bấm Thử lại.");
  const made = withReading(draft, reading, now);
  pending.read = { ad: draft.ad, extra: draft.extra, reading };
  pending.id = made.id; // nhớ TRƯỚC khi ghi: ghi hỏng thì lần bấm sau dùng lại
  await save(made);
  pending.id = null;
  delete pending.read;
  return made;
}

export function withReading(d: Draft, r: AdReading, now = Date.now()): Draft {
  const hypotheses: Hypothesis[] = r.hypotheses.map((text) => ({ text, status: "open", byUser: false }));
  return edited(d, { reading: r, hypotheses, role: r.role, company: r.company, lang: r.lang === "other" ? d.lang : r.lang, story: null }, now);
}

/** Tên vị trí AI không đọc được thì người dùng tự điền (xuất file đòi có tên vị trí). Cắt 80 ký tự như khuôn đọc tin. */
export const setRole = (d: Draft, role: string, now = Date.now()): Draft => edited(d, { role: typed(role) }, now);
/** Tên công ty in ở đầu thư và nằm trong tên file. AI không đọc được thì người dùng tự điền. */
export const setCompany = (d: Draft, company: string, now = Date.now()): Draft => edited(d, { company: typed(company) }, now);
/** Chạy sau MỖI phím bấm nên giữ khoảng trắng cuối: cắt nó thì không gõ được "AI Engineer". Lúc in, document.ts tự cắt. */
const typed = (text: string) => clip(tidy(text).replace(/\s+/g, " ").trimStart(), 80);

export function setLang(d: Draft, lang: Lang, now = Date.now()): Draft {
  if (!isLang(lang) || lang === d.lang) return d;
  // Thư và CV đã viết theo ngôn ngữ cũ: giữ lại là xuất ra file sai ngôn ngữ.
  return edited(d, { lang, letter: null, cv: null }, now);
}

/** Đổi chuyện thì thư (viết theo chuyện cũ) bỏ đi; CV không phụ thuộc chuyện nên giữ. */
export const setStory = (d: Draft, story: number, now = Date.now()): Draft => edited(d, { story, letter: null }, now);

export function setHypothesis(d: Draft, i: number, patch: Partial<Hypothesis>, now = Date.now()): Draft {
  const current = d.hypotheses[i];
  if (!current) return d;
  const next = { ...current, ...patch };
  // Như addHypothesis: một dòng, sạch ký tự điều khiển và ký tự ẩn. Giả thuyết đã xác nhận đi vào lời nhắn cho AI.
  if (typeof next.text === "string") next.text = clip(tidy(next.text).replace(/\s+/g, " ").trim(), MAX_HYPOTHESIS);
  if (next.text === "") return d; // parseDraft đòi mỗi giả thuyết có chữ: không để bản lưu thành "không đọc được"
  const hypotheses = d.hypotheses.map((h, k) => (k === i ? next : h));
  return fits(hypotheses) ? edited(d, { hypotheses }, now) : d;
}

/** Điều người dùng tự biết: đã xác nhận ngay (họ là nguồn), tối đa MAX_HYPOTHESES. */
export function addHypothesis(d: Draft, text: string, now = Date.now()): Draft {
  const clean = clip(tidy(text).replace(/\s+/g, " ").trim(), MAX_HYPOTHESIS);
  if (clean === "" || d.hypotheses.length >= MAX_HYPOTHESES) return d;
  const hypotheses: Hypothesis[] = [...d.hypotheses, { text: clean, status: "confirmed", byUser: true }];
  return fits(hypotheses) ? edited(d, { hypotheses }, now) : d;
}

/** Tin tuyển dụng đếm theo byte UTF-8 (trần của ô), không theo chữ: chữ có dấu tốn 2 đến 3 byte. */
export function adState(ad: string): { bytes: number; canRead: boolean; problem: string | null } {
  const text = tidy(ad).trim();
  const bytes = textBytes(text);
  const tooLong = bytes > MAX_AD_BYTES;
  return { bytes, canRead: text !== "" && !tooLong, problem: tooLong ? "Tin quá dài. Chỉ dán mô tả và yêu cầu." : null };
}

// ---------- Viết và xem lại ----------

export const SOURCE_LABEL: Record<SourceKind, string> = {
  cv: "Từ CV", answer: "Từ câu trả lời", ad: "Từ tin tuyển dụng", ai: "AI viết thêm", user: "Bạn viết",
};

/** Một câu tiếng Việt cho mỗi luật, hiện dưới ô sửa. */
export const RULE_TEXT: Record<RuleId, string> = {
  dash: "Có gạch ngang. Đổi thành dấu phẩy hoặc tách câu.",
  bullet: "Có gạch đầu dòng. Viết thành câu.",
  emoji: "Có biểu tượng cảm xúc.",
  markup: "Có chữ đậm, nghiêng hoặc đề mục.",
  paren: "Có ngoặc đơn xen ngang. Nói thẳng trong câu.",
  colon_list: "Có dấu hai chấm mở đầu một danh sách.",
  not_only: "Có kiểu \"không chỉ … mà còn …\", nghe như văn mẫu.",
  tricolon: "Câu liệt kê ba ý này lặp lại ở câu khác.",
  cliche: "Cụm sáo rỗng, nghe như văn mẫu.",
  same_length: "Bốn câu dài bằng nhau. Đổi nhịp một câu.",
  length: "Thư nên dài 250–330 chữ.",
  cv_item_long: "Câu thành tích dài hơn 30 chữ. Rút gọn.",
  unknown_number: "Số này không có trong CV hay câu trả lời.",
  unknown_year: "Năm này không có trong CV hay câu trả lời.",
  unknown_org: "Nơi này không có trong CV của bạn.",
  unknown_contact: "Tin không nêu người nhận nên dùng lời chào chung.",
  unsourced: "AI viết thêm, không có nguồn.",
};

/**
 * Cắt `text` thành các mảnh, mảnh nào dính lỗi thì mang theo lỗi đầu tiên của nó. Nối các mảnh lại luôn bằng đúng `text`.
 * Lỗi chồng nhau thì gộp thành một mảnh. Lỗi không có độ rộng hoặc nằm ngoài chuỗi (length, unsourced) bị bỏ qua.
 * Chỉ trả chữ thường (không HTML): nơi vẽ phải dùng JSX thường để React tự thoát.
 */
export function segments(text: string, issues: Issue[]): { text: string; issue: Issue | null }[] {
  const spans = issues
    .filter((i) => i.text.length > 0 && i.position >= 0 && i.position < text.length)
    .map((i) => ({ issue: i, start: i.position, end: Math.min(text.length, i.position + i.text.length) }))
    .sort((a, b) => a.start - b.start);
  const merged: typeof spans = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start < last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ ...span });
  }
  const out: { text: string; issue: Issue | null }[] = [];
  let at = 0;
  for (const span of merged) {
    if (span.start > at) out.push({ text: text.slice(at, span.start), issue: null });
    out.push({ text: text.slice(span.start, span.end), issue: span.issue });
    at = span.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), issue: null });
  return out;
}

/** Sửa tay một đoạn thư: từ giờ đoạn này là chữ của bạn (nguồn `user`), bạn chịu trách nhiệm về nó. */
export function editParagraph(d: Draft, i: number, text: string, now = Date.now()): Draft {
  const paragraph = d.letter?.paragraphs[i];
  if (!d.letter || !paragraph) return d;
  const letter: Letter = { ...d.letter, paragraphs: d.letter.paragraphs.map((p, k) => (k === i ? { ...p, text: clip(tidy(text), 900), source: { from: "user" as const } } : p)) };
  return edited(d, { letter }, now);
}

const USER = { from: "user" as const };

/**
 * Sửa tay một chỗ trong CV, theo `field` như Issue.field: `headline`, `experience.0.items.1`, `skills.2.text`,
 * `education.0.org`... Chỗ nào không sửa được (ngày, chỉ số sai, tên lạ) thì trả đúng bản cũ.
 */
export function editCvField(d: Draft, field: string, text: string, now = Date.now()): Draft {
  const cv = d.cv;
  if (!cv) return d;
  const value = clip(tidy(text).replace(/\s+/g, " "), 240);
  const parts = field.split(".");
  const index = (part: string | undefined, length: number) => (part !== undefined && /^\d+$/.test(part) && Number(part) < length ? Number(part) : -1);
  let next: CvBody | null = null;
  if (field === "headline" && cv.headline) {
    next = { ...cv, headline: { text: value, source: USER } };
  } else if (parts[0] === "skills" && (parts[2] === "text" || parts[2] === "label") && parts.length === 3) {
    const i = index(parts[1], cv.skills.length);
    if (i >= 0) next = { ...cv, skills: cv.skills.map((s, k) => (k === i ? { ...s, [parts[2]!]: parts[2] === "label" ? clip(value, 40) : value, source: USER } : s)) };
  } else if ((parts[0] === "experience" || parts[0] === "education") && index(parts[1], cv[parts[0]].length) >= 0) {
    const section = parts[0], i = index(parts[1], cv[section].length);
    const entry = cv[section][i]!;
    let changed = null as typeof entry | null;
    if (parts.length === 4 && parts[2] === "items" && index(parts[3], entry.items.length) >= 0) {
      const j = index(parts[3], entry.items.length);
      changed = { ...entry, items: entry.items.map((item, k) => (k === j ? { text: value, source: USER } : item)) };
    } else if (parts.length === 3 && (parts[2] === "title" || parts[2] === "org" || parts[2] === "place")) {
      changed = { ...entry, [parts[2]]: clip(value, parts[2] === "place" ? 60 : 100), source: USER };
    }
    if (changed) next = { ...cv, [section]: cv[section].map((e, k) => (k === i ? changed : e)) };
  }
  return next ? edited(d, { cv: next }, now) : d;
}

export const markReviewed = (d: Draft, now = Date.now()): Draft => ({ ...d, reviewedAt: now });

/** Khung trống cho "tự viết": mọi đoạn nguồn `user`, để người dùng điền ở màn xem lại. Bản này hợp lệ khi lưu. */
export const blankLetter = (warmth: Warmth): Letter => ({
  warmth, contactPerson: null,
  paragraphs: (["problem", "evidence", "person", "close"] as const).map((kind) => ({ kind, text: "", source: USER })),
});
export const blankCv = (): CvBody => ({ headline: null, experience: [], education: [], skills: [] });

// ---------- Mục CV: ngày, thêm và xóa (I4) ----------
// Trước đây chức danh, nơi và ngày của một mục chỉ đọc: AI ghi sai thì người dùng chỉ còn cách bỏ cả bản, và CV tự viết
// không có cách thêm mục nào. Sửa tay thì mục đó thành chữ của bạn (nguồn `user`): không còn bị app kiểm với CV, bạn chịu trách nhiệm.

type Section = "experience" | "education";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const LIMIT: Record<Section, number> = { experience: MAX_EXPERIENCE, education: MAX_EDUCATION };

/** Cỡ JSON của CV (byte), để hiện bộ đếm so với MAX_CV_BYTES. */
export const cvBytes = (d: Draft): number => (d.cv ? jsonBytes(d.cv) : 0);

/**
 * Vì sao bản này chưa lưu được (null: lưu được). `title`: có mục chưa có chức danh. `size`: CV quá trần byte (mười mục, mỗi mục
 * bốn ý 240 chữ là đã quá). `invalid`: chỗ khác sai khuôn. Màn xem lại dùng nó để nói đúng nguyên nhân thay vì đoán.
 */
export function saveReason(d: Draft): "title" | "size" | "invalid" | null {
  if ([...(d.cv?.experience ?? []), ...(d.cv?.education ?? [])].some((e) => e.title.trim() === "")) return "title";
  if (parseDraft(JSON.parse(JSON.stringify(d))) !== null) return null;
  return cvBytes(d) > MAX_CV_BYTES ? "size" : "invalid";
}

/** Bản có qua được parseDraft (khuôn khi lưu) không. Màn xem lại chỉ cho lưu khi có. */
export const saveable = (d: Draft): boolean => saveReason(d) === null;

const mapEntry = (d: Draft, section: Section, i: number, change: (e: CvEntry) => CvEntry | null, now: number): Draft => {
  const entry = d.cv?.[section][i];
  if (!d.cv || !entry) return d;
  const next = change(entry);
  return next ? edited(d, { cv: { ...d.cv, [section]: d.cv[section].map((e, k) => (k === i ? next : e)) } }, now) : d;
};

/** Đổi tháng bắt đầu hay kết thúc (YYYY-MM; kết thúc còn nhận "now"). Sai khuôn, hay kết thúc trước bắt đầu, thì giữ nguyên. */
export const setCvDate = (d: Draft, section: Section, i: number, which: "from" | "to", value: string, now = Date.now()): Draft =>
  mapEntry(d, section, i, (e) => {
    if (!(MONTH.test(value) || (which === "to" && value === "now"))) return null;
    const from = which === "from" ? value : e.from, to = which === "to" ? value : e.to;
    if (to !== "now" && to < from) return null;
    return { ...e, from, to, source: USER };
  }, now);

const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);

/** Thêm một mục trống do bạn viết. Chức danh phải điền rồi mới lưu được (`saveable`). Đủ trần thì giữ nguyên. */
export function addCvEntry(d: Draft, section: Section, now = Date.now()): Draft {
  if (!d.cv || d.cv[section].length >= LIMIT[section]) return d;
  const entry: CvEntry = { from: monthOf(now), to: "now", title: "", org: "", place: "", items: [], source: USER };
  return edited(d, { cv: { ...d.cv, [section]: [...d.cv[section], entry] } }, now);
}

export function removeCvEntry(d: Draft, section: Section, i: number, now = Date.now()): Draft {
  if (!d.cv || !d.cv[section][i]) return d;
  return edited(d, { cv: { ...d.cv, [section]: d.cv[section].filter((_, k) => k !== i) } }, now);
}

export const addCvItem = (d: Draft, section: Section, i: number, now = Date.now()): Draft =>
  mapEntry(d, section, i, (e) => (e.items.length >= MAX_ITEMS ? null : { ...e, items: [...e.items, { text: "", source: USER }] }), now);

export const removeCvItem = (d: Draft, section: Section, i: number, j: number, now = Date.now()): Draft =>
  mapEntry(d, section, i, (e) => (e.items[j] ? { ...e, items: e.items.filter((_, k) => k !== j) } : null), now);

/** Bỏ thư và/hoặc CV để viết lại. */
export const clearWriting = (d: Draft, what: "letter" | "cv" | "both", now = Date.now()): Draft =>
  edited(d, { letter: what === "cv" ? d.letter : null, cv: what === "letter" ? d.cv : null }, now);
