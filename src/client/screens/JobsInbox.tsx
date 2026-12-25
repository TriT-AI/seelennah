import { useCallback, useEffect, useState } from "react";
import { track, type Tracker, type TrackStatus } from "../../jobs/tracker";
import { errorText } from "../errors";
import { dismissInbox, loadInbox } from "../jobsAuto";
import { adLink, formatPosted, type InboxEntry, localDay, mergeInbox, type Seed, seedFor } from "../jobsList";
import type { Jobs } from "../useJobs";
import { COMPOSE, STATUS_LABEL, SourceCredit } from "./JobsAdCard";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = {
  jobs: Jobs; userId: string; tracker: Tracker | undefined;
  /** Báo số tin còn lại cho màn tổng quan, chỉ sau khi hộp đã được mở (không tải ngầm). */
  onCount: (count: number) => void;
  onBack: () => void;
  onCompose: (seed: Seed) => void;
};

type Loaded = { entries: InboxEntry[]; dropped: number };
type State = { k: "loading" } | { k: "error"; message: string } | ({ k: "ok" } & Loaded);

/**
 * Hộp "Việc mới": kết quả server chấm hằng ngày, đã mở và kiểm lại ở máy (loadInbox). Chỉ tải khi mở màn này.
 * Mọi chữ (tiêu đề, công ty, lý do của AI) là dữ liệu không đáng tin: chỉ vẽ làm chữ trong JSX; link chỉ khi `adLink` đúng ở máy.
 * Quan tâm hay Bỏ qua: ghi vào bảng theo dõi (mã hóa) TRƯỚC, rồi mới xóa hộp trên server. Ghi bảng hỏng thì hộp còn nguyên, không mất tin;
 * xóa hộp hỏng thì tin vẫn nằm đó và bấm lại là xong (ghi bảng hai lần cùng trạng thái không đổi gì).
 */
export function JobsInbox({ jobs, userId, tracker, onCount, onBack, onCompose }: Props) {
  const [state, setState] = useState<State>({ k: "loading" });
  const today = localDay(new Date());

  const load = useCallback(() => {
    let live = true;
    setState({ k: "loading" });
    loadInbox(userId).then(
      ({ jobs: opened, dropped }) => {
        if (!live) return;
        const entries = mergeInbox(opened);
        setState({ k: "ok", entries, dropped });
        onCount(entries.length);
      },
      (error: unknown) => { if (live) setState({ k: "error", message: errorText(error) }); },
    );
    return () => { live = false; };
  }, [userId, onCount]);
  useEffect(load, [load]);

  const decide = (entry: InboxEntry, status: TrackStatus) => jobs.run(async () => {
    // "Đã nộp" là bản ghi quan trọng: không được hạ xuống Quan tâm hay Bỏ qua chỉ vì tin đó lại hiện trong hộp.
    const current = tracker?.items.find((item) => item.id === entry.ad.id)?.status;
    if (current !== "applied") await jobs.save("tracker", track(tracker, entry.ad, status, today));
    await dismissInbox(entry.ids);
    if (state.k !== "ok") return;
    const entries = state.entries.filter((e) => e.ad.id !== entry.ad.id);
    setState({ ...state, entries });
    onCount(entries.length);
  });

  return (
    <main className="page jobs">
      <Header title="Việc mới" onBack={onBack} />
      <div className="stack">
        <p className="hint">Chỉ máy bạn mở được hộp này.</p>
        <JobsProblem jobs={jobs} />
        {state.k === "loading" && <p role="status" aria-busy="true">Đang mở hộp…</p>}
        {state.k === "error" && (
          <>
            <p className="error" role="alert">{state.message}</p>
            <button type="button" onClick={load}>Thử lại</button>
          </>
        )}
        {state.k === "ok" && (
          <>
            {state.dropped > 0 && <p className="warning" role="status">{state.dropped} hộp không mở được hoặc không đúng khuôn nên đã bị bỏ qua.</p>}
            {state.entries.length === 0 && <p role="status">Chưa có tin mới. Cập nhật mỗi sáng giờ Đức.</p>}
            {state.entries.map((entry) => {
              const { ad } = entry;
              const link = adLink(ad);
              const posted = formatPosted(ad.posted, today);
              const tracked = tracker?.items.find((item) => item.id === ad.id)?.status;
              return (
                <article key={ad.id} className="card jobs__ad">
                  <h3 className="jobs__title">{ad.title}</h3>
                  <p className="jobs__meta">{[ad.company, ad.location].filter(Boolean).join(" · ")}</p>
                  <p className="jobs__tags">
                    {tracked && <span className="jobs__badge jobs__badge--state">{STATUS_LABEL[tracked]}</span>}
                    {posted && <span className="hint">Đăng {posted}</span>}
                  </p>
                  <div className="jobs__score">
                    <b>Điểm AI: {entry.score}/100</b>
                    {entry.reasons.length > 0 && <ul>{entry.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>}
                  </div>
                  <SourceCredit sources={[ad.source]} />
                  <button type="button" disabled={jobs.busy} onClick={() => onCompose(seedFor(ad, entry.full))}>{COMPOSE}</button>
                  {entry.full && <p className="hint">Tin này sẽ gửi tới AI của bạn.</p>}
                  <div className="jobs__row" role="group" aria-label="Theo dõi tin này">
                    <button type="button" disabled={jobs.busy} onClick={() => void decide(entry, "interested")}>{STATUS_LABEL.interested}</button>
                    <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void decide(entry, "skipped")}>{STATUS_LABEL.skipped}</button>
                  </div>
                  {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
                </article>
              );
            })}
          </>
        )}
      </div>
    </main>
  );
}
