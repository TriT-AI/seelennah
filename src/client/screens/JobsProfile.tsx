import { useEffect, useRef } from "react";
import { analysisMessages, parseAnalysis, type Analysis } from "../../jobs/prompts";
import { analysisSchema } from "../../jobs/schemas";
import { AutoText } from "../AutoText";
import { AiWaiting, useAiWait } from "../AiWait";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { formatCount } from "../jobsFlow";
import { forgetKept, useKept } from "../kept";
import { CONTRACT, LEVELS, MAX_SUMMARY, REMOTE, SENIORITY, WORK_AUTH, type ProfileForm, formToProfile, profileToForm } from "../profileForm";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = {
  jobs: Jobs; ai: AiConfig; cv: string;
  /** Có sẵn hồ sơ: chỉ sửa, không gọi AI. */
  existing?: Analysis;
  onBack?: () => void; onDone: () => void; onEditCv?: () => void;
  /** Lối ra khi AI hỏng mãi (token bị thu hồi, hết hạn mức, model quá nhỏ...): Thử lại không bao giờ được. */
  onChangeAi?: () => void;
};

/** Phân tích CV bằng AI (nếu chưa có hồ sơ), rồi cho sửa tóm tắt và hồ sơ gọn trước khi lưu. */
export function JobsProfile({ jobs, ai, cv, existing, onBack, onDone, onEditCv, onChangeAi }: Props) {
  const [draft, setDraft] = useKept<Analysis | null>("jobs.analysis", existing ? JSON.stringify(existing) : cv, () => existing ?? null);
  const started = useRef(false);
  const wait = useAiWait();

  const analyze = () => jobs.run(() => wait.run(async ({ ask }) => {
    const reply = parseAnalysis(await ask(ai, analysisMessages(cv), analysisSchema));
    if (!reply) throw userError("AI trả lời lỗi. Bấm Thử lại."); // không ghi gì
    setDraft(reply);
  }));
  useEffect(() => {
    if (draft || started.current) return; // StrictMode chạy hiệu ứng hai lần: chỉ gọi AI một lần
    started.current = true;
    void analyze();
  }, []);

  if (!draft) {
    return (
      <main className="page jobs" aria-busy={jobs.busy}>
        <Header title="Phân tích CV" onBack={onBack} />
        <div className="stack">
          {!jobs.busy && <p>Chưa có kết quả phân tích.</p>}
          <AiWaiting wait={wait} label="AI đang đọc CV của bạn…" parts={[{ keys: ["summary"], title: "Tóm tắt" }]} />
          <JobsProblem jobs={jobs} />
          <button type="button" disabled={jobs.busy} onClick={() => void analyze()}>Thử lại</button>
          {onEditCv && <button type="button" className="secondary" disabled={jobs.busy} onClick={onEditCv}>Sửa CV</button>}
          {onChangeAi && <button type="button" className="secondary" disabled={jobs.busy} onClick={onChangeAi}>Đổi AI</button>}
        </div>
      </main>
    );
  }
  return <Editor key={jobs.revision} jobs={jobs} start={existing ?? draft} editing={existing !== undefined} onBack={onBack} onDone={onDone} />;
}

function Editor({ jobs, start, editing, onBack, onDone }: { jobs: Jobs; start: Analysis; editing: boolean; onBack?: () => void; onDone: () => void }) {
  const [form, setForm] = useKept<ProfileForm>("jobs.profile", JSON.stringify(start), () => profileToForm(start));
  const set = (patch: Partial<ProfileForm>) => setForm({ ...form, ...patch });
  const save = () => jobs.run(async () => {
    const result = formToProfile(form);
    if (!result.ok) throw userError(result.error);
    await jobs.save("profile", result.value);
    forgetKept("jobs.analysis", "jobs.profile");
    onDone();
  });
  const toggle = (value: string) => set({ contract: form.contract.includes(value) ? form.contract.filter((c) => c !== value) : [...form.contract, value] });

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Header title={editing ? "Sửa hồ sơ" : "Kiểm tra hồ sơ"} onBack={onBack} />
      <div className="stack">
        {!editing && <p className="hint">AI tóm từ CV. Sửa chỗ sai rồi lưu.</p>}
        <label>
          Tóm tắt về bạn
          <AutoText rows={3} maxLength={MAX_SUMMARY} value={form.summary} onChange={(e) => set({ summary: e.target.value })} />
          <span className="hint">{formatCount(form.summary.length)}/{formatCount(MAX_SUMMARY)}. Phần này chỉ nằm trên máy bạn.</span>
        </label>

        <section className="card jobs__lean">
          <h2>Hồ sơ gọn</h2>
          <p className="hint">Chỉ phần này có thể lên server (khi bật Tự động). Không có tên, liên lạc, nơi làm cũ.</p>
          <label>
            Chức danh muốn tìm
            <input value={form.titles} onChange={(e) => set({ titles: e.target.value })} placeholder="ví dụ Backend Developer, QA Engineer" autoComplete="off" />
            <span className="hint">Cách nhau bằng dấu phẩy, tối đa 5.</span>
          </label>
          <label>
            Kỹ năng
            <input value={form.skills} onChange={(e) => set({ skills: e.target.value })} placeholder="ví dụ TypeScript, SQL" autoComplete="off" />
            <span className="hint">Cách nhau bằng dấu phẩy, tối đa 30.</span>
          </label>
          <label>
            Nơi muốn làm việc
            <input value={form.regions} onChange={(e) => set({ regions: e.target.value })} placeholder="ví dụ Berlin, Bayern" autoComplete="off" />
            <span className="hint">Cách nhau bằng dấu phẩy, tối đa 5.</span>
          </label>
          <label>
            Tiếng Đức
            <Select value={form.de} options={LEVELS} onChange={(de) => set({ de })} />
          </label>
          <label>
            Tiếng Anh
            <Select value={form.en} options={LEVELS} onChange={(en) => set({ en })} />
          </label>
          <label>
            Cấp bậc
            <Select value={form.seniority} options={SENIORITY} onChange={(seniority) => set({ seniority })} />
          </label>
          <div role="group" aria-labelledby="jobs-contract" className="jobs__field">
            <b id="jobs-contract">Loại hợp đồng</b>
            <div className="jobs__chips">
              {CONTRACT.map(([value, label]) => (
                <label key={value} className="jobs__chip">
                  <input type="checkbox" checked={form.contract.includes(value)} onChange={() => toggle(value)} />
                  {label}
                </label>
              ))}
            </div>
          </div>
          <label>
            Làm từ xa
            <Select value={form.remote} options={REMOTE} onChange={(remote) => set({ remote })} />
          </label>
          <label>
            Lương tối thiểu (euro/năm, gross)
            <input value={form.salaryMin} onChange={(e) => set({ salaryMin: e.target.value })} inputMode="numeric" placeholder="ví dụ 55000" autoComplete="off" />
            <span className="hint">Số nguyên, để trống nếu chưa muốn nêu.</span>
          </label>
          <label>
            Được làm việc ở Đức
            <Select value={form.workAuth} options={WORK_AUTH} onChange={(workAuth) => set({ workAuth })} />
          </label>
        </section>

        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy}>{editing ? "Lưu hồ sơ" : "Lưu và tiếp tục"}</button>
      </div>
    </form>
  );
}

function Select({ value, options, onChange }: { value: string; options: readonly (readonly [string, string])[]; onChange: (value: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}
