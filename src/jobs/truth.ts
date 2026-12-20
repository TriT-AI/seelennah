// Sự thật, nguồn và số liệu. AI bịa số, nơi làm, năm, người liên hệ, rồi còn TỰ KHAI rằng chữ đó lấy "từ CV".
// Lời khai của AI cũng không đáng tin, nên code kiểm lại bằng chính dữ liệu của người dùng (CV, câu trả lời, tin tuyển dụng).
// Giới hạn đã biết (cố ý, ghi ở docs/learning):
//  - Số viết bằng chữ ("fünf", "zwei Millionen") không bị bắt.
//  - Số trùng chữ số với một số khác trong nguồn (2,5 và 25) thì lọt, vì ta so theo chuỗi chữ số.
//  - Số có trong nguồn nhưng nói về chuyện khác (30 Mitarbeiter trong tin, "30 %" trong thư) vẫn lọt.
//  - Tên riêng khác (nơi học, thành phố) ngoài `org` không được kiểm.
// Module này không phụ thuộc ngôn ngữ.
import type { CvBody, Letter, Source } from "./draft";
import type { Issue } from "./lint";
import { type Qa, SKIPPED } from "./prompts";

export type Corpus = { cv: string; answers: string[]; ad: string };

/** Nguồn của người dùng: CV, các câu trả lời (bỏ "(bỏ qua)"), và tin tuyển dụng cộng đoạn giới thiệu công ty. Câu hỏi không phải nguồn. */
export const corpusOf = (cv: string, qa: Qa[], ad: string, extra: string): Corpus => ({
  cv,
  answers: qa.filter((item) => item.a !== SKIPPED).map((item) => item.a),
  ad: extra.trim() === "" ? ad : `${ad}\n${extra}`,
});

