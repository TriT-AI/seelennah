import { useState } from "react";
import { buildWin, winText } from "../../jobs/share";
import type { Tracker, TrackerItem, TrackStatus } from "../../jobs/tracker";
import { track, untrack } from "../../jobs/tracker";
import { adLink, droppedNote, formatPosted, groupTracked, itemAd, localDay, type Seed, seedFor } from "../jobsList";
import type { Companion } from "../companion";
import type { Jobs } from "../useJobs";
import { useUndo } from "../useUndo";
import { COMPOSE, STATUS_LABEL, STATUSES, SourceCredit } from "./JobsAdCard";
import { JobsProblem } from "./JobsProblem";
import { JobsShare } from "./JobsShare";
import { Header } from "./Welcome";

const GROUPS: readonly TrackStatus[] = ["interested", "applied", "skipped"];
const NEXT = { interested: "applied", skipped: "interested" } as const;

type Props = { jobs: Jobs; tracker: Tracker | undefined; dropped: number | undefined; onBack: () => void; onCompose: (seed: Seed) => void; companion?: Companion | null };

/** Bảng theo dõi: các tin đã bấm Quan tâm, Đã nộp hay Bỏ qua, chia ba nhóm. */
export function JobsTracker({ jobs, tracker, dropped, onBack, onCompose, companion }: Props) {
  const today = localDay(new Date());
  const groups = groupTracked(tracker);
  const note = droppedNote(dropped);
  const empty = (tracker?.items.length ?? 0) === 0;
  // Tin vui chỉ có số (ngày, số đơn, số ngày liền), dựng từ bảng này. Chỉ có khi hôm nay có đơn "Đã nộp".
  const win = companion && tracker ? buildWin(tracker, today) : null;
  const undo = useUndo(jobs, tracker);
  const [confirm, setConfirm] = useState(false);

  const move = (item: TrackerItem, status: TrackStatus) => jobs.run(async () => {
    const next = track(tracker, itemAd(item), status, today);
    await jobs.save("tracker", next);
    undo.offer(item.id, `Đã chuyển sang ${STATUS_LABEL[status]}.`, next);
  });
  const remove = (item: TrackerItem) => jobs.run(async () => {
    if (!tracker) return;
    const next = untrack(tracker, item.id);
    await jobs.save("tracker", next);
    undo.offer(item.id, "Đã xóa khỏi danh sách.", next);
  });

  if (companion && win && confirm) {
    return (
      <JobsShare title={`Báo tin vui cho ${companion.partnerName}`} preview={winText(win, today)}
        warning={`${companion.partnerName} chỉ thấy câu dưới đây, không có công ty, vị trí hay đường dẫn.`}
        onSend={() => companion.send(winText(win, today), { win })} onClose={() => setConfirm(false)} />
    );
  }

  return (
    <main className="page jobs">
      <Header title="Đang theo dõi" onBack={onBack} />
      <div className="stack">
        <p className="hint">Chỉ máy bạn đọc được.</p>
        {note && <p className="warning" role="status">{note}</p>}
        <JobsProblem jobs={jobs} />
        {companion && win && <button type="button" onClick={() => setConfirm(true)}>Báo tin vui cho {companion.partnerName}</button>}
        {empty && <p role="status">Chưa có tin. Bấm ♡ ở tin bạn thích.</p>}
        {GROUPS.map((status) => groups[status].length > 0 && (
          <section key={status} className="stack" aria-labelledby={`jobs-group-${status}`}>
            <h2 id={`jobs-group-${status}`}>{STATUS_LABEL[status]} ({groups[status].length})</h2>
            {groups[status].map((item) => {
              const link = adLink(item);
              const saved = formatPosted(item.at, today);
              return (
                <article key={item.id} className="card jobs__ad">
                  <h3 className="jobs__title">{item.title}</h3>
                  <p className="jobs__meta">{[item.company, item.location].filter(Boolean).join(" · ")}</p>
                  {saved && <p className="hint">Lưu {saved}</p>}
                  {/* Việc hay làm nhất ở mỗi nhóm nằm ngoài; phần còn lại sau "Thêm". */}
                  {status !== "skipped" && <button type="button" disabled={jobs.busy} onClick={() => onCompose(seedFor(itemAd(item)))}>{COMPOSE}</button>}
                  {status !== "applied" && <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void move(item, NEXT[status])}>{status === "interested" ? "Đánh dấu đã nộp" : STATUS_LABEL[NEXT[status]]}</button>}
                  <details>
                    <summary>Thêm</summary>
                    <div className="stack">
                      {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
                      <div className="jobs__row" role="group" aria-label="Đổi trạng thái">
                        {STATUSES.filter((s) => s !== status).map((s) => (
                          <button key={s} type="button" className="secondary" disabled={jobs.busy} onClick={() => void move(item, s)}>{STATUS_LABEL[s]}</button>
                        ))}
                      </div>
                      <button type="button" className="danger" disabled={jobs.busy} onClick={() => void remove(item)}>Xóa khỏi danh sách</button>
                    </div>
                  </details>
                </article>
              );
            })}
          </section>
        ))}
        {!empty && <SourceCredit sources={tracker!.items.map((item) => item.source)} />}
        {undo.bar}
      </div>
    </main>
  );
}
