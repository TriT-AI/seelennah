import { useState } from "react";
import { MAX_DRAFTS } from "../../jobs/draft";
import type { JobAd } from "../../jobs/ads";
import { addOrigin, originOf } from "../../jobs/origin";
import type { Analysis } from "../../jobs/prompts";
import { type Ask, AskScreen } from "../Ask";
import type { Companion } from "../companion";
import { draftStatus, hasTwin } from "../draftBrief";
import { draftStep } from "../draftFlow";
import type { AiConfig, JobStore } from "../jobs";
import { adLink, isSeedAd, type Seed } from "../jobsList";
import type { Jobs } from "../useJobs";
import { JobsAd } from "./JobsAd";
import { JobsContact } from "./JobsContact";
import { JobsDetail } from "./JobsDetail";
import { JobsExport } from "./JobsExport";
import { JobsGuess } from "./JobsGuess";
import { JobsProblem } from "./JobsProblem";
import { JobsReview } from "./JobsReview";
import { JobsStory } from "./JobsStory";
import { JobsUnreadable } from "./JobsUnreadable";
import { JobsWrite } from "./JobsWrite";
import { Header } from "./Welcome";

type View = { k: "list" } | { k: "contact" } | { k: "ad"; /** Tự bấm "Soạn cho một tin mới": ô trống, không điền tin đã mở trước đó. */ blank?: true } | { k: "detail"; id: string } | { k: "edit"; id: string; review?: true };
type Props = { jobs: Jobs; store: JobStore; ai: AiConfig; cv: string; profile: Analysis; onBack: () => void; companion?: Companion | null; /** Mở thẳng màn dán tin, điền sẵn từ một tin đã tìm được. */ seed?: Seed; /** Mở màn kể chuyện khi chưa có chuyện nào để viết. */ onTell: () => void; /** Cách ghi "Đã nộp" cho tin gốc của một bản soạn; `undefined` khi không ghi được hay đã ghi rồi. */ appliedFor: (ad: JobAd) => (() => Promise<void>) | undefined; /** false: màn kể chuyện hay nối AI đang phủ lên trên. */ active: boolean };

