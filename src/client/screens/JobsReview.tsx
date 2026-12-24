import { useState } from "react";
import { type CvBody, type Draft, type Letter, MAX_CV_BYTES, type Source, type Warmth } from "../../jobs/draft";
import { type Ask, checkedCv, checkedLetter, cvIssues, letterIssues, writeLetter } from "../../jobs/drafting";
import type { Issue } from "../../jobs/lint";
import type { Qa } from "../../jobs/prompts";
import type { LeanProfile } from "../../jobs/profile";
import { isBlocking } from "../../jobs/truth";
import type { WriteInput } from "../../jobs/writePrompts";
import { AiWaiting, useAiWait } from "../AiWait";
import {
  addCvEntry, addCvItem, clearWriting, cvBytes, editCvField, editParagraph, LANG_LABEL, markReviewed, removeCvEntry, removeCvItem, RULE_TEXT, saveReason,
  segments, setCvDate, setLang, setRole, SOURCE_LABEL,
} from "../draftFlow";
import { isLang, type Lang } from "../../jobs/writing";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; cv: string; qa: Qa[]; profile: LeanProfile; draft: Draft; onBack: () => void; onSaved?: () => void };

const WARMTH: [Warmth, string][] = [["neutral", "Trang trọng"], ["warm", "Ấm áp"], ["personal", "Gần gũi"]];
const PARAGRAPH: Record<string, string> = { problem: "Mở đầu", evidence: "Chuyện của bạn", person: "Vì sao họ", close: "Kết" };

