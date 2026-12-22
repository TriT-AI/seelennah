// So tin tuyển dụng với hồ sơ gọn TRƯỚC khi người dùng tốn công và tiền AI: chỗ lệch dễ bị loại nhất là trình độ tiếng và số năm.
// Chạy bằng code trên máy: không thêm lượt gọi AI, không gì rời máy. Chỉ để báo, không bao giờ chặn.
// Tin là chữ của người lạ nên chỉ được ĐỌC bằng regex có giới hạn (không lồng lượng từ); chữ của tin chỉ ra ngoài ở `quote`
// (một dòng, tối đa 160 ký tự) và phải vẽ bằng JSX thường.
// Chỗ nào không chắc thì im lặng: báo nhầm nhiều thì người dùng sẽ quen tay bỏ qua cả cảnh báo đúng.
import type { Cefr, LeanProfile } from "./profile";

export type FitGap =
  | { kind: "language"; lang: "de" | "en"; need: Cefr; have: Cefr | null; quote: string }
  | { kind: "years"; years: number; seniority: LeanProfile["seniority"]; quote: string };

const RANK: Record<Cefr, number> = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6, native: 7 };
const MAX_DISTANCE = 45; // ký tự giữa chữ chỉ trình độ và tên tiếng
const MAX_QUOTE = 160;

const LANGUAGE = {
  // "deutsches Unternehmen", "German market" không nói về trình độ tiếng.
  de: /\bdeutsch(?:kenntnisse\w*|niveau|sprachkenntnisse\w*)?\b|\bdeutsche[rn]?\s+sprach\w*|\bgerman\b(?!\s+(?:market|compan|law|customer|client|tax|labou?r|public|government|industr|office|team|speaking|economy|automotive|regulat)|-speaking)/giu,
  en: /\benglisch(?:kenntnisse\w*|niveau|sprachkenntnisse\w*)?\b|\benglische[rn]?\s+sprach\w*|\benglish\b(?!\s+(?:market|compan|law|customer|client|speaking)|-speaking)/giu,
} as const;

/** Chữ chỉ trình độ. Cụm dài đứng trước cụm ngắn ("sehr gut" trước "gut"). `hard`: tin ghi thẳng bậc CEFR. */
const LEVELS: [RegExp, Cefr][] = [
  [/(?<!cloud[ -])(?<!ai[ -])\bnative\b|\bmuttersprach\w*|\bmother tongue\b/giu, "C2"],
  [/\bverhandlungssicher\w*|\bflie(?:ß|ss)end\w*|\bfluen(?:t|cy|tly)\b|\bproficien(?:t|cy)\b|\b(?:sehr gut|ausgezeichnet|hervorragend|exzellent)\w*|\b(?:very good|excellent)\b/giu, "C1"],
  [/(?<!sehr )\bgute[mnrs]?\b|(?<!very )\bgood\b/giu, "B2"],
];
const CEFR = /\b([ABC][12])(?:\s?(?:-|–|\/|bis|to|or|oder)\s?[ABC][12])?\b/gu;

const OPTIONAL = /\b(?:von vorteil|wünschenswert|idealerweise|gerne gesehen|optional\w*|nice[ -]to[ -]have|(?:a|big|strong|real) plus|ein plus|bonus|advantage\w*|ideally|preferred|preferably|beneficial|desirable)\b/iu;
const NEGATED = /\b(?:not (?:required|necessary|needed|mandatory)|nicht (?:erforderlich|notwendig|nötig|zwingend)|kein[e]?|no|without|ohne)\b/iu;

type Mark = { start: number; end: number; part: number };
const marks = (line: string, pattern: RegExp): (Mark & { text: string })[] =>
  [...line.matchAll(pattern)].map((m) => ({ start: m.index, end: m.index + m[0].length, part: line.slice(0, m.index).split(/[,;]/).length - 1, text: m[1] ?? m[0] }));
const gap = (a: Mark, b: Mark) => Math.max(a.start - b.end, b.start - a.end, 0);

const lines = (ad: string): string[] => ad.split(/\n|[.!?;•](?=\s|$)/).map((line) => line.replace(/\s+/g, " ").trim()).filter((line) => line !== "");

