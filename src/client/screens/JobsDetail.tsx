import type { Draft } from "../../jobs/draft";
import { checkedCv, checkedLetter } from "../../jobs/drafting";
import type { LeanProfile } from "../../jobs/profile";
import type { Qa } from "../../jobs/prompts";
import { chosenStory, cvSources, draftStatus, letterSources, sourceSummary } from "../draftBrief";
import { LANG_LABEL } from "../draftFlow";
import { Header } from "./Welcome";

export type BriefProps = { draft: Draft; cv: string; qa: Qa[]; profile: LeanProfile };

/** Tin tuyển dụng và phần AI đọc ra từ nó. Mọi chữ ở đây là chữ của người lạ: chỉ vẽ bằng JSX thường, link trong tin không bấm được. */
function Ad({ draft }: { draft: Draft }) {
  const { reading } = draft;
  return (
    <>
      {reading && reading.must.length > 0 && <List title="Yêu cầu (AI đọc từ tin)" items={reading.must} />}
      {reading && reading.culture.length > 0 && <List title="Văn hóa (AI đọc từ tin)" items={reading.culture} />}
      <details>
        <summary>Nguyên văn tin</summary>
        <p className="jobs__text">{draft.ad}</p>
      </details>
      {draft.extra && (
        <details>
          <summary>Giới thiệu công ty bạn đã dán</summary>
          <p className="jobs__text">{draft.extra}</p>
        </details>
      )}
    </>
  );
}

const List = ({ title, items }: { title: string; items: string[] }) => (
  <div className="jobs__part">
    <h3>{title}</h3>
    <ul className="jobs__bullets">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
  </div>
);

/** Thư và CV được viết từ đâu. Khớp với những gì writePrompts.ts thật sự gửi cho AI: đổi bên đó thì đổi cả ở đây. */
function Made({ draft, cv, qa, profile }: BriefProps) {
  const input = { cv, qa, profile, draft };
  const guesses = draft.hypotheses.filter((h) => h.status === "confirmed");
  const story = chosenStory(draft, qa);
  return (
    <dl className="jobs__lines">
      <div>
        <dt>CV</dt>
        <dd>AI viết từ CV gốc và câu trả lời của bạn, xếp theo yêu cầu của tin.</dd>
        {draft.cv && <dd className="hint">{sourceSummary(cvSources(checkedCv(draft.cv, input))) || "Chưa có nội dung"}.</dd>}
      </div>
      <div>
        <dt>Thư</dt>
        <dd>Như CV, thêm chuyện bạn chọn và điều bạn đã xác nhận.</dd>
        {draft.letter && <dd className="hint">{sourceSummary(letterSources(checkedLetter(draft.letter, input)))}.</dd>}
      </div>
      <div>
        <dt>Chuyện được kể trong thư</dt>
        {story ? <><dd className="hint">{story.q}</dd><dd className="jobs__text">{story.a}</dd></> : <dd>Chưa chọn</dd>}
      </div>
      <div>
        <dt>Điều bạn xác nhận họ cần</dt>
        {guesses.length > 0 ? guesses.map((h, i) => <dd key={i}>{h.text}</dd>) : <dd>Chưa xác nhận điều nào</dd>}
      </div>
      <div><dt>Ngôn ngữ</dt><dd>{LANG_LABEL[draft.lang]}</dd></div>
    </dl>
  );
}

/** Bản gấp gọn, đặt ngay trong từng bước để khỏi phải rời màn (và mất chỗ đang sửa) mới xem lại được tin. */
export function JobsBrief({ made = false, ...props }: BriefProps & { made?: boolean }) {
  return (
    <details className="card jobs__brief">
      <summary>{made ? "Xem tin và cách viết" : "Xem lại tin"}</summary>
      <div className="stack">
        <Ad draft={props.draft} />
        {made && <Made {...props} />}
      </div>
    </details>
  );
}

export function JobsDetail({ onOpen, onDelete, onBack, link, ...props }: BriefProps & { /** Tin gốc, đã qua `adLink`. */ link: string | null; onOpen: () => void; onDelete: () => void; onBack: () => void }) {
  const { draft, qa } = props;
  return (
    <main className="page jobs">
      <Header title="Chi tiết" onBack={onBack} />
      <div className="stack">
        <section className="card stack" aria-label="Công việc">
          <h2 className="jobs__question">{draft.role || "Chưa rõ vị trí"}</h2>
          <p className="jobs__text">{draft.company || "Chưa rõ công ty"}</p>
          <p className="hint">{draftStatus(draft, qa).text}. Tạo {new Date(draft.createdAt).toLocaleDateString("vi-VN")}.</p>
          <Ad draft={draft} />
        </section>
        <section className="card stack" aria-label="Hồ sơ này được viết từ đâu">
          <h2>Hồ sơ này được viết từ đâu</h2>
          <Made {...props} />
          {(draft.letter || draft.cv) && <p className="hint">Nguồn từng câu nằm dưới mỗi ô ở màn Xem lại.</p>}
        </section>
        <button type="button" onClick={onOpen}>Mở bản soạn</button>
        {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
        <button type="button" className="danger" onClick={onDelete}>Xóa bản soạn này</button>
      </div>
    </main>
  );
}
