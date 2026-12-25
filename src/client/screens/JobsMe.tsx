import { TARGET_STORIES, type interview } from "../../jobs/interview";
import type { JobData } from "../jobs";
import type { Step } from "../jobsFlow";
import { profileLines } from "../profileForm";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

export type Edit = "ai" | "cv" | "analyze" | "profile" | "ask";
type Props = {
  jobs: Jobs; data: JobData; step: Step; talk: ReturnType<typeof interview>;
  onEdit: (edit: Edit) => void; onBuild: () => void; onWipe: () => void; onBack: () => void;
};

/** Mọi thứ về bạn mà AI dùng: hồ sơ, CV, chuyện đã kể, AI đang nối. Chỉ hiện cái đã có. */
export function JobsMe({ jobs, data, step, talk, onEdit, onBuild, onWipe, onBack }: Props) {
  const { profile } = data;
  const left = TARGET_STORIES - talk.stories;
  return (
    <main className="page jobs">
      <Header title="Hồ sơ của bạn" onBack={onBack} />
      <div className="stack">
        <JobsProblem jobs={jobs} />
        {step !== "done" && (
          <>
            <p>AI đọc CV để xếp tin theo độ hợp và viết thư cho bạn. Làm một lần.</p>
            <button type="button" onClick={onBuild}>{data.ai ? "Làm tiếp hồ sơ" : "Tạo hồ sơ"}</button>
          </>
        )}
        {(profile || data.cv || data.ai) && (
          <div className="jobs__list">
            {profile && <button type="button" onClick={() => onEdit("profile")}>Sửa hồ sơ</button>}
            {data.ai && data.cv && <button type="button" onClick={() => onEdit("cv")}>Sửa CV</button>}
            {step === "done" && talk.canAddMore && <button type="button" onClick={() => onEdit("ask")}>Kể thêm chuyện</button>}
            {data.ai && <button type="button" onClick={() => onEdit("ai")}>Đổi AI</button>}
          </div>
        )}
        {step === "done" && <p className="hint">{left > 0 ? `Kể thêm ${left} chuyện để thư hay hơn.` : "Đủ chuyện để viết thư."}</p>}
        {profile && (
          <>
            <section className="card">
              <h2>Về bạn</h2>
              <p className="jobs__text">{profile.summary}</p>
            </section>
            <section className="card">
              <h2>Hồ sơ gọn</h2>
              <dl className="jobs__lines">
                {profileLines(profile.profile).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
            </section>
          </>
        )}
        {(data.ai || data.tracker) && <button type="button" className="danger" onClick={onWipe}>Xóa dữ liệu Tìm việc</button>}
      </div>
    </main>
  );
}