const dateOf = (ms: number) => new Date(ms).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Soạn hồ sơ: danh sách bản soạn và các bước của một bản (đọc tin, giả thuyết, chuyện, viết, xem lại, xuất). */
export function JobsDrafts({ jobs, store, ai, cv, profile, onBack, companion, seed: given, onTell, appliedFor, active }: Props) {
  // Danh sách bản soạn không đọc được thì không tạo thêm được: rơi về danh sách để người dùng thấy cảnh báo.
  const [view, setView] = useState<View>(() => (given && !store.unreadable.includes("drafts") ? { k: "ad" } : { k: "list" }));
  const [ask, setAsk] = useState<Ask | null>(null);
  const [writing, setWriting] = useState<string | null>(null); // bản vừa bấm "Viết với chuyện này": màn viết chạy luôn một lần
  const [fromSeed, setFromSeed] = useState<string | null>(null); // bản soạn của đúng tin trong `seed`
  const seed = view.k === "ad" && view.blank ? undefined : given;
  const qa = store.data.answers?.qa ?? [];
  const items = [...(store.data.drafts?.items ?? [])].sort((a, b) => b.updatedAt - a.updatedAt); // bản vừa làm nằm trên
  const list = () => setView({ k: "list" });
  // Ưu tiên bản đã lưu; `seed` đỡ cho lúc chưa ghi được (mất mạng) hay bản soạn làm từ trước khi app biết nhớ tin gốc.
  const origin = (id: string): JobAd | null => originOf(store.data.settings?.origins, id) ?? (fromSeed === id && given ? given.job : null);
  const created = async (id: string, text: string) => {
    if (seed && isSeedAd(text, seed)) {
      setFromSeed(id);
      const origins = store.data.settings?.origins ?? [];
      if (originOf(origins, id)?.url !== seed.job.url) {
        // Chỉ là đường tắt: ghi hỏng thì bản soạn vẫn dùng được, phiên này vẫn có link.
        await jobs.save("settings", { origins: addOrigin(origins, id, seed.job, items.map((item) => item.id)) }).catch(() => undefined);
      }
    }
    setView({ k: "edit", id });
  };
  const indexBad = store.unreadable.includes("drafts");
  const contactBad = store.unreadable.includes("contact");
  // Ô hỏng: lối ra là xóa đúng ô đó (sau khi hỏi), không ghi đè. Xem discardUnreadable.
  const discard = (name: "contact" | "drafts") => setAsk({
    title: name === "drafts" ? "Xóa danh sách bản soạn?" : "Xóa thông tin liên hệ cũ?",
    text: name === "drafts"
      ? "Xóa danh sách, bản cũ không mở lại được. Giải phóng chỗ: “Xóa dữ liệu Tìm việc”. Không khôi phục được."
      : "Xóa liên hệ trên server, nhập lại sau. Không khôi phục được.",
    action: name === "drafts" ? "Xóa danh sách" : "Xóa thông tin liên hệ",
    run: async () => { await jobs.discard(name); setAsk(null); },
  });

  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;

  if (view.k === "contact" && contactBad) return <JobsUnreadable what="thông tin liên hệ" onDiscard={() => discard("contact")} onBack={list} />;
  if (view.k === "contact") return <JobsContact key={jobs.revision} jobs={jobs} saved={store.data.contact} onBack={list} onDone={list} />;
  if (view.k === "ad") return <JobsAd jobs={jobs} ai={ai} profile={profile.profile} count={items.length} drafts={store.drafts} seed={seed} onBack={seed ? onBack : list} onCreated={created} />;

  const remove = (id: string, label: string) => setAsk({
    title: "Xóa bản soạn?", text: `Bản soạn “${label}” bị xóa ở server và máy này. Không khôi phục được.`, action: "Xóa bản soạn",
    run: async () => { await jobs.deleteDraft(id); setAsk(null); list(); },
  });

  if (view.k === "detail") {
    const draft = store.drafts[view.id];
    if (!draft) return <Missing onBack={list} />;
    const from = origin(draft.id);
    return (
      <JobsDetail link={from && adLink(from)} draft={draft} cv={cv} qa={qa} profile={profile.profile} onBack={list}
        onOpen={() => setView({ k: "edit", id: draft.id })} onDelete={() => remove(draft.id, draft.role || "Chưa rõ vị trí")} />
    );
  }

  if (view.k === "edit") {
    const draft = store.drafts[view.id];
    if (!draft) return <Missing onBack={list} />; // đã xóa, hoặc đọc không được
    const step = draftStep(draft, qa, view.review === true);
    const back = list;
    const key = `${draft.id}:${jobs.revision}`;
    if (step === "ad" || step === "guess") return <JobsGuess key={key} jobs={jobs} draft={draft} profile={profile.profile} onBack={back} />;
    if (step === "story") return <JobsStory key={key} jobs={jobs} ai={ai} cv={cv} profile={profile.profile} draft={draft} qa={qa} onBack={back} active={active} onTell={onTell} onWrite={(now) => setWriting(now ? draft.id : null)} />;
    if (step === "write") return <JobsWrite key={key} jobs={jobs} ai={ai} cv={cv} qa={qa} profile={profile.profile} draft={draft} onBack={back} start={writing === draft.id} onStarted={() => setWriting(null)} />;
    if (step === "review") return <JobsReview key={key} jobs={jobs} ai={ai} cv={cv} qa={qa} profile={profile.profile} draft={draft} contact={store.data.contact} onBack={back} onSaved={() => setView({ k: "edit", id: draft.id })} />;
    const from = origin(draft.id);
    return (
      <JobsExport key={key} jobs={jobs} draft={draft} contact={store.data.contact} cv={cv} qa={qa} profile={profile.profile} companion={companion} link={from && adLink(from)} onApplied={from ? appliedFor(from) : undefined}
        onBack={back} onContact={() => setView({ k: "contact" })} onReview={() => setView({ k: "edit", id: draft.id, review: true })} />
    );
  }

  const discardDraft = (id: string, label: string) => setAsk({
    title: "Xóa bản không đọc được?", text: `Bản “${label}” bị xóa hẳn. Không khôi phục được.`, action: "Xóa bản soạn",
    run: async () => { await jobs.discard(`draft:${id}`); setAsk(null); },
  });

  const sweep = () => setAsk({
    title: `Dọn ${store.orphans} ô không còn dùng?`,
    text: "Bản lưu dở hoặc thuộc danh sách đã xóa, không mở lại được. Bản máy khác đang lưu dở có thể mất. Không khôi phục được.",
    action: "Dọn", run: async () => { await jobs.sweep(); setAsk(null); },
  });

  return (
    <main className="page jobs">
      <Header title="Soạn hồ sơ" onBack={onBack} />
      <div className="stack">
        {indexBad && (
          <>
            <p className="warning" role="alert">Máy này không đọc được danh sách bản soạn. CV, hồ sơ, server vẫn nguyên.</p>
            <p className="hint">Dùng máy còn mở được, hoặc xóa danh sách để soạn lại.</p>
            <button type="button" className="danger" onClick={() => discard("drafts")}>Xóa danh sách bản soạn</button>
          </>
        )}
        {store.orphans > 0 && (
          <>
            <p className="warning" role="status">Có {store.orphans} ô dữ liệu cũ không còn dùng, đang chiếm chỗ lưu.</p>
            <button type="button" className="secondary" disabled={jobs.busy} onClick={sweep}>Dọn {store.orphans} ô không còn dùng</button>
          </>
        )}
        {contactBad && <p className="warning" role="alert">Không đọc được liên hệ. Mở “Thông tin liên hệ” để nhập lại.</p>}
        {!store.data.contact && !contactBad && <p className="warning" role="status">Điền thông tin liên hệ trước khi xuất file.</p>}
        <div className="actions">
          <button type="button" disabled={indexBad || items.length >= MAX_DRAFTS} onClick={() => setView({ k: "ad", blank: true })}>Soạn cho một tin mới</button>
          <button type="button" className="secondary" onClick={() => setView({ k: "contact" })}>Thông tin liên hệ</button>
        </div>
        {items.length >= MAX_DRAFTS && <p className="hint">Đã có {MAX_DRAFTS} bản soạn. Xóa bớt bản cũ để soạn thêm.</p>}
        {items.length === 0 && <p className="hint">Dán tin tuyển dụng, AI viết thư và CV khớp tin.</p>}
        <JobsProblem jobs={jobs} />
        <ul className="jobs__drafts">
          {items.map((item) => {
            const label = item.role || "Chưa rõ vị trí";
            const broken = store.unreadableDrafts.includes(item.id);
            const missing = store.missingDrafts.includes(item.id);
            const draft = store.drafts[item.id];
            const status = draft && draftStatus(draft, qa);
            const must = draft?.reading?.must ?? [];
            return (
              <li key={item.id} className="card">
                <p className="jobs__text"><strong>{label}</strong></p>
                <p className="jobs__text">{item.company || "Chưa rõ công ty"}</p>
                {must.length > 0 && <p className="hint jobs__clamp">Cần: {must.join(" · ")}</p>}
                {status && <p className={status.ready ? "jobs__state jobs__state--ready" : "jobs__state"}>{status.text}</p>}
                <p className="hint">Sửa {dateOf(item.updatedAt)}{draft && hasTwin(draft, store.drafts) ? ". Trùng tin với bản khác" : ""}</p>
                {broken && <p className="warning" role="status">Máy này không đọc được bản này. Dùng máy còn mở được.</p>}
                {missing && <p className="warning" role="status">Bản này không còn trên server.</p>}
                <div className="jobs__row">
                  {!broken && !missing && <button type="button" onClick={() => setView({ k: "edit", id: item.id })}>Mở</button>}
                  {broken && <button type="button" className="danger" disabled={jobs.busy} onClick={() => discardDraft(item.id, label)}>Xóa bản không đọc được</button>}
                  {missing && <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void jobs.run(() => jobs.forgetDraft(item.id))}>Bỏ khỏi danh sách</button>}
                  {!broken && !missing && <button type="button" className="secondary" onClick={() => setView({ k: "detail", id: item.id })}>Chi tiết</button>}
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
