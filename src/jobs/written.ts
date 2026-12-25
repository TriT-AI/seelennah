// Kho bản đã viết: thư và CV AI đã viết xong mà không còn là bản đang dùng (đổi ngôn ngữ, đổi chuyện, viết lại, thử độ ấm khác).
// Công việc không đổi thì người dùng lấy lại được, không phải gọi AI và trả tiền lần nữa.
// Bản ĐANG dùng nằm trong bản soạn (`draft:<id>`), không ở đây. Cả hai đều là ô mã hóa bằng khóa Tìm việc: server chỉ thấy bản mã.
// Thuần logic: không đụng DOM, mạng hay React.
import { type CvBody, type Draft, DRAFT_ID, type Letter, parseCvShape, parseLetterShape, type Warmth } from "./draft";
import { isPlainObject, jsonBytes } from "./frame";
import { isLang, type Lang } from "./writing";

type Common = { draft: string; lang: Lang; at: number };
export type WrittenItem =
  | (Common & { part: "letter"; story: number; value: Letter })
  | (Common & { part: "cv"; value: CvBody });
export type Written = { v: 1; items: WrittenItem[] };

/** Chừa chỗ dưới trần 32.000 byte của một ô. Đầy thì bỏ bản cũ nhất: khoảng 6 tới 10 bản. */
export const MAX_WRITTEN_BYTES = 31_000;
const MAX_ITEMS = 40;

const parseItem = (raw: unknown): WrittenItem | null => {
  if (!isPlainObject(raw) || typeof raw.draft !== "string" || !DRAFT_ID.test(raw.draft) || !isLang(raw.lang)) return null;
  if (typeof raw.at !== "number" || !Number.isSafeInteger(raw.at) || raw.at < 0) return null;
  const common = { draft: raw.draft, lang: raw.lang, at: raw.at };
  const keys = Object.keys(raw).length;
  if (raw.part === "cv" && keys === 5) {
    const value = parseCvShape(raw.value, true);
    return value && { ...common, part: "cv", value };
  }
  if (raw.part === "letter" && keys === 6 && typeof raw.story === "number" && Number.isSafeInteger(raw.story) && raw.story >= 0) {
    const value = parseLetterShape(raw.value, true);
    return value && { ...common, part: "letter", story: raw.story, value };
  }
  return null;
};

/** Đọc từ ô: dữ liệu không đáng tin dù đã mở được. Sai một chỗ thì cả ô là không đọc được, và không bị ghi đè. */
export const parseWritten = (value: unknown): Written | null => {
  if (!isPlainObject(value) || value.v !== 1 || !Array.isArray(value.items) || value.items.length > MAX_ITEMS || Object.keys(value).length !== 2) return null;
  const items = value.items.map(parseItem);
  return items.includes(null) ? null : { v: 1, items: items as WrittenItem[] };
};

/** Hai bản thay được cho nhau: cùng công việc, cùng phần, cùng ngôn ngữ; thư thì thêm cùng chuyện và cùng độ ấm. Chỉ giữ bản mới nhất. */
const sameKind = (a: WrittenItem, b: WrittenItem): boolean =>
  a.draft === b.draft && a.lang === b.lang && a.part === b.part
  && (a.part === "cv" || (b.part === "letter" && a.story === b.story && a.value.warmth === b.value.warmth));

/** Thêm vào đầu kho (mới nhất trước), bỏ bản cùng loại, rồi bỏ từ bản cũ nhất cho vừa trần. */
export function addWritten(written: Written | undefined, added: WrittenItem[]): Written {
  let items = written?.items ?? [];
  for (const item of added) items = [item, ...items.filter((old) => !sameKind(old, item))];
  items = items.slice(0, MAX_ITEMS);
  while (items.length > 0 && jsonBytes({ v: 1, items }) > MAX_WRITTEN_BYTES) items = items.slice(0, -1);
  return { v: 1, items };
}

/** Những phần của `before` sắp bị bỏ khi bản soạn thành `after`. Phần trống (người dùng chưa viết gì) thì không đáng giữ. */
export function discarded(before: Draft, after: Draft, at = Date.now()): WrittenItem[] {
  const common = { draft: before.id, lang: before.lang, at };
  const out: WrittenItem[] = [];
  if (before.letter && !after.letter && before.story !== null && before.letter.paragraphs.some((p) => p.text.trim() !== "")) {
    out.push({ ...common, part: "letter", story: before.story, value: before.letter });
  }
  if (before.cv && !after.cv && (before.cv.headline || before.cv.experience.length + before.cv.education.length + before.cv.skills.length > 0)) {
    out.push({ ...common, part: "cv", value: before.cv });
  }
  return out;
}

/** Thư dùng lại được cho bản soạn: đúng công việc, ngôn ngữ và chuyện. `warmth` bỏ trống là độ ấm nào cũng được. */
export const findLetter = (written: Written | undefined, d: Draft, warmth?: Warmth): Letter | null => {
  const found = written?.items.find((i) => i.part === "letter" && i.draft === d.id && i.lang === d.lang && i.story === d.story && (warmth === undefined || i.value.warmth === warmth));
  return found?.part === "letter" ? found.value : null;
};

export const findCv = (written: Written | undefined, d: Draft): CvBody | null => {
  const found = written?.items.find((i) => i.part === "cv" && i.draft === d.id && i.lang === d.lang);
  return found?.part === "cv" ? found.value : null;
};

export const withoutDraft = (written: Written, id: string): Written => ({ v: 1, items: written.items.filter((i) => i.draft !== id) });

/** Bản soạn đã có cho đúng tin này, so chữ sau khi bỏ khác biệt khoảng trắng và hoa thường. So ngay trên máy: server không biết hai tin trùng nhau. */
export function draftForAd(drafts: Record<string, Draft>, ad: string): Draft | null {
  const plain = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
  const wanted = plain(ad);
  if (wanted === "") return null;
  return Object.values(drafts).filter((d) => plain(d.ad) === wanted).sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null;
}
