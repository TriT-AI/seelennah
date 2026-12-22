import { useState } from "react";
import type { Draft } from "../../jobs/draft";
import { type Ask, writeMissing } from "../../jobs/drafting";
import type { Qa } from "../../jobs/prompts";
import type { LeanProfile } from "../../jobs/profile";
import type { WriteInput } from "../../jobs/writePrompts";
import { AiWaiting, type PreviewPart, useAiWait } from "../AiWait";
import { blankCv, blankLetter } from "../draftFlow";
import { userError } from "../errors";
import { type AiConfig, isStale } from "../jobs";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; cv: string; qa: Qa[]; profile: LeanProfile; draft: Draft; onBack: () => void };

const WRITE_FAILED = "AI chưa viết được bản đạt yêu cầu. Bấm Thử lại, hoặc tự viết.";
const stamp = (d: Draft, patch: Partial<Draft>): Draft => ({ ...d, ...patch, updatedAt: Date.now(), reviewedAt: null });

/**
 * Viết thư và CV song song (writeMissing). Mỗi kết quả lưu ngay (chưa xem lại: reviewedAt null), nên một bên hỏng thì bên kia vẫn còn.
 * AI hỏng hay trả sai khuôn thì phần đó không được ghi: người dùng thử lại hoặc tự viết.
 * Mỗi lần bấm gọi AI tối đa 1 + 2 lượt cho thư và 1 + 2 lượt cho CV (xem drafting.ts): không vòng lặp vô hạn.
 */
export function JobsWrite({ jobs, ai, cv, qa, profile, draft, onBack }: Props) {
  const wait = useAiWait();
  const [parts, setParts] = useState<PreviewPart[]>([]); // chốt lúc bấm: phần viết xong trước vẫn hiện tới khi cả hai xong
  const input = (d: Draft): WriteInput => ({ cv, qa, profile, draft: d });

  const write = () => jobs.run(() => wait.run(async (call) => {
    setParts([
      ...(draft.letter ? [] : [{ channel: "letter", title: "Yêu cầu bạn đáp ứng", keys: ["need"] } as const]),
      ...(draft.letter ? [] : [{ channel: "letter", title: "Thư", keys: ["text"] } as const]),
      ...(draft.cv ? [] : [{ channel: "cv", title: "CV", keys: ["text"] } as const]),
    ]);
    const ask: Ask = (messages, format, part) => call.ask(ai, messages, format, part);
    // Hủy giữa lượt viết lại thì drafting trả bản trước đó: chặn ở chỗ lưu, không ghi gì sau khi đã hủy.
    const save = async (next: Draft) => {
      call.signal.throwIfAborted();
      await jobs.saveDraft(next);
    };
    if (!(await writeMissing(ask, input(draft), save, (error) => isStale(error) || call.signal.aborted))) throw userError(WRITE_FAILED);
  }));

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
        <AiWaiting wait={wait} label={`AI đang viết ${parts.filter((p) => p.keys.includes("text")).map((p) => p.title === "Thư" ? "thư" : p.title).join(" và ")}…`} parts={parts} />
        <JobsProblem jobs={jobs} />
        <button type="button" disabled={jobs.busy} onClick={() => void write()}>{jobs.busy ? "AI đang viết…" : `Viết ${what}`}</button>
        <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void byHand()}>Tự viết</button>
        <p className="hint">“Tự viết” cho bạn khung trống để tự điền ở bước xem lại, không gọi AI.</p>
      </div>
    </main>
  );
}
