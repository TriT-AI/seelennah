import { useState } from "react";
import { MAX_DRAFTS } from "../../jobs/draft";
import type { Analysis } from "../../jobs/prompts";
import { type Ask, AskScreen } from "../Ask";
import { draftStep } from "../draftFlow";
import type { AiConfig, JobStore } from "../jobs";
import type { Jobs } from "../useJobs";
import { JobsAd } from "./JobsAd";
import { JobsContact } from "./JobsContact";
import { JobsGuess } from "./JobsGuess";
import { JobsProblem } from "./JobsProblem";
import { JobsReview } from "./JobsReview";
import { JobsStory } from "./JobsStory";
import { JobsWrite } from "./JobsWrite";
import { Header } from "./Welcome";

type View = { k: "list" } | { k: "contact" } | { k: "ad" } | { k: "edit"; id: string };
type Props = { jobs: Jobs; store: JobStore; ai: AiConfig; cv: string; profile: Analysis; onBack: () => void };

const dateOf = (ms: number) => new Date(ms).toLocaleDateString("vi-VN");

/** Soạn hồ sơ: danh sách bản soạn và các bước của một bản (đọc tin, giả thuyết, chuyện, viết, xem lại, xuất). */
export function JobsDrafts({ jobs, store, ai, cv, profile, onBack }: Props) {
  const [view, setView] = useState<View>({ k: "list" });
  const [ask, setAsk] = useState<Ask | null>(null);
  const qa = store.data.answers?.qa ?? [];
  const items = store.data.drafts?.items ?? [];
  const list = () => setView({ k: "list" });

  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;

  if (view.k === "contact") return <JobsContact key={jobs.revision} jobs={jobs} saved={store.data.contact} onBack={list} onDone={list} />;
  if (view.k === "ad") return <JobsAd jobs={jobs} ai={ai} count={items.length} onBack={list} onCreated={(id) => setView({ k: "edit", id })} />;

  if (view.k === "edit") {
    const draft = store.drafts[view.id];
    if (!draft) return <Missing onBack={list} />; // đã xóa, hoặc đọc không được
    const step = draftStep(draft, qa);
    const back = list;
    const key = `${draft.id}:${jobs.revision}`;
    if (step === "ad" || step === "guess") return <JobsGuess key={key} jobs={jobs} draft={draft} onBack={back} />;
    if (step === "story") return <JobsStory key={key} jobs={jobs} ai={ai} draft={draft} qa={qa} onBack={back} />;
    if (step === "write") return <JobsWrite key={key} jobs={jobs} ai={ai} cv={cv} qa={qa} profile={profile.profile} draft={draft} onBack={back} />;
    if (step === "review") return <JobsReview key={key} jobs={jobs} ai={ai} cv={cv} qa={qa} profile={profile.profile} draft={draft} onBack={back} />;
    return (
      <main className="page jobs">
        <Header title={draft.role || "Bản soạn"} onBack={back} />
        <div className="stack">
          <p>Bản soạn đã xem xong. Phần xuất file PDF và Word sẽ có ở bước kế tiếp.</p>
          <button type="button" className="secondary" onClick={() => void jobs.run(() => jobs.saveDraft({ ...draft, reviewedAt: null, updatedAt: Date.now() }))}>Xem lại</button>
        </div>
      </main>
    );
  }

  const remove = (id: string, label: string) => setAsk({
    title: "Xóa bản soạn?", text: `Bản soạn “${label}” bị xóa khỏi server và máy này. Không khôi phục được.`, action: "Xóa bản soạn",
    run: async () => { await jobs.deleteDraft(id); setAsk(null); },
  });

  return (
    <main className="page jobs">
      <Header title="Soạn hồ sơ" onBack={onBack} />
      <div className="stack">
        {!store.data.contact && <p className="warning" role="status">Chưa có thông tin liên hệ. Điền trước khi xuất file.</p>}
        <div className="actions">
          <button type="button" disabled={items.length >= MAX_DRAFTS} onClick={() => setView({ k: "ad" })}>Soạn cho một tin mới</button>
          <button type="button" className="secondary" onClick={() => setView({ k: "contact" })}>Thông tin liên hệ</button>
        </div>
        {items.length >= MAX_DRAFTS && <p className="hint">Đã có {MAX_DRAFTS} bản soạn. Xóa bớt bản cũ để soạn thêm.</p>}
        {items.length === 0 && <p className="hint">Dán một tin tuyển dụng, AI của bạn giúp viết thư và CV khớp với tin đó. File PDF và Word được tạo ngay trên máy bạn.</p>}
        <JobsProblem jobs={jobs} />
        <ul className="jobs__list">
          {items.map((item) => {
            const label = item.role || "Chưa rõ vị trí";
            const broken = store.unreadableDrafts.includes(item.id);
            const missing = store.missingDrafts.includes(item.id);
            return (
              <li key={item.id} className="card">
                <p className="jobs__text"><strong>{label}</strong></p>
                <p className="jobs__text">{item.company} · {dateOf(item.updatedAt)}</p>
                {broken && <p className="warning" role="status">Máy này không đọc được bản này. Dữ liệu trên server vẫn nguyên.</p>}
                {missing && <p className="warning" role="status">Bản này không còn trên server.</p>}
                <div className="actions">
                  {!broken && !missing && <button type="button" onClick={() => setView({ k: "edit", id: item.id })}>Mở</button>}
                  {missing && <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void jobs.run(() => jobs.forgetDraft(item.id))}>Bỏ khỏi danh sách</button>}
                  {!broken && !missing && <button type="button" className="danger" onClick={() => remove(item.id, label)}>Xóa</button>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}

function Missing({ onBack }: { onBack: () => void }) {
  return (
    <main className="page jobs">
      <Header title="Bản soạn" onBack={onBack} />
      <div className="stack">
        <p>Không mở được bản soạn này.</p>
        <button type="button" className="secondary" onClick={onBack}>Quay lại danh sách</button>
      </div>
    </main>
  );
}
