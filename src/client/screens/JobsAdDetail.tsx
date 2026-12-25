import type { Score } from "../../jobs/scoring";
import type { TrackStatus } from "../../jobs/tracker";
import { adLink, type ListedAd } from "../jobsList";
import type { Jobs } from "../useJobs";
import { AdTags, COMPOSE, SourceCredit, STATUS_LABEL, STATUSES } from "./JobsAdCard";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = {
  jobs: Jobs; ad: ListedAd; /** Mô tả đầy đủ, nếu nguồn có. */ full: string | undefined; today: string; score: Score | undefined;
  /** Không ghi được trạng thái (bảng theo dõi không đọc được); Soạn thì vẫn được. */
  locked: boolean;
  onStatus: (status: TrackStatus) => void; onCompose: () => void; onBack: () => void;
};

/**
 * Chi tiết một tin: đọc hết rồi quyết. Chữ của tin và lý do của AI đều là dữ liệu không đáng tin: chỉ vẽ làm chữ trong JSX.
 * Link mở tin gốc chỉ có khi `adLink` đúng ở máy. Việc cần làm nằm trên mô tả, vì mô tả có thể rất dài.
 */
export function JobsAdDetail({ jobs, ad, full, today, score, locked, onStatus, onCompose, onBack }: Props) {
  const link = adLink(ad);
  const text = full ?? ad.text;
  return (
    <main className="page jobs">
      <Header title="Chi tiết tin" onBack={onBack} />
      <div className="stack">
        <article className="card jobs__ad">
          <h2 className="jobs__title">{ad.title}</h2>
          <p className="jobs__meta">{[ad.company, ad.location].filter(Boolean).join(" · ")}</p>
          <AdTags ad={ad} today={today} score={score?.score} />
          {score && score.reasons.length > 0 && <ul className="jobs__bullets">{score.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>}
          <button type="button" disabled={jobs.busy} onClick={onCompose}>{COMPOSE}</button>
          {full && <p className="hint">Tin này sẽ gửi tới AI của bạn.</p>}
          <div className="jobs__row" role="group" aria-label="Theo dõi tin này">
            {STATUSES.map((status) => (
              <button key={status} type="button" className={ad.status === status ? "" : "secondary"} aria-pressed={ad.status === status} disabled={jobs.busy || locked} onClick={() => onStatus(status)}>
                {STATUS_LABEL[status]}
              </button>
            ))}
          </div>
          {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
        </article>
        <JobsProblem jobs={jobs} />
        {text && (
          <section className="card jobs__ad" aria-labelledby="jobs-ad-text">
            <h3 id="jobs-ad-text">Mô tả</h3>
            <p className="jobs__text">{text}</p>
            {!full && <p className="hint">Đây là đoạn trích. Bản đầy đủ ở tin gốc.</p>}
          </section>
        )}
        <SourceCredit sources={[ad.source]} />
      </div>
    </main>
  );
}