function quoteAt(line: string, at: number): string {
  if (line.length <= MAX_QUOTE) return line;
  const start = Math.max(0, Math.min(at - MAX_QUOTE / 2, line.length - MAX_QUOTE));
  return `${line.slice(start, start + MAX_QUOTE).trim()}…`;
}

/** Mức một dòng đòi ở `lang`, hoặc null. Mỗi tên tiếng lấy chữ chỉ trình độ GẦN nhất ("German C1 and English B2"). */
function needIn(line: string, lang: "de" | "en"): { need: Cefr; hard: boolean; at: number } | null {
  const names = marks(line, LANGUAGE[lang]);
  if (names.length === 0) return null;
  const levels = [
    ...marks(line, CEFR).map((m) => ({ ...m, need: m.text as Cefr, hard: true })),
    ...LEVELS.flatMap(([pattern, need]) => marks(line, pattern).map((m) => ({ ...m, need, hard: false }))),
  ];
  const parts = line.split(/[,;]/);
  const skip = (part: number) => OPTIONAL.test(parts[part]!) || NEGATED.test(parts[part]!);
  let best: { need: Cefr; hard: boolean; at: number } | null = null;
  for (const name of names) {
    // Bậc CEFR ghi thẳng thắng chữ mô tả nằm gần hơn ("Gute Deutschkenntnisse (C1)").
    const near = levels.filter((l) => gap(l, name) <= MAX_DISTANCE).sort((a, b) => gap(a, name) - gap(b, name));
    const level = near.find((l) => l.hard && l.part === name.part && gap(l, name) <= 12) ?? near[0];
    if (!level || skip(name.part) || skip(level.part)) continue;
    if (!best || RANK[level.need] > RANK[best.need]) best = { need: level.need, hard: level.hard, at: name.start };
  }
  return best;
}

const YEARS = /\b(\d{1,2})\s?\+?(?:\s?(?:-|–|to|bis)\s?\d{1,2})?\s?\+?\s?(?:years?|yrs|jahren?)\b(?=[^\n]{0,60}(?:experience|erfahrung))/iu;
const COMPANY = /\b(?:we|our|wir|unser\w*|uns)\b/iu; // "Wir haben 8 Jahre Erfahrung": nói về công ty
/** Từ bao nhiêu năm thì cấp bậc trong hồ sơ là thấp. Senior và lead không báo. */
const SHORT_FROM: Partial<Record<LeanProfile["seniority"], number>> = { junior: 3, mid: 5 };

export function fitGaps(ad: string, profile: Pick<LeanProfile, "languages" | "seniority">): FitGap[] {
  const all = lines(ad);
  const out: FitGap[] = [];
  for (const lang of ["de", "en"] as const) {
    const have = profile.languages[lang] ?? null;
    let worst: Extract<FitGap, { kind: "language" }> | null = null;
    for (const line of all) {
      const found = needIn(line, lang);
      if (!found) continue;
      // "fließend", "gut" không phải thước đo: chỉ báo khi lệch từ hai bậc. Bậc CEFR ghi thẳng thì lệch một bậc cũng báo.
      const short = RANK[found.need] - (have ? RANK[have] : 0);
      if (short < (found.hard ? 1 : 2) || (worst && RANK[worst.need] >= RANK[found.need])) continue;
      worst = { kind: "language", lang, need: found.need, have, quote: quoteAt(line, found.at) };
    }
    if (worst) out.push(worst);
  }
  const from = SHORT_FROM[profile.seniority];
  if (from !== undefined) {
    let worst: Extract<FitGap, { kind: "years" }> | null = null;
    for (const line of all) {
      const m = YEARS.exec(line);
      const years = Number(m?.[1]);
      if (!m || years < from || years > 15 || COMPANY.test(line) || OPTIONAL.test(line) || NEGATED.test(line) || (worst && worst.years >= years)) continue;
      worst = { kind: "years", years, seniority: profile.seniority, quote: quoteAt(line, m.index) };
    }
    if (worst) out.push(worst);
  }
  return out;
}
