import { Fragment } from "react";
import { countryOf } from "../../jobs/ads";
import type { TrackStatus } from "../../jobs/tracker";
import { Icon } from "../Icon";
import { type ListedAd, formatPosted, sourceCredit } from "../jobsList";

export const STATUS_LABEL: Record<TrackStatus, string> = { interested: "Quan tâm", applied: "Đã nộp", skipped: "Bỏ qua" };
export const STATUSES: readonly TrackStatus[] = ["interested", "applied", "skipped"];
const COUNTRY_LABEL = { de: null, fr: "Pháp", nl: "Hà Lan" } as const; // tin ở Đức là mặc định, không ghi
export const COMPOSE = "Soạn CV và thư cho tin này";

/** Dòng ghi công nguồn: chữ + link về trang chủ nguồn. Cố định theo nguồn, không lấy từ tin. Danh sách ghi một lần cho mọi nguồn có trong đó. */
export function SourceCredit({ sources }: { sources: readonly ListedAd["source"][] }) {
  return (
    <span className="jobs__source">
      Nguồn:{" "}
      {[...new Set(sources)].map((source, i) => {
        const { label, href } = sourceCredit(source);
        return (
          <Fragment key={source}>
            {i > 0 && " · "}
            {href ? <a className="jobs__link" href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{label}</a> : label}
          </Fragment>
        );
      })}
    </span>
  );
}

/** Nhãn ngắn của một tin: điểm, trạng thái, nước, từ xa, ngày đăng. */
export function AdTags({ ad, today, score, draft }: { ad: ListedAd; today: string; score?: number; draft?: boolean }) {
  const country = COUNTRY_LABEL[countryOf(ad)];
  const posted = formatPosted(ad.posted, today);
  return (
    <p className="jobs__tags">
      {score !== undefined && <span className="jobs__badge jobs__badge--score">Điểm AI{draft && " (chưa kiểm)"}: {score}/100</span>}
      {ad.status && <span className="jobs__badge jobs__badge--state">{STATUS_LABEL[ad.status]}</span>}
      {country && <span className="jobs__badge">{country}</span>}
      {ad.remote === true && <span className="jobs__badge">Từ xa</span>}
      {posted && <span className="hint">Đăng {posted}</span>}
    </p>
  );
}

type Props = {
  ad: ListedAd; today: string; busy: boolean; score?: number;
  /** Điểm đang viết dở: chưa qua bản đọc cuối, không được giữ. */
  draft?: boolean;
  onOpen: () => void;
  onLike: () => void;
};

/**
 * Một tin trong danh sách: ba dòng, chạm cả thẻ là mở chi tiết, ♡ để lưu. Mọi chữ của tin là DỮ LIỆU của người lạ: chỉ vẽ làm chữ
 * trong JSX, không bao giờ qua HTML thô.
 */
export function JobsAdCard({ ad, today, busy, score, draft, onOpen, onLike }: Props) {
  return (
    <article className="card jobs__ad jobs__tap">
      <h3 className="jobs__title"><button type="button" onClick={onOpen}><span className="jobs__clamp">{ad.title}</span></button></h3>
      {/* "Đã nộp" là bản ghi quan trọng: ♡ không được hạ nó xuống, nên không hiện. */}
      {ad.status !== "applied" && (
        <button type="button" className="icon jobs__like" aria-label="Quan tâm" aria-pressed={ad.status === "interested"} disabled={busy} onClick={onLike}><Icon name="heart" /></button>
      )}
      <p className="jobs__meta">{[ad.company, ad.location].filter(Boolean).join(" · ")}</p>
      <AdTags ad={ad} today={today} score={score} draft={draft} />
    </article>
  );
}