/** Chữ có lỗi được tô bằng <mark> (JSX thường: chữ của AI không bao giờ thành HTML). */
function Marked({ text, issues }: { text: string; issues: Issue[] }) {
  return (
    <p className="jobs__text" aria-label="Bản xem trước">
      {segments(text, issues).map((s, i) => (s.issue ? <mark key={i} className="jobs__mark">{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </p>
  );
}

function SourceNote({ source }: { source: Source }) {
  return <span className="hint">{SOURCE_LABEL[source.from]}{source.quote ? ` · “${source.quote}”` : ""}</span>;
}

function Problems({ issues, source }: { issues: Issue[]; source: (field: string) => Source | null }) {
  if (issues.length === 0) return null;
  return (
    <ul className="jobs__issues">
      {issues.map((issue, i) => (
        <li key={i} className={isBlocking(issue, source(issue.field) ?? { from: "ai" }) ? "error" : "hint"}>
          {RULE_TEXT[issue.rule]}{issue.text && issue.rule !== "length" ? ` (“${issue.text.slice(0, 60)}”)` : ""}
        </li>
      ))}
    </ul>
  );
}

/**
 * Xem lại và sửa tay. Mọi chỗ AI viết hiện nguồn của nó; sửa tay thì chỗ đó thành "Bạn viết".
 * Lỗi văn phong và số liệu được tính lại (bằng CODE, không hỏi AI) sau mỗi lần sửa. Chưa bấm "Đã xem xong" thì chưa xuất được.
 */
export function JobsReview({ jobs, ai, cv, qa, profile, draft, onBack, onSaved }: Props) {
  const [work, setWork] = useState(draft); // bản đang sửa; chỉ lưu khi bấm nút lưu
  const [preview, setPreview] = useState<{ warmth: Warmth; letter: Letter } | null>(null);
  const [lang, setLangChoice] = useState<Lang>(draft.lang);
  const [redo, setRedo] = useState(false); // đang hỏi lại trước khi bỏ CV để viết lại
  const wait = useAiWait();
  const input = (d: Draft): WriteInput => ({ cv, qa, profile, draft: d });
  const letter = work.letter && checkedLetter(work.letter, input(work));
  const body = work.cv && checkedCv(work.cv, input(work));
  const lIssues = work.letter ? letterIssues(work.letter, input(work)) : [];
  const cIssues = work.cv ? cvIssues(work.cv, input(work)) : [];
  const dirty = work !== draft;

  const generate = (warmth: Warmth) => jobs.run(() => wait.run(async (call) => {
    const ask: Ask = (messages, format) => call.ask(ai, messages, format);
    const out = await writeLetter(ask, input({ ...work, warmth }), warmth);
    call.signal.throwIfAborted(); // hủy giữa lượt viết lại: writeLetter trả bản trước đó, không dùng nó
    if (!out) throw userError("AI chưa viết được bản đạt yêu cầu. Thử lại nhé.");
    setPreview({ warmth, letter: out.letter }); // chỉ xem trước: chưa đè lên thư đang có
  }));
  const adopt = () => {
    if (!preview) return;
    setWork({ ...work, warmth: preview.warmth, letter: preview.letter, updatedAt: Date.now(), reviewedAt: null });
    setPreview(null);
  };

  // Đổi ngôn ngữ thì thư và CV đã viết bị bỏ (giữ lại là xuất ra file sai ngôn ngữ), và phải viết lại.
  const rewriteIn = () => jobs.run(() => jobs.saveDraft(setLang(draft, lang)));

  const reason = saveReason(work);
  const canSave = reason === null;
  const saveAndFinish = () => { if (canSave) void jobs.run(async () => { await jobs.saveDraft(markReviewed(work)); onSaved?.(); }); };
  // Bỏ CV (giữ thư) để AI viết lại: dùng khi CV sai nhiều quá, sửa tay không đáng. Chỗ đã sửa chưa lưu cũng bỏ.
  const rewriteCv = () => jobs.run(() => jobs.saveDraft(clearWriting(draft, "cv")));

  const cvText = (field: string, label: string, value: string, source: Source) => (
    <label key={field}>
      {label}
      <textarea rows={Math.min(8, Math.max(2, Math.ceil(value.length / 28)))} value={value} onChange={(e) => setWork(editCvField(work, field, e.target.value))} />
      <SourceNote source={source} />
    </label>
  );
  const sourceOfCv = (field: string): Source | null => (body ? findCv(body, field) : null);

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); saveAndFinish(); }}>
      <Header title="Xem lại" onBack={onBack} />
      <div className="stack">
        <p className="hint">Chữ được tô vàng bị app đánh dấu. Sửa tay thì chỗ đó thành chữ của bạn và bạn chịu trách nhiệm về nó.</p>

        <label>
          Tên vị trí ứng tuyển
          <input value={work.role} maxLength={80} onChange={(e) => setWork(setRole(work, e.target.value))} />
          {work.role.trim() === "" && <span className="error" role="alert">Điền tên vị trí. Không có thì chưa xuất được.</span>}
        </label>

        {letter && work.letter && (
          <section className="card stack" aria-label="Thư">
            <h2>Thư</h2>
            <div className="jobs__row" role="group" aria-label="Độ ấm của thư">
              {WARMTH.map(([w, label]) => (
                <button key={w} type="button" className={work.letter?.warmth === w ? "" : "secondary"} disabled={jobs.busy} onClick={() => void generate(w)}>{label}</button>
              ))}
            </div>
            <AiWaiting wait={wait} label="AI đang viết lại thư…" parts={[{ keys: ["need"], title: "Yêu cầu bạn đáp ứng" }, { keys: ["text"] }]} />
            {preview && (
              <div className="card stack" aria-label="Bản thư mới để xem trước">
                <p className="hint">Bản xem trước ({WARMTH.find(([w]) => w === preview.warmth)?.[1]}). Chưa thay thư của bạn.</p>
                {preview.letter.paragraphs.map((p, i) => <p key={i} className="jobs__text">{p.text}</p>)}
                <div className="actions">
                  <button type="button" onClick={adopt}>Dùng bản này</button>
                  <button type="button" className="plain" onClick={() => setPreview(null)}>Bỏ</button>
                </div>
              </div>
            )}
            {work.letter.contactPerson && <p className="hint">Người nhận: {work.letter.contactPerson}</p>}
            {work.letter.paragraphs.map((p, i) => {
              const field = `paragraphs.${i}`;
              const own = lIssues.filter((x) => x.field === field);
              const shown = letter.paragraphs[i]!;
              return (
                <div key={i} className="stack">
                  <label>
                    {PARAGRAPH[p.kind] ?? p.kind}
                    <textarea rows={Math.min(14, Math.max(4, Math.ceil(p.text.length / 28)))} value={p.text} onChange={(e) => setWork(editParagraph(work, i, e.target.value))} />
                  </label>
                  <SourceNote source={shown.source} />
                  {own.some((x) => x.text !== "") && <Marked text={p.text} issues={own} />}
                  <Problems issues={own} source={() => shown.source} />
                </div>
              );
            })}
            <Problems issues={lIssues.filter((x) => !x.field.startsWith("paragraphs.") || x.field === "paragraphs")} source={() => null} />
          </section>
        )}

        {body && work.cv && (
          <section className="card stack" aria-label="CV">
            <h2>CV</h2>
            {work.cv.headline && cvText("headline", "Dòng giới thiệu", work.cv.headline.text, body.headline!.source)}
            {(["experience", "education"] as const).map((section) => (
              <div key={section} className="stack">
                <h3>{section === "experience" ? "Kinh nghiệm" : "Học vấn"}</h3>
                {work.cv![section].map((entry, i) => {
                  const at = `${section}.${i}`;
                  const shown = body[section][i]!;
                  return (
                    <div key={i} className="card stack" aria-label={`${section === "experience" ? "Kinh nghiệm" : "Học vấn"} ${i + 1}`}>
                      <label>
                        Chức danh hoặc bằng cấp
                        <input value={entry.title} maxLength={100} onChange={(e) => setWork(editCvField(work, `${at}.title`, e.target.value))} />
                        {entry.title.trim() === "" && <span className="error" role="alert">Điền chức danh hoặc bằng cấp.</span>}
                      </label>
                      <label>
                        Nơi làm hoặc trường
                        <input value={entry.org} maxLength={100} onChange={(e) => setWork(editCvField(work, `${at}.org`, e.target.value))} />
                      </label>
                      <label>
                        Thành phố
                        <input value={entry.place} maxLength={60} onChange={(e) => setWork(editCvField(work, `${at}.place`, e.target.value))} />
                      </label>
                      <label>
                        Từ tháng
                        <input type="month" value={entry.from} onChange={(e) => setWork(setCvDate(work, section, i, "from", e.target.value))} />
                      </label>
                      <label>
                        Đến tháng
                        <input type="month" value={entry.to === "now" ? "" : entry.to} disabled={entry.to === "now"} onChange={(e) => setWork(setCvDate(work, section, i, "to", e.target.value))} />
                      </label>
                      <label className="jobs__chip">
                        <input type="checkbox" checked={entry.to === "now"} onChange={(e) => setWork(setCvDate(work, section, i, "to", e.target.checked ? "now" : entry.from))} />
                        Đến nay
                      </label>
                      <SourceNote source={shown.source} />
                      {entry.items.map((item, j) => (
                        <div key={j} className="stack">
                          {cvText(`${at}.items.${j}`, `Ý ${j + 1}`, item.text, shown.items[j]!.source)}
                          <button type="button" className="plain" onClick={() => setWork(removeCvItem(work, section, i, j))}>Xóa ý {j + 1}</button>
                        </div>
                      ))}
                      <div className="actions">
                        <button type="button" className="secondary" onClick={() => setWork(addCvItem(work, section, i))}>Thêm ý</button>
                        <button type="button" className="plain" onClick={() => setWork(removeCvEntry(work, section, i))}>Xóa mục này</button>
                      </div>
                    </div>
                  );
                })}
                <button type="button" className="secondary" onClick={() => setWork(addCvEntry(work, section))}>
                  {section === "experience" ? "Thêm kinh nghiệm" : "Thêm học vấn"}
                </button>
              </div>
            ))}
            {work.cv.skills.length > 0 && <h3>Kỹ năng</h3>}
            {work.cv.skills.map((s, i) => cvText(`skills.${i}.text`, s.label, s.text, body.skills[i]!.source))}
            <Problems issues={cIssues} source={sourceOfCv} />
            {!redo && <button type="button" className="secondary" disabled={jobs.busy} onClick={() => setRedo(true)}>Viết lại CV</button>}
            {redo && (
              <div className="card stack" role="group" aria-label="Xác nhận viết lại CV">
                <p className="hint">CV hiện có bị bỏ (kể cả chỗ bạn đã sửa, đã lưu hay chưa). Thư giữ nguyên. AI viết lại CV từ CV gốc của bạn.</p>
                <div className="actions">
                  <button type="button" disabled={jobs.busy} onClick={() => void rewriteCv()}>Bỏ CV và viết lại</button>
                  <button type="button" className="plain" onClick={() => setRedo(false)}>Không</button>
                </div>
              </div>
            )}
          </section>
        )}

        <section className="card stack" aria-label="Ngôn ngữ">
          <label>
            Ngôn ngữ của thư và CV
            <select value={lang} onChange={(e) => isLang(e.target.value) && setLangChoice(e.target.value)}>
              {(Object.keys(LANG_LABEL) as Lang[]).map((l) => <option key={l} value={l}>{LANG_LABEL[l]}</option>)}
            </select>
          </label>
          {lang !== draft.lang && (
            <>
              <p className="hint">Thư và CV hiện có sẽ bị bỏ (kể cả chỗ bạn đã sửa) và AI viết lại bằng {LANG_LABEL[lang].toLowerCase()}.</p>
              <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void rewriteIn()}>Viết lại bằng ngôn ngữ này</button>
            </>
          )}
        </section>
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || preview !== null || !canSave}>Đã xem xong, lưu</button>
        {reason === "title" && <p className="error" role="alert">Có mục CV chưa có chức danh hay bằng cấp, nên chưa lưu được.</p>}
        {reason === "size" && <p className="error" role="alert">CV dài quá ({cvBytes(work)}/{MAX_CV_BYTES} byte), nên chưa lưu được. Xóa bớt mục hay rút gọn ý.</p>}
        {reason === "invalid" && <p className="error" role="alert">Có chỗ chưa hợp lệ trong bản soạn, nên chưa lưu được. Thử viết lại CV hoặc thư.</p>}
        {work.cv && <p className="hint">CV: {cvBytes(work)}/{MAX_CV_BYTES} byte.</p>}
        {preview && <p className="hint">Dùng hoặc bỏ bản xem trước trước khi lưu.</p>}
        {dirty && <p className="hint">Bạn có chỗ sửa chưa lưu.</p>}
      </div>
    </form>
  );
}

/** Nguồn của chỗ `field` trong CV (trả null nếu không có). */
function findCv(cv: CvBody, field: string): Source | null {
  const [head, i, part, j] = field.split(".");
  const n = Number(i);
  if (head === "headline") return cv.headline?.source ?? null;
  if (head === "skills") return cv.skills[n]?.source ?? null;
  if (head === "experience" || head === "education") {
    const entry = cv[head][n];
    if (!entry) return null;
    return part === "items" ? (entry.items[Number(j)]?.source ?? null) : entry.source;
  }
  return null;
}
