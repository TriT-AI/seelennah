import { useState } from "react";
import { type Analysis, MAX_QUESTIONS } from "../../jobs/prompts";
import { type Ask, AskScreen } from "../Ask";
import { KEY_ELSEWHERE } from "../jobKey";
import { stepOf } from "../jobsFlow";
import { profileLines } from "../profileForm";
import { type Jobs, useJobs } from "../useJobs";
import { JobsAi } from "./JobsAi";
import { JobsAsk } from "./JobsAsk";
import { JobsCv } from "./JobsCv";
import { JobsProfile } from "./JobsProfile";
import { JobsProblem } from "./JobsProblem";
import { JobsSearch } from "./JobsSearch";
import { JobsTracker } from "./JobsTracker";
import { Header } from "./Welcome";

type Mode = "ai" | "cv" | "analyze" | "profile" | "ask" | "search" | "tracker";
type Props = { userId: string; onBack: () => void };

const WIPE_TEXT = "AI, token, CV, hồ sơ, các câu trả lời và bảng theo dõi bị xóa khỏi server và khỏi máy này. Không khôi phục được.";
// Máy không đọc được dữ liệu: người dùng xóa mà không xem lại được. Nói thẳng, vì xóa là mất luôn bản trên máy cũ.
const WIPE_BLIND = "Máy này không đọc được dữ liệu Tìm việc nên không cho bạn xem lại trước khi xóa. AI, token, CV, hồ sơ, các câu trả lời và bảng theo dõi bị xóa khỏi server, kể cả bản mà máy cũ còn đọc được. Không khôi phục được.";

