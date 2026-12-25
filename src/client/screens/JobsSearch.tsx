import { useState } from "react";
import type { Analysis } from "../../jobs/prompts";
import { MAX_SCORED, type Score, parseScores, scoreMessages } from "../../jobs/scoring";
import { EU, queryChoices, type SearchResult } from "../../jobs/search";
import { type Tracker, type TrackStatus, track, untrack } from "../../jobs/tracker";
import { scoresSchema } from "../../jobs/schemas";
import { AiWaiting, useAiWait } from "../AiWait";
import { liveScores } from "../aiPreview";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { type ListedAd, localDay, scoreNotice, type Seed, seedFor, sourceNote, visibleAds } from "../jobsList";
import { searchJobs } from "../jobsSearch";
import type { Jobs } from "../useJobs";
import { JobsAdCard } from "./JobsAdCard";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

const MAX_QUERY = 60;
const ANYWHERE = "";
const REGION_LABEL: Record<string, string> = { [ANYWHERE]: "Cả nước Đức", [EU]: "Cả EU" };

type Props = {
  jobs: Jobs; ai: AiConfig; profile: Analysis; tracker: Tracker | undefined;
  onBack: () => void;
  /** Lối ra khi AI hỏng mãi: Thử lại không bao giờ được. */
  onChangeAi: () => void;
  onCompose: (seed: Seed) => void;
};

