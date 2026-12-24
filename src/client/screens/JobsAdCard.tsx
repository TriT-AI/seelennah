import { useState } from "react";
import { countryOf } from "../../jobs/ads";
import type { Score } from "../../jobs/scoring";
import type { TrackStatus } from "../../jobs/tracker";
import { type ListedAd, adLink, formatPosted, snippet, sourceCredit } from "../jobsList";

export const STATUS_LABEL: Record<TrackStatus, string> = { interested: "Quan tâm", applied: "Đã nộp", skipped: "Bỏ qua" };
export const STATUSES: readonly TrackStatus[] = ["interested", "applied", "skipped"];
const COUNTRY_LABEL = { de: null, fr: "Pháp", nl: "Hà Lan" } as const; // tin ở Đức là mặc định, không ghi
const PREVIEW = 300;
export const COMPOSE = "Soạn CV và thư cho tin này";

/** Dòng ghi công nguồn: chữ + link về trang chủ nguồn. Cố định theo nguồn, không lấy từ tin. */
export function SourceCredit({ source }: { source: ListedAd["source"] }) {
  const credit = sourceCredit(source);
  return (
    <span className="jobs__source">
      Nguồn:{" "}
      <a className="jobs__link" href={credit.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{credit.label}</a>
    </span>
  );
}

type Props = {
  ad: ListedAd; today: string; busy: boolean; score?: Score;
  /** Điểm đang viết dở: chưa qua bản đọc cuối, không được giữ. */
  draft?: boolean;
  onStatus: (status: TrackStatus) => void;
  onCompose: () => void;
};

/**
 * Một tin tuyển dụng. Mọi chữ của tin (tiêu đề, công ty, mô tả, lý do của AI) là DỮ LIỆU của người lạ: chỉ vẽ làm chữ trong
 * JSX, không bao giờ qua HTML thô. Link mở tin gốc chỉ có khi `adLink` đúng ở máy.
 */
export function JobsAdCard({ ad, today, busy, score, draft, onStatus, onCompose }: Props) {
  const [open, setOpen] = useState(false);
  const link = adLink(ad);
  const country = COUNTRY_LABEL[countryOf(ad)];
  const posted = formatPosted(ad.posted, today);
  const long = Array.from(ad.text).length > PREVIEW;
  return (
    <article className="card jobs__ad">
      <h3 className="jobs__title">{ad.title}</h3>
      <p className="jobs__meta">{[ad.company, ad.location].filter(Boolean).join(" · ")}</p>
      <p className="jobs__tags">
        {country && <span className="jobs__badge">{country}</span>}
        {ad.remote === true && <span className="jobs__badge">Từ xa</span>}
        {ad.status && <span className="jobs__badge jobs__badge--state">{STATUS_LABEL[ad.status]}</span>}
        {posted && <span className="hint">Đăng {posted}</span>}
      </p>
      {score && (
        <div className="jobs__score">
          <b>Điểm AI{draft && " (chưa kiểm)"}: {score.score}/100</b>
          {score.reasons.length > 0 && <ul>{score.reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>}
        </div>
      )}
      {ad.text && (
        <>
          <p className="jobs__text">{open ? ad.text : snippet(ad.text, PREVIEW)}</p>
          {long && <button type="button" className="plain jobs__more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Thu gọn" : "Xem thêm"}</button>}
        </>
      )}
      <SourceCredit source={ad.source} />
      <button type="button" disabled={busy} onClick={onCompose}>{COMPOSE}</button>
      <div className="jobs__row" role="group" aria-label="Theo dõi tin này">
        {STATUSES.map((status) => (
          <button key={status} type="button" className={ad.status === status ? "" : "secondary"} aria-pressed={ad.status === status} disabled={busy} onClick={() => onStatus(status)}>
            {STATUS_LABEL[status]}
          </button>
        ))}
      </div>
      {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
    </article>
  );
}