/** NFC, chữ thường, gộp khoảng trắng, dấu nháy cong thành thẳng, bỏ ký tự rộng 0 và gạch nối mềm. */
export const normalize = (text: string): string =>
  text
    .normalize("NFC")
    .replace(/[​-‍­﻿]/g, "")
    .toLowerCase()
    .replace(/[„“”«»]/g, '"')
    .replace(/[‚‘’‹›]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const MIN_QUOTE_WORDS = 3;
const wordsOf = (text: string) => text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

/**
 * AI khai `cv`, `answer` hay `ad` thì giữ, CHỈ KHI `quote` có ít nhất 3 chữ và nằm trong đúng nguồn đó sau `normalize`.
 * Ngược lại (hoặc khai `user`, thứ chỉ người dùng mới có) thì đổi thành `{ from: "ai" }`: "AI viết thêm".
 */
export function verifySource(source: Source, corpus: Corpus): Source {
  const { from, quote } = source;
  if (from !== "cv" && from !== "answer" && from !== "ad") return { from: "ai" };
  if (quote === undefined || wordsOf(quote) < MIN_QUOTE_WORDS) return { from: "ai" };
  const needle = normalize(quote);
  const haystacks = from === "cv" ? [corpus.cv] : from === "ad" ? [corpus.ad] : corpus.answers;
  return haystacks.some((text) => normalize(text).includes(needle)) ? { from, quote } : { from: "ai" };
}

// ---------- Số liệu ----------

const NUMBER = /\d+(?:[.,]\d+)*/g;
const YEAR = /^(19|20)\d{2}$/;
/** Mỗi số thành chuỗi chỉ còn chữ số: "1.000" và "1000" là một; "2,5" và "2.5" là một; "24/7" là "24" và "7". */
export const numbersIn = (text: string): string[] => (text.match(NUMBER) ?? []).map((n) => n.replace(/\D/g, ""));

/**
 * Số "đã biết" của một đoạn chữ: dạng ghép của `numbersIn`, cộng thêm MỌI NĂM đứng riêng giữa các dấu `.` hay `,`.
 * "03.2020" ghép lại là "032020" nên năm 2020 không bao giờ được thấy; kiểu MM.YYYY là cách người Đức viết ngày.
 * Chỉ thêm đoạn 4 chữ số dạng năm: nếu thêm mọi đoạn thì "2.000.000" sẽ làm số 2 thành "đã biết".
 */
const knownNumbers = (text: string): string[] =>
  (text.match(NUMBER) ?? []).flatMap((n) => [n.replace(/\D/g, ""), ...n.split(/[.,]/).filter((part) => YEAR.test(part))]);

const known = (corpus: Corpus, parts: ("cv" | "answers" | "ad")[]): Set<string> => {
  const texts = parts.flatMap((part) => (part === "answers" ? corpus.answers : [corpus[part]]));
  return new Set(texts.flatMap(knownNumbers));
};

/** Các số trong `text` không có trong CV, câu trả lời hay tin (không trùng, theo thứ tự xuất hiện). */
export const unknownNumbers = (text: string, corpus: Corpus): string[] => {
  const have = known(corpus, ["cv", "answers", "ad"]);
  return [...new Set(numbersIn(text).filter((n) => !have.has(n)))];
};

function numberIssues(field: string, text: string, have: Set<string>): Issue[] {
  const out: Issue[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const digits = m[0].replace(/\D/g, "");
    if (have.has(digits)) continue;
    out.push({ rule: YEAR.test(digits) && m[0] === digits ? "unknown_year" : "unknown_number", field, position: m.index, text: m[0] });
  }
  return out;
}

// ---------- Người liên hệ và tên tổ chức ----------

const TITLES = new Set(["frau", "herr", "ms", "mr", "mrs", "dr", "prof", "dr.", "prof."]);
const nameTokens = (name: string) => normalize(name).split(/[\s,]+/).filter((t) => t !== "" && !TITLES.has(t));
const hasWord = (haystack: string, word: string) => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(haystack);

const LEGAL = /\s+(gmbh|mbh|ag|se|kg|ug|ohg|ltd\.?|inc\.?|llc|e\.\s?v\.|& co\.?(?: kg)?|co\.? kg|gmbh & co\.? kg)$/;
/**
 * Tên nơi làm phải là một TỪ (cụm từ) nguyên vẹn trong CV, kể cả khi viết đủ hậu tố. `includes` cũ cho "Nord" khớp "Nordpay"
 * và "AG" khớp "Kleinwerk AG": AI đặt tên lạ mà vẫn qua mặt phép kiểm. Tên chỉ gồm hậu tố pháp lý ("AG") thì không khớp gì.
 */
const orgKnown = (org: string, haystack: string) => {
  const name = normalize(org);
  const bare = ` ${name}`.replace(LEGAL, "").trim();
  if (name === "" || bare === "") return false;
  return hasWord(haystack, name) || (bare.length >= 2 && hasWord(haystack, bare));
};

// ---------- Kiểm thư và CV ----------

/** Người liên hệ có thật trong tin không: mọi chữ của tên (bỏ danh xưng) phải là một từ nguyên vẹn trong tin. */
export function contactInAd(name: string, ad: string): boolean {
  const haystack = normalize(ad);
  const tokens = nameTokens(name);
  return tokens.length > 0 && tokens.every((t) => hasWord(haystack, t));
}

/** Giả định `letter` đã qua `verifySource` ở mọi đoạn. */
export function checkLetterTruth(letter: Letter, corpus: Corpus): Issue[] {
  const issues: Issue[] = [];
  const have = known(corpus, ["cv", "answers", "ad"]);
  letter.paragraphs.forEach((p, i) => {
    const field = `paragraphs.${i}`;
    issues.push(...numberIssues(field, p.text, have));
    if (p.source.from === "ai") issues.push({ rule: "unsourced", field, position: 0, text: "" });
  });
  if (letter.contactPerson !== null) {
    if (!contactInAd(letter.contactPerson, corpus.ad)) issues.push({ rule: "unknown_contact", field: "contactPerson", position: 0, text: letter.contactPerson });
  }
  return issues.sort((a, b) => a.field.localeCompare(b.field, "en", { numeric: true }) || a.position - b.position);
}

/**
 * Giả định `cv` đã qua `verifySource`. CV chỉ lấy số và tên từ CV và câu trả lời của người dùng, KHÔNG từ tin tuyển dụng:
 * số "50 Mitarbeiter" của công ty đang tuyển không phải thành tích của người ứng tuyển.
 */
export function checkCvTruth(cv: CvBody, corpus: Corpus): Issue[] {
  const issues: Issue[] = [];
  const have = known(corpus, ["cv", "answers"]);
  const mine = normalize([corpus.cv, ...corpus.answers].join("\n"));
  const text = (field: string, value: string, source: Source) => {
    issues.push(...numberIssues(field, value, have));
    if (source.from === "ai") issues.push({ rule: "unsourced", field, position: 0, text: "" });
  };
  if (cv.headline) text("headline", cv.headline.text, cv.headline.source);
  for (const section of ["experience", "education"] as const) {
    cv[section].forEach((entry, i) => {
      if (entry.org !== "" && !orgKnown(entry.org, mine)) issues.push({ rule: "unknown_org", field: `${section}.${i}.org`, position: 0, text: entry.org });
      for (const edge of ["from", "to"] as const) {
        const year = entry[edge].slice(0, 4);
        if (YEAR.test(year) && !have.has(year)) issues.push({ rule: "unknown_year", field: `${section}.${i}.${edge}`, position: 0, text: year });
      }
      // Chức danh và thành phố cũng được in: "Teamleitung (12 Personen)" không được lọt. Nguồn là của cả mục.
      for (const part of ["title", "place"] as const) issues.push(...numberIssues(`${section}.${i}.${part}`, entry[part], have));
      entry.items.forEach((item, j) => text(`${section}.${i}.items.${j}`, item.text, item.source));
    });
  }
  cv.skills.forEach((skill, i) => {
    text(`skills.${i}.text`, skill.text, skill.source);
    issues.push(...numberIssues(`skills.${i}.label`, skill.label, have)); // nhãn cũng được in
  });
  return issues;
}

/** Chỉ chặn xuất khi chữ vẫn là chữ AI viết: người dùng tự sửa đoạn đó (nguồn `user`) thì họ chịu trách nhiệm. */
export const isBlocking = (issue: Issue, source: Source): boolean =>
  (issue.rule === "unknown_number" || issue.rule === "unknown_year" || issue.rule === "unknown_org") && source.from !== "user";

/** Nguồn của chỗ mà `field` trỏ tới (dạng `paragraphs.2`, `experience.0.items.1`, `skills.3.text`...), hoặc null. */
export function sourceOf(field: string, letter: Letter | null, cv: CvBody | null): Source | null {
  const [head, index, part, sub] = field.split(".");
  const i = Number(index);
  if (head === "paragraphs") return letter?.paragraphs[i]?.source ?? null;
  if (head === "headline") return cv?.headline?.source ?? null;
  if (head === "skills") return cv?.skills[i]?.source ?? null;
  if (head === "experience" || head === "education") {
    const entry = cv?.[head][i];
    if (!entry) return null;
    return part === "items" ? (entry.items[Number(sub)]?.source ?? null) : entry.source;
  }
  return null;
}
