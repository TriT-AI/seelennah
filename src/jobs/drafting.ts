// Vòng "viết, kiểm, viết lại tối đa 2 lần" và danh sách điều chặn xuất file.
// Các hàm nhận `ask` từ ngoài (không gọi mạng ở đây), nên test chạy với AI giả.
// Mối đe dọa: AI trả lời sai mãi và app cứ gọi lại, đốt tiền AI của người dùng; hoặc một lượt viết lại tệ hơn lượt trước
// mà vẫn thay chỗ bản tốt. Vì vậy tổng số lần gọi KHÔNG BAO GIỜ quá 1 + MAX_REWRITES, và luôn giữ bản tốt nhất.
import { tidyCv, tidyLetter } from "./autofix";
import { type Contact, type CvBody, type Draft, type Letter, parseCvShape, parseLetterShape, type Source } from "./draft";
import { cleanChars } from "./frame";
import { type Issue, lintCv, lintLetter } from "./lint";
import type { Message } from "./prompts";
import { cvSchema, fixesSchema, type Format, letterSchema, plannedCvSchema, plannedLetterSchema } from "./schemas";
import { checkCvTruth, checkLetterTruth, corpusOf, type Corpus, isBlocking, sourceOf, verifySource } from "./truth";
import {
  cvMessages, fixCvMessages, fixLetterMessages, fixTargets, letterMessages, parseCv, parseFixes, parseLetter, rewriteCvMessages, rewriteLetterMessages, type WriteInput,
} from "./writePrompts";
import { WRITING } from "./writing";

export const MAX_REWRITES = 2;
export type Part = "letter" | "cv";
/** `part`: writeMissing chạy thư và CV cùng lúc, màn chờ cần biết chữ đang tới là của bên nào. `turn`: lượt thứ mấy của phần đó (từ 0). */
export type Ask = (messages: Message[], format: Format, part: Part, turn: number) => Promise<string>;

/** Đang viết tới đâu. `best`: bản tốt nhất đã đúng khuôn. `done`: vòng viết đã xong, chỉ còn chờ lưu lên server. */
export type Progress = { calls: number; best: unknown; done: boolean };
/**
 * Chỗ cất tiến độ trong máy, để app chết hay mất mạng giữa chừng thì làm tiếp chứ không viết lại (và trả tiền lại) từ đầu.
 * `basis`: mọi thứ quyết định câu trả lời (CV, câu trả lời, tin, ngôn ngữ, chuyện, độ ấm). Khác đi thì tiến độ cũ không dùng được.
 * Cất hỏng thì cứ viết tiếp: các hàm này không được ném.
 */
export type Memo = {
  load: (part: Part, basis: string) => Promise<Progress | null>;
  save: (part: Part, progress: Progress) => Promise<void>;
  clear: (part: Part) => Promise<void>;
};
/** Một lượt hỏi AI: lời nhắn, khuôn trả lời, và cách đọc đúng câu trả lời đó. */
type Turn<T> = { messages: Message[]; format: Format; parse: (reply: string) => T | null };

const corpusOfInput = (input: WriteInput): Corpus => corpusOf(input.cv, input.qa, input.draft.ad, input.draft.extra);

// ---------- Kiểm lại nguồn ----------

/** Nguồn `user` chỉ do người dùng tự sửa mà có, nên bản đã lưu giữ nguyên; mọi nguồn khác kiểm lại theo dữ liệu hiện tại. */
const reverify = (source: Source, corpus: Corpus): Source => (source.from === "user" ? source : verifySource(source, corpus));

/** Mở lại bản soạn cũ sau khi CV hay câu trả lời đã đổi: nguồn được kiểm lại, câu trích không còn thì thành "AI viết thêm". */
export const checkedLetter = (letter: Letter, input: WriteInput): Letter => {
  const corpus = corpusOfInput(input);
  return { ...letter, paragraphs: letter.paragraphs.map((p) => ({ ...p, source: reverify(p.source, corpus) })) };
};

export const checkedCv = (cv: CvBody, input: WriteInput): CvBody => {
  const corpus = corpusOfInput(input);
  const item = <T extends { source: Source }>(x: T): T => ({ ...x, source: reverify(x.source, corpus) });
  const entry = (e: CvBody["experience"][number]) => ({ ...item(e), items: e.items.map(item) });
  return { headline: cv.headline && item(cv.headline), experience: cv.experience.map(entry), education: cv.education.map(entry), skills: cv.skills.map(item) };
};

// ---------- Lỗi ----------

