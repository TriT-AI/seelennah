// Bộ kiểm tra văn phong: CODE chạy sau MỖI lần AI viết, không phải một câu dặn trong prompt (AI không làm theo lời dặn).
// Luật nào cần chữ riêng của ngôn ngữ thì đọc từ `rules` (WRITING[lang]); phần còn lại không phụ thuộc ngôn ngữ.
// Mọi regex ở đây chỉ có lượng từ đơn hoặc có giới hạn, không lồng nhau, để chữ của AI không làm treo máy (ReDoS).
// Thuần logic: không đụng DOM, mạng hay React.
import type { CvBody } from "./draft";
import type { WritingRules } from "./writing";

export type RuleId =
  | "dash" | "bullet" | "emoji" | "markup" | "paren" | "colon_list" | "not_only" | "tricolon" | "cliche" | "same_length"
  | "length" | "cv_item_long"
  // Do truth.ts sinh ra và luôn bật:
  | "unknown_number" | "unknown_year" | "unknown_org" | "unknown_contact" | "unsourced";

/** `field` có dạng `paragraphs.2`, `experience.0.items.1`, `skills.3.text`. `position` là chỉ số UTF-16 trong chuỗi của `field`. */
export type Issue = { rule: RuleId; field: string; position: number; text: string };

// ---------- Đếm chữ và tách câu ----------

const WORD = /\p{L}[\p{L}\p{M}'’-]*|\p{N}+(?:[.,]\p{N}+)*/gu;
export const wordCount = (text: string): number => text.match(WORD)?.length ?? 0;

type Sentence = { start: number; text: string; words: number };

/** Tách câu ở `.`, `!`, `?` theo sau là khoảng trắng; không tách sau chữ viết tắt hay số thứ tự ngắn ("am 3. Mai"). */
export function sentences(text: string, abbreviations: readonly string[]): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (body !== "") out.push({ start: start + lead, text: body, words: wordCount(body) });
  };
  // Chữ viết tắt nhiều mảnh ("z. B."): dấu chấm ở mảnh đầu không được cắt câu, vì lúc đó chưa thấy hết cụm.
  const inside = new Set<number>();
  for (const abbr of abbreviations) {
    if (!abbr.includes(" ")) continue;
    for (let at = text.indexOf(abbr); at !== -1; at = text.indexOf(abbr, at + 1)) {
      if (/\p{L}/u.test(text.charAt(at - 1))) continue;
      for (let k = 0; k < abbr.length - 1; k++) if (abbr[k] === ".") inside.add(at + k);
    }
  }
  for (const match of text.matchAll(/[.!?]+(?=\s|$)/g)) {
    if (inside.has(match.index)) continue;
    const end = match.index + match[0].length;
    const before = text.slice(0, match.index + 1);
    if (abbreviations.some((abbr) => before.endsWith(abbr) && !/\p{L}/u.test(before.charAt(before.length - abbr.length - 1)))) continue;
    if (match[0] === "." && /(?:^|\s)\d{1,2}$/.test(text.slice(0, match.index))) continue;
    push(end);
    start = end;
  }
  push(text.length);
  return out;
}

// ---------- Luật từng ký tự ----------

type Found = { position: number; text: string };

const all = (text: string, pattern: RegExp): Found[] => [...text.matchAll(pattern)].map((m) => ({ position: m.index, text: m[0] }));

const dash = (text: string): Found[] => [...all(text, /[‒-―−]/gu), ...[...text.matchAll(/(?<=\s)-(?=\s)/g)].map((m) => ({ position: m.index, text: "-" }))];

const bullet = (text: string): Found[] => [...text.matchAll(/^[ \t]*([-*•·▪]|\d{1,3}[.)])(?=\s)/gmu)].map((m) => ({ position: m.index + m[0].length - m[1]!.length, text: m[1]! }));

const emoji = (text: string): Found[] => all(text, /\p{Extended_Pictographic}/gu);