/** Tìm việc: nối AI, dán CV, hồ sơ, hỏi thêm. Bước kế tiếp suy ra từ dữ liệu đang có (stepOf). */
export function JobsScreen({ userId, onBack }: Props) {
  const jobs = useJobs(userId);
  const [mode, setMode] = useState<Mode | null>(null); // người dùng tự mở lại một bước từ màn tổng quan
  const [resume, setResume] = useState<Mode | null>(null); // mở "Đổi AI" từ một bước khác: xong thì quay lại đúng bước đó
  const [ask, setAsk] = useState<Ask | null>(null);
  const [info, setInfo] = useState<string | null>(null); // lời nhắn ngắn trên màn tổng quan (ví dụ: dừng hỏi vì hết chỗ lưu)
  const { store } = jobs;

  // Xóa không cần khóa (server xóa mọi ô của người gọi), nên đây cũng là lối ra khi máy không đọc được gì.
  const askWipe = (text: string) => setAsk({
    title: "Xóa dữ liệu Tìm việc?", text, action: "Xóa dữ liệu Tìm việc",
    run: async () => { await jobs.wipe(); setMode(null); setResume(null); setAsk(null); },
  });
  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;

  if (jobs.loadError) {
    return (
      <main className="page jobs">
        <Header title="Tìm việc" onBack={onBack} />
        <div className="stack">
          <p className="error" role="alert">{jobs.loadError}</p>
          <button type="button" onClick={jobs.reload}>Thử lại</button>
          {jobs.loadError === KEY_ELSEWHERE && <WipeExit onWipe={() => askWipe(WIPE_BLIND)} />}
        </div>
      </main>
    );
  }
  if (!store) return <main className="page jobs" aria-busy="true"><Header title="Tìm việc" onBack={onBack} /></main>;
  // Có ô máy này không đọc được thì chỉ cho xem thông báo: mọi nút ghi đều bị bỏ, để không đè lên dữ liệu thật trên server.
  // Lối ra duy nhất là xóa hẳn (xóa không phải ghi đè: không có gì giả làm dữ liệu cũ), sau khi đã hỏi lại.
  if (store.unreadable.length > 0) {
    return (
      <main className="page jobs">
        <Header title="Tìm việc" onBack={onBack} />
        <div className="stack">
          <p className="warning" role="alert">Không đọc được dữ liệu Tìm việc trên máy này. Dữ liệu trên server vẫn nguyên.</p>
          <p className="hint">Nếu máy khác của bạn còn mở được Tìm việc, hãy dùng máy đó.</p>
          <button type="button" className="secondary" onClick={onBack}>Quay lại</button>
          <WipeExit onWipe={() => askWipe(WIPE_BLIND)} />
        </div>
      </main>
    );
  }

  const { data } = store;
  const step = stepOf(data);
  const back = mode ? () => setMode(null) : onBack;
  const done = (note?: string) => { setMode(null); setInfo(note ?? null); };
  const changeAi = () => { setResume(mode); setMode("ai"); };
  const afterAi = () => { setMode(resume); setResume(null); setInfo(null); };
  // Sửa CV khi đã có hồ sơ: CV đổi thì hồ sơ cũ không còn khớp, nên phân tích lại (người dùng vẫn được xem và sửa trước khi lưu).
  const afterCv = (changed: boolean) => (changed && data.profile ? setMode("analyze") : done());

  // Mỗi bước kiểm lại dữ liệu nó cần: mở lại một bước khi thiếu dữ liệu thì rơi về bước suy ra từ dữ liệu.
  const view = mode ?? step;
  if (view === "ai" || !data.ai) return <JobsAi key={jobs.revision} jobs={jobs} saved={data.ai} onBack={mode ? afterAi : onBack} onDone={afterAi} />;
  if (view === "cv" || data.cv === undefined || data.cv.trim() === "") return <JobsCv key={jobs.revision} jobs={jobs} initial={data.cv} onBack={back} onDone={afterCv} />;
  if (!data.profile || view === "analyze") {
    return <JobsProfile key="analyze" jobs={jobs} ai={data.ai} cv={data.cv} onBack={back} onDone={done} onEditCv={() => setMode("cv")} onChangeAi={changeAi} />;
  }
  if (view === "profile") return <JobsProfile jobs={jobs} ai={data.ai} cv={data.cv} existing={data.profile} onBack={back} onDone={done} />;
  if (view === "ask") return <JobsAsk jobs={jobs} ai={data.ai} cv={data.cv} profile={data.profile} answers={data.answers} onBack={back} onDone={done} onChangeAi={changeAi} />;
  if (view === "search") return <JobsSearch jobs={jobs} ai={data.ai} profile={data.profile} tracker={data.tracker} onBack={back} onChangeAi={changeAi} />;
  if (view === "tracker") return <JobsTracker jobs={jobs} tracker={data.tracker} dropped={store.dropped.tracker} onBack={back} />;
  return (
    <Overview jobs={jobs} info={info} profile={data.profile} count={data.answers?.qa.length ?? 0} tracked={data.tracker?.items.length ?? 0} onBack={onBack} onMode={setMode}
      onWipe={() => askWipe(WIPE_TEXT)} />
  );
}

/** Lối ra khi máy không đọc được dữ liệu Tìm việc: xóa hẳn để bắt đầu lại. */
function WipeExit({ onWipe }: { onWipe: () => void }) {
  return (
    <>
      <p className="hint">Không còn máy nào đọc được? Xóa dữ liệu Tìm việc để bắt đầu lại từ đầu.</p>
      <button type="button" className="danger" onClick={onWipe}>Xóa dữ liệu Tìm việc</button>
    </>
  );
}

function Overview({ jobs, info, profile, count, tracked, onBack, onMode, onWipe }: { jobs: Jobs; info: string | null; profile: Analysis; count: number; tracked: number; onBack: () => void; onMode: (mode: Mode) => void; onWipe: () => void }) {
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
          <button type="button" onClick={() => onMode("search")}>Tìm việc hợp</button>
          <button type="button" className="secondary" onClick={() => onMode("tracker")}>Đang theo dõi ({tracked})</button>
          <button type="button" className="secondary" onClick={() => onMode("profile")}>Sửa hồ sơ</button>
          <button type="button" className="secondary" onClick={() => onMode("cv")}>Sửa CV</button>
          {count < MAX_QUESTIONS && <button type="button" className="secondary" onClick={() => onMode("ask")}>Hỏi thêm</button>}
          <button type="button" className="secondary" onClick={() => onMode("ai")}>Đổi AI</button>
          <button type="button" className="danger" onClick={onWipe}>Xóa dữ liệu Tìm việc</button>
        </div>
      </div>
    </main>
  );
}