export const letterIssues = (letter: Letter, input: WriteInput): Issue[] => {
  const checked = checkedLetter(letter, input);
  return [...lintLetter(checked.paragraphs.map((p) => p.text), WRITING[input.draft.lang]), ...checkLetterTruth(checked, corpusOfInput(input))];
};

export const cvIssues = (cv: CvBody, input: WriteInput): Issue[] => {
  const checked = checkedCv(cv, input);
  return [...lintCv(checked, WRITING[input.draft.lang]), ...checkCvTruth(checked, corpusOfInput(input))];
};

// ---------- Vòng viết ----------

/** Lỗi mà viết lại có thể sửa. "Nguồn AI" thì không (lượt viết lại không có CV), nên không gọi AI thêm vì nó. */
const fixable = (issue: Issue) => issue.rule !== "unsourced";

type Candidate<T> = { value: T; issues: Issue[]; blocking: number; fixable: number };

/** `blocking` đếm lỗi chặn xuất; bản ít lỗi chặn hơn thắng, rồi bản ít lỗi sửa được hơn. Bằng nhau thì bản mới. */
const better = <T>(next: Candidate<T>, best: Candidate<T> | null) =>
  !best || next.blocking < best.blocking || (next.blocking === best.blocking && next.fixable <= best.fixable);

async function loop<T>(opts: {
  ask: Ask;
  part: Part;
  memo: Memo | undefined;
  first: Turn<T>;
  /** Đọc lại bản đã cất. Nó nằm ngoài bộ nhớ nên phải qua đúng bộ kiểm khuôn như câu trả lời của AI. */
  revive: (saved: unknown) => T | null;
  verify: (value: T) => { value: T; issues: Issue[]; blocking: number };
  rewrite: (best: T, issues: Issue[]) => Turn<T>;
}): Promise<{ value: T; issues: Issue[]; calls: number } | null> {
  const { part, memo } = opts;
  const weigh = (value: T): Candidate<T> => {
    const checked = opts.verify(value);
    return { ...checked, fixable: checked.issues.filter(fixable).length };
  };
  const clean = (c: Candidate<T> | null) => c !== null && c.issues.every((i) => !fixable(i)); // sạch (hoặc chỉ còn lỗi nguồn)
  let best: Candidate<T> | null = null;
  let calls = 0; // tính cả các lượt của lần viết dở trước: làm tiếp bao nhiêu lần thì tổng vẫn không quá trần

  const saved = memo ? await memo.load(part, JSON.stringify([opts.first.messages, opts.first.format.name])) : null;
  if (saved) {
    calls = saved.calls;
    const old = saved.best === null ? null : opts.revive(saved.best);
    if (old) best = weigh(old);
    if (saved.done && best) return { value: best.value, issues: best.issues, calls };
  }
  while (calls < 1 + MAX_REWRITES && !clean(best)) {
    // Có bản rồi thì lần sau là lượt viết lại; chưa có bản nào hợp khuôn thì hỏi lại đúng lời nhắn đầu.
    const turn = best ? opts.rewrite(best.value, best.issues) : opts.first;
    let text: string;
    try {
      text = await opts.ask(turn.messages, turn.format, part, calls);
    } catch (error) {
      // Lượt đầu hỏng thì người gọi phải biết (hết hạn mức, sai khóa). Đã có bản thì trả bản đó, không để mất.
      // Không ghi `done`: lưu lên server mà hỏng nốt (mất mạng) thì lần sau sửa tiếp từ bản này.
      calls++;
      if (best) return { value: best.value, issues: best.issues, calls };
      throw error;
    }
    calls++;
    const parsed = turn.parse(text);
    if (parsed) {
      const candidate = weigh(parsed);
      if (better(candidate, best)) best = candidate;
    }
    // Cất NGAY, trước lượt sửa kế tiếp: bản đã đúng khuôn là bản đã trả tiền.
    if (memo) await memo.save(part, { calls, best: best?.value ?? null, done: false });
  }
  if (!best) {
    await memo?.clear(part); // hết lượt mà không ra bản nào: lần bấm sau bắt đầu mới, không kẹt ở trần
    return null;
  }
  if (memo) await memo.save(part, { calls, best: best.value, done: true });
  return { value: best.value, issues: best.issues, calls };
}

const blockingOf = (issues: Issue[], letter: Letter | null, cv: CvBody | null) =>
  issues.filter((i) => isBlocking(i, sourceOf(i.field, letter, cv) ?? { from: "ai" })).length;