/** Tìm tin theo hồ sơ gọn. Chỉ chức danh, nơi và cờ từ xa đi tới server; kỹ năng, lương... ở lại máy. */
export function JobsSearch({ jobs, ai, profile, tracker, onBack, onChangeAi, onCompose }: Props) {
  const choices = queryChoices(profile.profile);
  const [title, setTitle] = useState(choices.titles[0] ?? "");
  const [region, setRegion] = useState(choices.regions[0] ?? ANYWHERE);
  const [remoteOnly, setRemoteOnly] = useState(choices.remoteOnly);
  const [result, setResult] = useState<SearchResult | null>(null);
  // Điểm theo `id` tin (không theo vị trí): bấm "Bỏ qua" làm tin biến mất khỏi danh sách và dồn vị trí, điểm không được lệch sang tin khác.
  // Không lưu đâu cả: tìm lại thì mất.
  const [scores, setScores] = useState<Map<string, Score>>(new Map());
  const [scoreFailed, setScoreFailed] = useState(false);
  const [scoring, setScoring] = useState<string[]>([]); // id các tin đang chờ điểm, theo thứ tự đã gửi
  const wait = useAiWait();
  const today = localDay(new Date());

  const query = title.trim();
  const view = visibleAds(result?.ads ?? [], tracker);
  const toScore = view.ads.slice(0, MAX_SCORED);

  const search = () => jobs.run(async () => {
    setResult(null);
    setScores(new Map());
    setScoreFailed(false);
    setResult(await searchJobs({ title: query, region, remoteOnly }));
  });

  // Điểm của mục nào AI viết xong thì hiện ngay; chỉ bản đọc cuối được giữ.
  const live = wait.since === null ? null : liveScores(wait.texts.main ?? "", scoring);

  const score = () => jobs.run(() => wait.run(async ({ ask, signal }) => {
    const sent = toScore; // chụp lại: danh sách có thể đổi trong lúc chờ AI
    setScoring(sent.map((ad) => ad.id));
    setScoreFailed(false);
    try {
      const parsed = parseScores(await ask(ai, scoreMessages(profile.profile, sent), scoresSchema), sent.length);
      if (!parsed || parsed.size === 0) throw userError("AI trả lời lỗi. Bấm Thử lại.");
      setScores(new Map([...parsed].map(([position, s]) => [sent[position]!.id, s] as const)));
    } catch (error) {
      setScoreFailed(!signal.aborted);
      throw error;
    }
  }));

  const mark = (ad: ListedAd, status: TrackStatus) => jobs.run(async () => {
    const same = tracker?.items.find((item) => item.id === ad.id)?.status === status;
    // "Đã nộp" là bản ghi quan trọng: chạm lại (kể cả chạm đôi) không được xóa nó. Muốn xóa thì dùng "Xóa khỏi danh sách" ở màn Theo dõi.
    if (same && status === "applied") return;
    await jobs.save("tracker", same && tracker ? untrack(tracker, ad.id) : track(tracker, ad, status, today));
  });

  const notes = (result?.sources ?? []).map(sourceNote).filter((note): note is string => note !== null);

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); if (query) void search(); }}>
      <Header title="Tìm việc hợp" onBack={onBack} />
      <div className="stack">
        <section className="card jobs__lean">
          {choices.titles.length > 0 && (
            <div role="radiogroup" aria-labelledby="jobs-pick-title" className="jobs__field">
              <b id="jobs-pick-title">Chức danh trong hồ sơ</b>
              <div className="jobs__chips">
                {choices.titles.map((t, i) => (
                  <label key={i} className="jobs__chip">
                    <input type="radio" name="jobs-title" checked={title === t} onChange={() => setTitle(t)} />
                    <span>{t}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <label>
            Chức danh muốn tìm
            <input value={title} maxLength={MAX_QUERY} onChange={(e) => setTitle(e.target.value)} placeholder="ví dụ Backend Developer" autoComplete="off" />
          </label>
          <div role="radiogroup" aria-labelledby="jobs-pick-region" className="jobs__field">
            <b id="jobs-pick-region">Nơi làm việc</b>
            <div className="jobs__chips">
              {[...new Set([ANYWHERE, EU, ...choices.regions])].map((r, i) => (
                <label key={i} className="jobs__chip">
                  <input type="radio" name="jobs-region" checked={region === r} onChange={() => setRegion(r)} />
                  <span>{REGION_LABEL[r] ?? r}</span>
                </label>
              ))}
            </div>
            {region === EU && <p className="hint">Hiện có tin ở Đức, Pháp, Hà Lan.</p>}
          </div>
          <label className="jobs__chip">
            <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} />
            <span>Chỉ việc từ xa</span>
          </label>
        </section>
        <p className="hint">Server chỉ nhận chức danh, nơi, từ xa để lọc, không lưu.</p>{/* TODO: khi bật Adzuna (PR 4), câu này phải nêu Adzuna là bên nhận chức danh và nơi. */}
        <button type="submit" disabled={jobs.busy || !query}>{jobs.busy && !result ? "Đang tìm…" : "Tìm"}</button>
        <JobsProblem jobs={jobs} />

        {notes.map((note) => <p key={note} className="warning" role="status">{note}</p>)}
        {result && view.ads.length === 0 && <p role="status">Chưa có tin hợp. Thử chức danh ngắn hơn hoặc bỏ nơi.</p>}
        {view.hidden > 0 && <p className="hint" role="status">Đã ẩn {view.hidden} tin bạn bỏ qua</p>}
        {toScore.length > 0 && (
          <div className="jobs__ai">
            <p className="hint">{scoreNotice(toScore.length)}</p>
            <div className="actions">
              <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void score()}>{scoreFailed ? "Thử lại" : "Chấm bằng AI"}</button>
              {scoreFailed && !jobs.busy && <button type="button" className="secondary" onClick={onChangeAi}>Đổi AI</button>}
            </div>
            <AiWaiting wait={wait} label={`AI đang chấm: ${live?.size ?? 0}/${scoring.length} tin đã có điểm`} />
            {live && live.size > 0 && <p className="hint">Bản nháp đang viết, chưa kiểm</p>}
          </div>
        )}
        {view.ads.map((ad) => <JobsAdCard key={ad.id} ad={ad} today={today} busy={jobs.busy} score={live?.get(ad.id) ?? scores.get(ad.id)} draft={live?.has(ad.id)} onStatus={(status) => void mark(ad, status)} onCompose={() => onCompose(seedFor(ad, result?.full?.[ad.id]))} />)}
      </div>
    </form>
  );
}
