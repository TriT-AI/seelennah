import { useRef, useState } from "react";
import { MAX_CV } from "../../jobs/prompts";
import { cvState, formatCount, isTooBig, readCvFile } from "../jobsFlow";
import { userError } from "../errors";
import { Icon } from "../Icon";
import { forgetKept, useKept } from "../kept";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

/** `onDone(changed)`: `changed` là CV khác bản đã lưu trước đó. */
type Props = { jobs: Jobs; initial?: string; /** Đã có hồ sơ: CV không đổi thì AI không đọc lại. */ analyzed: boolean; onBack?: () => void; onDone: (changed: boolean) => void };

/** Dán hoặc chọn file CV. Lưu rồi sang bước phân tích. */
export function JobsCv({ jobs, initial = "", analyzed, onBack, onDone }: Props) {
  const [text, setText] = useKept("jobs.cv", initial, () => initial);
  const picker = useRef<HTMLInputElement>(null);
  const [fromPdf, setFromPdf] = useState(false);
  const state = cvState(text);

  const pick = (file: File | undefined) => jobs.run(async () => {
    if (!file) return;
    setFromPdf(false);
    setText(await readCvFile(file));
    setFromPdf(/\.pdf$/i.test(file.name) || file.type === "application/pdf");
  });
  const save = () => jobs.run(async () => {
    if (!state.canSave) throw userError(state.problem ?? "Dán CV vào ô trước nhé.");
    await jobs.save("cv", text);
    // CV đổi thì bản phân tích và hồ sơ đang sửa dở không còn đúng.
    forgetKept("jobs.cv", "jobs.analysis", "jobs.profile");
    onDone(text !== initial);
  });

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Header title="CV của bạn" onBack={onBack} />
      <div className="stack">
        <p>Chọn file PDF, .txt, .md hoặc dán chữ. File đọc ngay trên máy bạn.</p>
        <button type="button" className="secondary" disabled={jobs.busy} onClick={() => picker.current?.click()}><Icon name="file" />{jobs.busy ? "Đang đọc…" : "Chọn file"}</button>
        {fromPdf && <p className="note" role="status"><Icon name="check" />Đã lấy chữ từ PDF. Đọc lại và sửa trước khi lưu.</p>}
        <label>
          <span className="visually-hidden">Nội dung CV</span>
          <textarea className="jobs__cv" rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder="Dán CV ở đây" spellCheck={false} />
        </label>
        <p className={state.tooLong ? "error" : "hint"} role={state.tooLong ? "alert" : undefined}>
          {formatCount(state.count)}/{formatCount(MAX_CV)}{state.problem && ` · ${state.problem}`}
        </p>
        <input ref={picker} className="visually-hidden" type="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" tabIndex={-1} aria-label="Chọn file CV"
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void pick(file); }} />
        <JobsProblem jobs={jobs} />
        {isTooBig(jobs.error) && <p className="hint">Chữ có dấu tốn chỗ hơn. Rút ngắn CV rồi lưu lại.</p>}
        <button type="submit" disabled={jobs.busy || !state.canSave}>{analyzed && text === initial ? "Lưu CV" : "Lưu và để AI đọc"}</button>
      </div>
    </form>
  );
}