export async function writeLetter(ask: Ask, input: WriteInput, warmth: Draft["warmth"], memo?: Memo): Promise<{ letter: Letter; issues: Issue[]; calls: number } | null> {
  const first = letterMessages(input, warmth);
  if (!first) return null;
  const rules = WRITING[input.draft.lang];
  const out = await loop<Letter>({
    ask, memo, part: "letter",
    revive: (saved) => { const old = parseLetterShape(saved, false); return old?.warmth === warmth ? old : null; },
    first: { messages: first, format: plannedLetterSchema, parse: (reply) => parseLetter(reply, warmth) },
    verify: (letter) => {
      const value = checkedLetter(tidyLetter(letter), input); // AI không thể khai `user` (parse từ chối), nên mọi nguồn đều được kiểm lại
      const issues = letterIssues(value, input);
      return { value, issues, blocking: blockingOf(issues, value, null) };
    },
    rewrite: (letter, issues) => {
      const targets = fixTargets(letter, issues);
      if (!targets) return { messages: rewriteLetterMessages(letter, issues, rules, warmth), format: letterSchema, parse: (reply) => parseLetter(reply, warmth) };
      return {
        messages: fixLetterMessages(targets, issues, rules, warmth),
        format: fixesSchema,
        parse: (reply) => parseFixes(reply, letter, targets, (next) => parseLetterShape(next, false)),
      };
    },
  });
  return out && { letter: out.value, issues: out.issues, calls: out.calls };
}

export async function writeCv(ask: Ask, input: WriteInput, memo?: Memo): Promise<{ cv: CvBody; issues: Issue[]; calls: number } | null> {
  const first = cvMessages(input);
  if (!first) return null;
  const rules = WRITING[input.draft.lang];
  const out = await loop<CvBody>({
    ask, memo, part: "cv",
    revive: (saved) => parseCvShape(saved, false),
    first: { messages: first, format: plannedCvSchema, parse: parseCv },
    verify: (cv) => {
      const value = checkedCv(tidyCv(cv), input);
      const issues = cvIssues(value, input);
      return { value, issues, blocking: blockingOf(issues, null, value) };
    },
    rewrite: (cv, issues) => {
      const targets = fixTargets(cv, issues);
      if (!targets) return { messages: rewriteCvMessages(cv, issues, rules), format: cvSchema, parse: parseCv };
      return { messages: fixCvMessages(targets, issues, rules), format: fixesSchema, parse: (reply) => parseFixes(reply, cv, targets, (next) => parseCvShape(next, false)) };
    },
  });
  return out && { cv: out.value, issues: out.issues, calls: out.calls };
}

// ---------- Viết phần còn thiếu ----------

/**
 * Viết thư và CV (phần nào chưa có) SONG SONG, cái nào xong lưu ngay. Trả false nếu có phần AI không viết được.
 * Lỗi gọi AI hay lỗi lưu được ném ra SAU KHI phần kia đã xong, để một bên hỏng không làm mất bên kia.
 *
 * Mối đe dọa: hai lần lưu chồng nhau, bản sau đè mất phần của bản trước. Nên các lần lưu nối đuôi, mỗi lần dựng trên bản
 * đã lưu gần nhất. Lần lưu hỏng mà `fatal` (máy khác vừa ghi, hay người dùng đã hủy) thì KHÔNG lưu tiếp, kẻo đè mất của máy kia. Hỏng
 * tạm thời (mạng) thì phần sau vẫn được lưu: nó đã tốn tiền AI.
 */
export async function writeMissing(
  ask: Ask, input: WriteInput, save: (draft: Draft) => Promise<unknown>, fatal: (error: unknown) => boolean = () => false, memo?: Memo,
): Promise<boolean> {
  let current = input.draft;
  let saving: Promise<void> = Promise.resolve();
  let broken: { error: unknown } | null = null;
  const put = (patch: Partial<Draft>) => {
    const run = saving.then(async () => {
      if (broken) throw broken.error;
      const next: Draft = { ...current, ...patch, updatedAt: Date.now(), reviewedAt: null };
      try {
        await save(next);
      } catch (error) {
        if (fatal(error)) broken = { error };
        throw error;
      }
      current = next;
    });
    saving = run.catch(() => {}); // lỗi đã tới người gọi qua `run`; hàng chờ đi tiếp
    return run;
  };
  const letter = async () => {
    const out = await writeLetter(ask, input, input.draft.warmth, memo);
    if (out) {
      await put({ letter: out.letter });
      await memo?.clear("letter"); // chỉ quên sau khi server đã giữ
    }
    return out !== null;
  };
  const cv = async () => {
    const out = await writeCv(ask, input, memo);
    if (out) {
      await put({ cv: out.cv });
      await memo?.clear("cv");
    }
    return out !== null;
  };
  const results = await Promise.allSettled([input.draft.letter ? true : letter(), input.draft.cv ? true : cv()]);
  return results.map((r) => {
    if (r.status === "rejected") throw r.reason;
    return r.value;
  }).every(Boolean);
}

