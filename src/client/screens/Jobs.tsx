import { useState } from "react";
import { type Analysis, MAX_QUESTIONS } from "../../jobs/prompts";
import { type Ask, AskScreen } from "../Ask";
import { stepOf } from "../jobsFlow";
import { profileLines } from "../profileForm";
import { type Jobs, useJobs } from "../useJobs";
import { JobsAi } from "./JobsAi";
import { JobsAsk } from "./JobsAsk";
import { JobsCv } from "./JobsCv";
import { JobsProfile } from "./JobsProfile";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Mode = "ai" | "cv" | "profile" | "ask";
type Props = { userId: string; onBack: () => void };

/** Tìm việc: nối AI, dán CV, hồ sơ, hỏi thêm. Bước kế tiếp suy ra từ dữ liệu đang có (stepOf). */
export function JobsScreen({ userId, onBack }: Props) {
  const jobs = useJobs(userId);
  const [mode, setMode] = useState<Mode | null>(null); // người dùng tự mở lại một bước từ màn tổng quan
  const [ask, setAsk] = useState<Ask | null>(null);
  const [info, setInfo] = useState<string | null>(null); // lời nhắn ngắn trên màn tổng quan (ví dụ: dừng hỏi vì hết chỗ lưu)
  const { store } = jobs;

  if (jobs.loadError) {
    return (
      <main className="page jobs">
        <Header title="Tìm việc" onBack={onBack} />
        <div className="stack">
          <p className="error" role="alert">{jobs.loadError}</p>
          <button type="button" onClick={jobs.reload}>Thử lại</button>
        </div>
      </main>
    );
  }
  if (!store) return <main className="page jobs" aria-busy="true"><Header title="Tìm việc" onBack={onBack} /></main>;
  // Có ô máy này không đọc được thì chỉ cho xem thông báo: mọi nút ghi đều bị bỏ, để không đè lên dữ liệu thật trên server.
  if (store.unreadable.length > 0) {
    return (
      <main className="page jobs">
        <Header title="Tìm việc" onBack={onBack} />
        <div className="stack">
          <p className="warning" role="alert">Không đọc được dữ liệu Tìm việc trên máy này. Dữ liệu trên server vẫn nguyên.</p>
          <button type="button" className="secondary" onClick={onBack}>Quay lại</button>
        </div>
      </main>
    );
  }
  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;

  const { data } = store;
  const step = stepOf(data);
  const back = mode ? () => setMode(null) : onBack;
  const done = (note?: string) => { setMode(null); setInfo(note ?? null); };

  // Mỗi bước kiểm lại dữ liệu nó cần: mở lại một bước khi thiếu dữ liệu thì rơi về bước suy ra từ dữ liệu.
  const view = mode ?? step;
  if (view === "ai" || !data.ai) return <JobsAi key={jobs.revision} jobs={jobs} saved={data.ai} onBack={back} onDone={done} />;
  if (view === "cv" || data.cv === undefined || data.cv.trim() === "") return <JobsCv key={jobs.revision} jobs={jobs} initial={data.cv} onBack={back} onDone={done} />;
  if (!data.profile) return <JobsProfile jobs={jobs} ai={data.ai} cv={data.cv} onBack={back} onDone={done} onEditCv={() => setMode("cv")} />;
  if (view === "profile") return <JobsProfile jobs={jobs} ai={data.ai} cv={data.cv} existing={data.profile} onBack={back} onDone={done} />;
  if (view === "ask") return <JobsAsk jobs={jobs} ai={data.ai} cv={data.cv} profile={data.profile} answers={data.answers} onBack={back} onDone={done} />;
  return (
    <Overview jobs={jobs} info={info} profile={data.profile} count={data.answers?.qa.length ?? 0} onBack={onBack} onMode={setMode}
      onWipe={() => setAsk({
        title: "Xóa dữ liệu Tìm việc?",
        text: "AI, token, CV, hồ sơ và các câu trả lời bị xóa khỏi server và khỏi máy này. Không khôi phục được.",
        action: "Xóa dữ liệu Tìm việc",
        run: async () => { await jobs.wipe(); setMode(null); setAsk(null); },
      })} />
  );
}

function Overview({ jobs, info, profile, count, onBack, onMode, onWipe }: { jobs: Jobs; info: string | null; profile: Analysis; count: number; onBack: () => void; onMode: (mode: Mode) => void; onWipe: () => void }) {
  return (
    <main className="page jobs">
      <Header title="Tìm việc" onBack={onBack} />
      <div className="stack">
        <section className="card">
          <h2>Về bạn</h2>
          <p className="jobs__text">{profile.summary}</p>
        </section>
        <section className="card">
          <h2>Hồ sơ gọn</h2>
          <dl className="jobs__lines">
            {profileLines(profile.profile).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <p className="hint">Đã trả lời {count}/{MAX_QUESTIONS} câu hỏi thêm.</p>
        {info && <p className="note" role="status">{info}</p>}
        <JobsProblem jobs={jobs} />
        <div className="actions">
          <button type="button" onClick={() => onMode("profile")}>Sửa hồ sơ</button>
          {count < MAX_QUESTIONS && <button type="button" className="secondary" onClick={() => onMode("ask")}>Hỏi thêm</button>}
          <button type="button" className="secondary" onClick={() => onMode("ai")}>Đổi AI</button>
          <button type="button" className="danger" onClick={onWipe}>Xóa dữ liệu Tìm việc</button>
        </div>
      </div>
    </main>
  );
}
