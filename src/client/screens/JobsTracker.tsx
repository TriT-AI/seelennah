import type { Tracker, TrackerItem, TrackStatus } from "../../jobs/tracker";
import { track, untrack } from "../../jobs/tracker";
import { adLink, droppedNote, formatPosted, groupTracked, itemAd, localDay } from "../jobsList";
import type { Jobs } from "../useJobs";
import { STATUS_LABEL, STATUSES, SourceCredit } from "./JobsAdCard";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

const GROUPS: readonly TrackStatus[] = ["interested", "applied", "skipped"];

type Props = { jobs: Jobs; tracker: Tracker | undefined; dropped: number | undefined; onBack: () => void };

/** Bảng theo dõi: các tin đã bấm Quan tâm, Đã nộp hay Bỏ qua, chia ba nhóm. */
export function JobsTracker({ jobs, tracker, dropped, onBack }: Props) {
  const today = localDay(new Date());
  const groups = groupTracked(tracker);
  const note = droppedNote(dropped);
  const empty = (tracker?.items.length ?? 0) === 0;

  const move = (item: TrackerItem, status: TrackStatus) => jobs.run(async () => {
    await jobs.save("tracker", track(tracker, itemAd(item), status, today));
  });
  const remove = (item: TrackerItem) => jobs.run(async () => {
    if (tracker) await jobs.save("tracker", untrack(tracker, item.id));
  });

  return (
    <main className="page jobs">
      <Header title="Đang theo dõi" onBack={onBack} />
      <div className="stack">
        <p className="hint">Danh sách này mã hóa, chỉ máy của bạn đọc được.</p>
        {note && <p className="warning" role="status">{note}</p>}
        <JobsProblem jobs={jobs} />
        {empty && <p role="status">Chưa có tin nào. Tìm việc rồi bấm Quan tâm hoặc Đã nộp.</p>}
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
                  <SourceCredit source={item.source} />
                  <div className="jobs__row" role="group" aria-label="Đổi trạng thái">
                    {STATUSES.filter((s) => s !== status).map((s) => (
                      <button key={s} type="button" className="secondary" disabled={jobs.busy} onClick={() => void move(item, s)}>{STATUS_LABEL[s]}</button>
                    ))}
                  </div>
                  <div className="jobs__row">
                    {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
                    <button type="button" className="danger" disabled={jobs.busy} onClick={() => void remove(item)}>Xóa khỏi danh sách</button>
                  </div>
                </article>
              );
            })}
          </section>
        ))}
      </div>
    </main>
  );
}
