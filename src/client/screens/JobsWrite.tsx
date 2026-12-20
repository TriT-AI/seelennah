import type { Draft } from "../../jobs/draft";
import { type Ask, writeCv, writeLetter } from "../../jobs/drafting";
import type { Qa } from "../../jobs/prompts";
import type { LeanProfile } from "../../jobs/profile";
import type { WriteInput } from "../../jobs/writePrompts";
import { askAi } from "../ai";
import { blankCv, blankLetter } from "../draftFlow";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; cv: string; qa: Qa[]; profile: LeanProfile; draft: Draft; onBack: () => void };

const WRITE_FAILED = "AI chưa viết được bản đạt yêu cầu. Bấm Thử lại, hoặc tự viết.";
const stamp = (d: Draft, patch: Partial<Draft>): Draft => ({ ...d, ...patch, updatedAt: Date.now(), reviewedAt: null });

/**
 * Viết thư rồi CV. Mỗi kết quả lưu ngay (chưa xem lại: reviewedAt null), nên CV hỏng thì thư vẫn còn.
 * AI hỏng hay trả sai khuôn thì không ghi gì (writeLetter/writeCv trả null): người dùng thử lại hoặc tự viết.
 * Mỗi lần bấm gọi AI tối đa 1 + 2 lượt cho thư và 1 + 2 lượt cho CV (xem drafting.ts): không vòng lặp vô hạn.
 */
export function JobsWrite({ jobs, ai, cv, qa, profile, draft, onBack }: Props) {
  const ask: Ask = (messages) => askAi(ai, messages);
  const input = (d: Draft): WriteInput => ({ cv, qa, profile, draft: d });

  const write = () => jobs.run(async () => {
    let current = draft;
    if (!current.letter) {
      const out = await writeLetter(ask, input(current), current.warmth);
      if (!out) throw userError(WRITE_FAILED);
      current = stamp(current, { letter: out.letter });
      await jobs.saveDraft(current);
    }
    if (!current.cv) {
      const out = await writeCv(ask, input(current));
      if (!out) throw userError(WRITE_FAILED);
      await jobs.saveDraft(stamp(current, { cv: out.cv }));
    }
  });

  const byHand = () => jobs.run(() => jobs.saveDraft(stamp(draft, {
    letter: draft.letter ?? blankLetter(draft.warmth),
    cv: draft.cv ?? blankCv(),
  })));

  const what = !draft.letter && !draft.cv ? "thư và CV" : !draft.letter ? "thư" : "CV";
  return (
    <main className="page jobs">
      <Header title="Viết hồ sơ" onBack={onBack} />
      <div className="stack">
        <section className="card">
          <h2 className="jobs__question">{draft.role}</h2>
          <p className="jobs__text">{draft.company}</p>
        </section>
        <p>AI của bạn sẽ viết {what} bằng {draft.lang === "de" ? "tiếng Đức" : "tiếng Anh"}, chỉ dùng CV, câu trả lời của bạn và những điều bạn đã xác nhận. App tự kiểm văn phong và số liệu sau khi AI viết.</p>
        {draft.letter && !draft.cv && <p className="note" role="status">Thư đã có. Còn CV.</p>}
        {!draft.letter && draft.cv && <p className="note" role="status">CV đã có. Còn thư.</p>}
        <JobsProblem jobs={jobs} />
        <button type="button" disabled={jobs.busy} onClick={() => void write()}>{jobs.busy ? "AI đang viết…" : `Viết ${what}`}</button>
        <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void byHand()}>Tự viết</button>
        <p className="hint">“Tự viết” cho bạn khung trống để tự điền ở bước xem lại, không gọi AI.</p>
      </div>
    </main>
  );
}