// ---------- Điều chặn xuất ----------

/**
 * Chữ sẽ được IN là chữ đã qua `cleanChars` (document.ts). Cổng xuất kiểm đúng chữ đó, không kiểm bản lưu: bản lưu có thể
 * còn chữ vô hình hay chữ số lạ (máy cũ, server sửa) làm bộ kiểm thấy "1" và "2" trong khi file in "12" (review I5).
 */
const printed = (text: string) => cleanChars(text);
const printedLetter = (l: Letter): Letter => ({ ...l, contactPerson: l.contactPerson && printed(l.contactPerson), paragraphs: l.paragraphs.map((p) => ({ ...p, text: printed(p.text) })) });
const printedCv = (cv: CvBody): CvBody => {
  const item = <T extends { text: string }>(x: T): T => ({ ...x, text: printed(x.text) });
  const entry = (e: CvBody["experience"][number]) => ({ ...e, title: printed(e.title), org: printed(e.org), place: printed(e.place), items: e.items.map(item) });
  return { headline: cv.headline && item(cv.headline), experience: cv.experience.map(entry), education: cv.education.map(entry), skills: cv.skills.map((s) => ({ ...item(s), label: printed(s.label) })) };
};

const where = (field: string): string => {
  const [head, index] = field.split(".");
  if (head === "paragraphs") return `đoạn ${Number(index) + 1} của thư`;
  return "CV";
};

const blockMessage = (issue: Issue, field: string): string => {
  const place = where(field);
  if (issue.rule === "unknown_year") return `Năm "${issue.text}" ở ${place} không có trong CV, câu trả lời hay tin tuyển dụng của bạn. Hãy sửa hoặc xóa năm này.`;
  if (issue.rule === "unknown_org") return `Nơi "${issue.text}" ở ${place} không có trong CV của bạn. Hãy sửa hoặc xóa.`;
  return `Số "${issue.text}" ở ${place} không có trong CV, câu trả lời hay tin tuyển dụng của bạn. Hãy sửa hoặc xóa số này.`;
};

/**
 * Lý do chưa được xuất `kind` (câu tiếng Việt cho người dùng). Rỗng là được xuất.
 * Số lạ (hay năm, nơi làm lạ) chỉ chặn khi chữ đó vẫn là chữ AI viết; người dùng tự sửa đoạn thì họ chịu trách nhiệm.
 * Độ dài tràn trang được kiểm lúc tạo file (cần đo phông), không ở đây.
 */
export function exportBlockers(draft: Draft, contact: Contact | undefined, input: WriteInput, kind: "letter" | "cv"): string[] {
  const out: string[] = [];
  if (draft.reviewedAt === null) out.push("Hãy xem lại và lưu bản soạn trước khi xuất.");
  if (!contact || contact.name.trim() === "") out.push("Hãy điền họ tên ở phần Thông tin liên hệ.");
  if (draft.role.trim() === "") out.push("Hãy điền tên vị trí: bấm Xem lại bản soạn, rồi điền ở ô Tên vị trí ứng tuyển.");
  const live = { ...input, draft };
  if (kind === "letter") {
    if (!draft.letter) {
      out.push("Chưa có thư. Hãy viết thư trước.");
    } else {
      if (draft.letter.paragraphs.some((p) => p.text.trim() === "")) out.push("Có đoạn thư còn trống. Hãy viết nốt hoặc viết lại.");
      const shown = printedLetter(draft.letter);
      const letter = checkedLetter(shown, live);
      for (const issue of letterIssues(shown, live)) {
        if (isBlocking(issue, sourceOf(issue.field, letter, null) ?? { from: "ai" })) out.push(blockMessage(issue, issue.field));
      }
    }
  } else if (!draft.cv) {
    out.push("Chưa có CV. Hãy viết CV trước.");
  } else {
    const shown = printedCv(draft.cv);
    const texts = [shown.headline?.text, ...shown.skills.map((x) => x.text), ...[...shown.experience, ...shown.education].flatMap((e) => e.items.map((x) => x.text))];
    if (texts.some((t) => t !== undefined && t.trim() === "")) out.push("Có chỗ trong CV còn trống. Hãy viết nốt hoặc xóa chỗ đó.");
    const cv = checkedCv(shown, live);
    for (const issue of cvIssues(shown, live)) {
      if (isBlocking(issue, sourceOf(issue.field, null, cv) ?? { from: "ai" })) out.push(blockMessage(issue, issue.field));
    }
  }
  return out;
}