const markup = (text: string): Found[] => [
  ...all(text, /\*\*[^*\n]+\*\*/g),
  ...all(text, /__[^_\n]+__/g),
  ...all(text, /(?<![\w*])\*[^*\s\n][^*\n]*\*(?![\w*])/gu),
  ...all(text, /(?<![\w_])_[^_\s\n][^_\n]*_(?![\w_])/gu),
  ...all(text, /^#{1,6}(?=\s)/gm),
];

const paren = (text: string): Found[] => all(text, /\([^()\n]*\)/g);

const colon = (text: string): Found[] => [...text.matchAll(/:/g)].filter((m) => !(/\d/.test(text[m.index - 1] ?? "") && /\d/.test(text[m.index + 1] ?? ""))).map((m) => ({ position: m.index, text: ":" }));

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Mỗi cụm là một regex, nguyên từ, không phân biệt hoa thường. Dấu * cuối cụm: cho phép đuôi từ. */
const clichePatterns = new Map<WritingRules, RegExp>();
function clichePattern(rules: WritingRules): RegExp {
  let pattern = clichePatterns.get(rules);
  if (!pattern) {
    const parts = rules.cliches.map((phrase) => phrase.split("*").map((piece) => escape(piece).replaceAll(" ", "\\s+")).join("\\p{L}*"));
    pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
    clichePatterns.set(rules, pattern);
  }
  return pattern;
}
const cliche = (text: string, rules: WritingRules): Found[] => all(text, clichePattern(rules));

/** "nicht nur … sondern auch" trong cùng một câu, cách nhau không quá 160 ký tự. */
function notOnly(text: string, rules: WritingRules): Found[] {
  const [first, second] = rules.notOnly;
  if (!first || !second) return [];
  const lower = text.toLowerCase(), a = first.toLowerCase(), b = second.toLowerCase();
  const out: Found[] = [];
  for (let at = lower.indexOf(a); at >= 0; at = lower.indexOf(a, at + a.length)) {
    const rest = lower.slice(at + a.length, at + a.length + 160);
    const stop = rest.search(/[.!?]/);
    const scope = stop < 0 ? rest : rest.slice(0, stop);
    if (scope.includes(b)) out.push({ position: at, text: text.slice(at, at + a.length) });
  }
  return out;
}

// ---------- Luật theo câu ----------

const TRICOLON_ITEM = String.raw`(?!(?:%C)\b)\p{L}[\p{L}\p{M}'-]*(?:\s+\p{L}[\p{L}\p{M}'-]*){0,2}`;
const tricolonPatterns = new Map<WritingRules, RegExp>();
/** ", B und C": B và C tối đa 3 chữ, B không mở bằng chính từ nối (", und ich kann ..." không phải liệt kê). */
function tricolonPattern(rules: WritingRules): RegExp {
  let pattern = tricolonPatterns.get(rules);
  if (!pattern) {
    const conj = rules.conjunctions.map(escape).join("|");
    const item = TRICOLON_ITEM.replace("%C", conj);
    pattern = new RegExp(String.raw`,\s*${item}\s+(?:${conj})\s+${item.replace(String.raw`(?!(?:${conj})\b)`, "")}`, "iu");
    tricolonPatterns.set(rules, pattern);
  }
  return pattern;
}

type Located = Sentence & { field: string };

function sentenceRules(paragraphs: string[], rules: WritingRules): Issue[] {
  const list: Located[] = paragraphs.flatMap((text, i) => sentences(text, rules.abbreviations).map((s) => ({ ...s, field: `paragraphs.${i}` })));
  const issues: Issue[] = [];
  const pattern = tricolonPattern(rules);
  let seen = 0;
  for (const s of list) {
    if (!pattern.test(s.text)) continue;
    if (++seen >= 2) issues.push({ rule: "tricolon", field: s.field, position: s.start, text: s.text });
  }
  for (let i = 3; i < list.length; i++) {
    const window = list.slice(i - 3, i + 1).map((s) => s.words);
    if (Math.max(...window) - Math.min(...window) <= 2) {
      const s = list[i]!;
      issues.push({ rule: "same_length", field: s.field, position: s.start, text: s.text });
    }
  }
  return issues;
}

// ---------- Hai đầu vào ----------

const PER_CHAR: [RuleId, (text: string) => Found[]][] = [
  ["dash", dash],
  ["bullet", bullet],
  ["emoji", emoji],
  ["markup", markup],
];

const order = (a: Issue, b: Issue) => a.field.localeCompare(b.field, "en", { numeric: true }) || a.position - b.position;

/** Chạy mọi luật trên thư. `paragraphs` là chữ của bốn đoạn theo thứ tự. */
export function lintLetter(paragraphs: string[], rules: WritingRules): Issue[] {
  const issues: Issue[] = [];
  paragraphs.forEach((text, i) => {
    const field = `paragraphs.${i}`;
    const add = (rule: RuleId, found: Found[]) => found.forEach((f) => issues.push({ rule, field, ...f }));
    for (const [rule, check] of PER_CHAR) add(rule, check(text));
    add("paren", paren(text));
    add("colon_list", colon(text));
    add("not_only", notOnly(text, rules));
    add("cliche", cliche(text, rules));
  });
  issues.push(...sentenceRules(paragraphs, rules));
  const count = paragraphs.reduce((n, text) => n + wordCount(text), 0);
  if (count < rules.words.min || count > rules.words.max) issues.push({ rule: "length", field: "paragraphs", position: 0, text: "" });
  return issues.sort(order);
}

const MAX_CV_SENTENCE_WORDS = 30;

/** Chạy luật của CV: ký tự, sáo rỗng, và câu thành tích không quá 30 chữ. Không có luật ngoặc hay dấu hai chấm (tên chức danh, nơi làm có thể có). */
export function lintCv(cv: CvBody, rules: WritingRules): Issue[] {
  const issues: Issue[] = [];
  const check = (field: string, text: string) => {
    for (const [rule, found] of [...PER_CHAR.map(([r, f]) => [r, f(text)] as const), ["cliche", cliche(text, rules)] as const]) {
      for (const f of found) issues.push({ rule, field, ...f });
    }
    for (const s of sentences(text, rules.abbreviations)) {
      if (s.words > MAX_CV_SENTENCE_WORDS) issues.push({ rule: "cv_item_long", field, position: s.start, text: s.text });
    }
  };
  if (cv.headline) check("headline", cv.headline.text);
  for (const section of ["experience", "education"] as const) {
    cv[section].forEach((entry, i) => entry.items.forEach((item, j) => check(`${section}.${i}.items.${j}`, item.text)));
  }
  cv.skills.forEach((skill, i) => check(`skills.${i}.text`, skill.text));
  return issues.sort(order);
}
