import { useState } from "react";
import { MAX_HYPOTHESES, MAX_HYPOTHESIS, type Draft } from "../../jobs/draft";
import { mentionsAi } from "../../jobs/adPrompts";
import { AutoText } from "../AutoText";
import { addHypothesis, LANG_LABEL, setHypothesis, setLang } from "../draftFlow";
import type { Lang } from "../../jobs/writing";
import type { Jobs } from "../useJobs";
import type { LeanProfile } from "../../jobs/profile";
import { JobsFit } from "./JobsFit";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; draft: Draft; profile: LeanProfile; onBack: () => void };

/** Xác nhận từng giả thuyết AI đoán về công ty. Chỉ giả thuyết "Đúng" mới được dùng khi viết thư. */
export function JobsGuess({ jobs, draft, profile, onBack }: Props) {
  const [work, setWork] = useState(draft); // bản đang sửa; chỉ lưu khi bấm Tiếp
  const [editing, setEditing] = useState<{ i: number; text: string } | null>(null);
  const [mine, setMine] = useState<string | null>(null);
  const reading = work.reading;
  const confirmed = work.hypotheses.some((h) => h.status === "confirmed");
  if (!reading) {
    // Bản chưa có kết quả đọc tin (không xảy ra khi tạo bình thường): đừng để màn trắng không có lối ra.
    return (
      <main className="page jobs">
        <Header title="Họ cần gì?" onBack={onBack} />
        <div className="stack">
          <p>Bản này chưa đọc tin. Soạn lại từ tin tuyển dụng.</p>
          <button type="button" className="secondary" onClick={onBack}>Quay lại danh sách</button>
        </div>
      </main>
    );
  }

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void jobs.run(() => jobs.saveDraft(work)); }}>
      <Header title="Họ cần gì?" onBack={onBack} />
      <div className="stack">
        <section className="card">
          <h2 className="jobs__question">{work.role || "Vị trí chưa rõ"}</h2>
          <p className="jobs__text">{work.company || "Chưa rõ công ty"}</p>
          {reading.must.length > 0 && <p className="jobs__text">Yêu cầu: {reading.must.join(" · ")}</p>}
        </section>
        <details className="card">
          <summary>Nguyên văn tin</summary>
          <p className="jobs__text">{work.ad}</p>
        </details>
        <JobsFit ad={work.ad} profile={profile} />
        {(reading.aiNotice || mentionsAi(work.ad)) && <p className="warning" role="status">Tin hỏi việc dùng AI. Hãy khai trung thực.</p>}

        {work.hypotheses.map((h, i) => (
          <section key={i} className="card" aria-label={`Giả thuyết ${i + 1}`}>
            <p className="hint">{h.byUser ? "Điều bạn biết" : "AI đoán, chưa chắc"}</p>
            {editing?.i === i ? (
              <>
                <label><span className="visually-hidden">Sửa giả thuyết</span>
                  <AutoText rows={3} maxLength={MAX_HYPOTHESIS} value={editing.text} onChange={(e) => setEditing({ i, text: e.target.value })} />
                </label>
                <div className="actions">
                  <button type="button" onClick={() => { setWork(setHypothesis(work, i, { text: editing.text, status: "confirmed" })); setEditing(null); }}>Lưu và xác nhận</button>
                  <button type="button" className="plain" onClick={() => setEditing(null)}>Hủy</button>
                </div>
              </>
            ) : (
              <>
                <p className="jobs__text">{h.text}</p>
                <p role="status" className="hint">{h.status === "confirmed" ? "Đã xác nhận" : h.status === "dropped" ? "Đã bỏ" : "Chưa xác nhận"}</p>
                <div className="jobs__row">
                  <button type="button" className={h.status === "confirmed" ? "" : "secondary"} aria-pressed={h.status === "confirmed"} onClick={() => setWork(setHypothesis(work, i, { status: "confirmed" }))}>Đúng</button>
                  <button type="button" className="secondary" onClick={() => setEditing({ i, text: h.text })}>Sửa</button>
                  <button type="button" className="danger" aria-pressed={h.status === "dropped"} onClick={() => setWork(setHypothesis(work, i, { status: "dropped" }))}>Bỏ</button>
                </div>
              </>
            )}
          </section>
        ))}

        {mine === null ? (
          work.hypotheses.length < MAX_HYPOTHESES && <button type="button" className="secondary" onClick={() => setMine("")}>Thêm điều bạn biết</button>
        ) : (
          <section className="card">
            <label>Điều bạn biết về công ty hay vị trí này
              <textarea rows={3} maxLength={MAX_HYPOTHESIS} value={mine} onChange={(e) => setMine(e.target.value)} />
            </label>
            <div className="actions">
              <button type="button" disabled={mine.trim() === ""} onClick={() => { setWork(addHypothesis(work, mine)); setMine(null); }}>Thêm</button>
              <button type="button" className="plain" onClick={() => setMine(null)}>Hủy</button>
            </div>
          </section>
        )}

        <label>
          Ngôn ngữ của thư và CV
          <select value={work.lang} onChange={(e) => setWork(setLang(work, e.target.value as Lang))}>
            {(Object.keys(LANG_LABEL) as Lang[]).map((lang) => <option key={lang} value={lang}>{LANG_LABEL[lang]}</option>)}
          </select>
        </label>
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || !confirmed}>Tiếp</button>
        {!confirmed && <p className="hint">Xác nhận ít nhất một điều để tiếp tục.</p>}
      </div>
    </form>
  );
}
