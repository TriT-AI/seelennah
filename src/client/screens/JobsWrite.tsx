import { useEffect, useMemo, useRef, useState } from "react";
import type { Draft } from "../../jobs/draft";
import { type Ask, writeMissing } from "../../jobs/drafting";
import type { Qa } from "../../jobs/prompts";
import type { LeanProfile } from "../../jobs/profile";
import type { WriteInput } from "../../jobs/writePrompts";
import { findCv, findLetter } from "../../jobs/written";
import { isOffline, LEFT } from "../ai";
import { AiWaiting, type PreviewPart, useAiWait } from "../AiWait";
import { blankCv, blankLetter } from "../draftFlow";
import { userError } from "../errors";
import { type AiConfig, isStale } from "../jobs";
import type { Jobs } from "../useJobs";
import { hasWork, workMemo } from "../work";
import { JobsBrief } from "./JobsDetail";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; cv: string; qa: Qa[]; profile: LeanProfile; draft: Draft; onBack: () => void; /** Vừa bấm "Viết với chuyện này": viết luôn, đúng một lần, rồi báo `onStarted`. */ start: boolean; onStarted: () => void };

const WRITE_FAILED = "AI viết chưa đạt. Thử lại hoặc tự viết.";
const stamp = (d: Draft, patch: Partial<Draft>): Draft => ({ ...d, ...patch, updatedAt: Date.now(), reviewedAt: null });

/**
 * Viết thư và CV song song (writeMissing). Mỗi kết quả lưu ngay (chưa xem lại: reviewedAt null), nên một bên hỏng thì bên kia vẫn còn.
 * AI hỏng hay trả sai khuôn thì phần đó không được ghi: người dùng thử lại hoặc tự viết.
 * Mất mạng, khóa màn hình, rời màn hay app bị tắt: tiến độ nằm trong máy (work.ts) và lượt AI đang chạy được server giữ hộ,
 * nên bấm "Viết tiếp" là làm tiếp từ chỗ dở. Công việc này từng có bản viết xong (kho `written`) thì dùng lại được, không gọi AI.
 * Mỗi lần bấm gọi AI tối đa 1 + 2 lượt cho thư và 1 + 2 lượt cho CV (xem drafting.ts): không vòng lặp vô hạn.
 */
export function JobsWrite({ jobs, ai, cv, qa, profile, draft, onBack, start, onStarted }: Props) {
  const wait = useAiWait();
  const [parts, setParts] = useState<PreviewPart[]>([]); // chốt lúc bấm: phần viết xong trước vẫn hiện tới khi cả hai xong
  const memo = useMemo(() => workMemo(jobs.userId, draft.id), [jobs.userId, draft.id]);
  const [unfinished, setUnfinished] = useState(false);
  useEffect(() => {
    let here = true;
    void hasWork(jobs.userId, draft.id).then((has) => { if (here) setUnfinished(has); });
    return () => { here = false; };
  }, [jobs.userId, draft.id, jobs.busy]);
  const written = jobs.store?.data.written;
  const oldLetter = draft.letter ? null : findLetter(written, draft), oldCv = draft.cv ? null : findCv(written, draft);
  const input = (d: Draft): WriteInput => ({ cv, qa, profile, draft: d });

  const write = () => jobs.run(() => wait.run(async (call) => {
    setParts([
      ...(draft.letter ? [] : [{ channel: "letter", title: "Yêu cầu bạn đáp ứng", keys: ["need"] } as const]),
      ...(draft.letter ? [] : [{ channel: "letter", title: "Thư", keys: ["text"] } as const]),
      ...(draft.cv ? [] : [{ channel: "cv", title: "CV", keys: ["text"] } as const]),
    ]);
    const ask: Ask = async (messages, format, part, turn) => call.ask(ai, messages, format, part, await memo.runId(part, turn));
    // Hủy giữa lượt viết lại thì drafting trả bản trước đó: chặn ở chỗ lưu, không ghi gì sau khi đã hủy.
    const save = async (next: Draft) => {
      call.signal.throwIfAborted();
      await jobs.saveDraft(next);
    };
    const giveUp = (error: unknown) => (call.signal.aborted ? call.signal.reason !== LEFT : !isOffline(error));
    const done = await writeMissing(ask, input(draft), save, (error) => isStale(error) || call.signal.aborted, memo).catch(async (error: unknown) => {
      if (giveUp(error)) await memo.dropEmpty(); // rời màn hay mất mạng thì giữ: lượt AI vẫn chạy trên server
      throw error;
    });
    if (!done) throw userError(WRITE_FAILED);
  }));

  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current || jobs.busy) return;
    started.current = true;
    onStarted();
    if (!oldLetter && !oldCv) void write(); // đã có bản viết xong thì để người dùng chọn dùng lại, khỏi tốn lượt AI
  }, [start, jobs.busy]);

  const byHand = () => jobs.run(() => jobs.saveDraft(stamp(draft, {
    letter: draft.letter ?? blankLetter(draft.warmth),
    cv: draft.cv ?? blankCv(),
  })));

  const reuse = () => jobs.run(() => jobs.saveDraft(stamp(draft, {
    letter: draft.letter ?? oldLetter, cv: draft.cv ?? oldCv, warmth: oldLetter?.warmth ?? draft.warmth,
  })));

  const what = !draft.letter && !draft.cv ? "thư và CV" : !draft.letter ? "thư" : "CV";
  return (
    <main className="page jobs">
      <Header title="Viết hồ sơ" onBack={onBack} />
      <div className="stack">
        <section className="card">
          <h2 className="jobs__question">{draft.role}</h2>
          <p className="jobs__text">{draft.company || "Chưa rõ công ty"}</p>
        </section>
        <JobsBrief made draft={draft} cv={cv} qa={qa} profile={profile} />
        <p>AI viết {what} bằng {draft.lang === "de" ? "tiếng Đức" : "tiếng Anh"}, chỉ từ CV, câu trả lời và điều bạn đã xác nhận. App tự kiểm văn phong và số liệu.</p>
        {draft.letter && !draft.cv && <p className="note" role="status">Thư đã có. Còn CV.</p>}
        {!draft.letter && draft.cv && <p className="note" role="status">CV đã có. Còn thư.</p>}
        {(oldLetter || oldCv) && !jobs.busy && (
          <section className="card stack" aria-label="Bản đã viết">
            <p className="jobs__text">Công việc này đã có {oldLetter && oldCv ? "thư và CV" : oldLetter ? "thư" : "CV"} viết xong trước đó. Dùng lại thì không gọi AI.</p>
            <button type="button" onClick={() => void reuse()}>Dùng lại {oldLetter && oldCv ? "thư và CV" : oldLetter ? "thư" : "CV"} đã viết</button>
          </section>
        )}
        {unfinished && !jobs.busy && <p className="note" role="status">Lần trước chưa viết xong. Bấm “Viết tiếp”: phần nào đã có thì không phải viết lại.</p>}
        <AiWaiting wait={wait} label={`AI đang viết ${parts.filter((p) => p.keys.includes("text")).map((p) => p.title === "Thư" ? "thư" : p.title).join(" và ")}…`} parts={parts} />
        <JobsProblem jobs={jobs} />
        <button type="button" disabled={jobs.busy} onClick={() => void write()}>{jobs.busy ? "AI đang viết…" : unfinished ? "Viết tiếp" : `Viết ${what}`}</button>
        <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void byHand()}>Tự viết</button>
        <p className="hint">Khóa màn hình hay mất mạng thì AI vẫn viết tiếp. Muốn dừng hẳn, bấm Hủy.</p>
        <p className="hint">“Tự viết”: khung trống, không gọi AI.</p>
      </div>
    </main>
  );
}
