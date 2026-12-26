import { useEffect, useRef, useState } from "react";
import type { Contact, Draft } from "../../jobs/draft";
import { exportBlockers } from "../../jobs/drafting";
import type { LeanProfile } from "../../jobs/profile";
import type { Qa } from "../../jobs/prompts";
import { type DraftShare, buildDraftShare } from "../../jobs/share";
import { type Companion, draftIntro, draftTitle } from "../companion";
import { draftFile } from "../draftFile";
import { shareOrDownload } from "../export/save";
import { PdfPreview } from "../PdfPreview";
import type { Jobs } from "../useJobs";
import { JobsBrief } from "./JobsDetail";
import { JobsProblem } from "./JobsProblem";
import { JobsShare } from "./JobsShare";
import { Header } from "./Welcome";

type Kind = "letter" | "cv";
type Props = {
  jobs: Jobs; draft: Draft; contact: Contact | undefined; cv: string; qa: Qa[]; profile: LeanProfile;
  onBack: () => void; onContact: () => void; onReview: () => void;
  /** Có khi đã ghép cặp. Thiếu thì không có nút gửi nào. */
  companion?: Companion | null;
  /** Tin gốc, đã qua `adLink`: nơi để nộp. `null` khi tin do người dùng tự dán. */
  link: string | null;
  /** Có khi biết tin gốc và tin chưa được đánh dấu: chia sẻ xong thì hỏi "Đã nộp chưa?". */
  onApplied?: () => Promise<void>;
};

const KINDS: { kind: Kind; name: string }[] = [{ kind: "letter", name: "Thư" }, { kind: "cv", name: "CV" }];
const RESULT: Record<"shared" | "downloaded", string> = { shared: "Đã chia sẻ.", downloaded: "Đã tải về máy." };

/**
 * Xuất file. Mở màn là tạo sẵn hai PDF trên máy và cho xem; "Chia sẻ cả hai" là một cú chạm mới, chạy `share` ngay. Phải tách hai việc
 * vì iPhone: tạo xong mà share luôn thì cú chạm đã hết hạn và bị từ chối. File được chia sẻ là đúng `File` đang hiện, không tạo lại.
 * Không có request nào khi tạo file. Thư viện PDF và Word chỉ tải ở đây (import động), nên chunk chính không nặng thêm.
 */
export function JobsExport({ jobs, draft, contact, cv, qa, profile, onBack, onContact, onReview, companion, link, onApplied }: Props) {
  const [pdfs, setPdfs] = useState<Partial<Record<Kind, File>>>({});
  const [word, setWord] = useState<{ file: File; name: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [out, setOut] = useState(false); // file đã ra khỏi app: đến lúc hỏi "Đã nộp chưa?"
  const [confirm, setConfirm] = useState<DraftShare | null>(null); // thứ đang chờ xác nhận gửi cho người ấy
  const [tooLong, setTooLong] = useState<Kind | null>(null);
  const input = { cv, qa, profile, draft };
  const blockers = { letter: exportBlockers(draft, contact, input, "letter"), cv: exportBlockers(draft, contact, input, "cv") };
  const ready = KINDS.filter(({ kind }) => contact && blockers[kind].length === 0);

  const make = () => jobs.run(async () => {
    let problem: unknown = null;
    for (const { kind } of ready) {
      try {
        const file = await draftFile(kind, "pdf", draft, contact);
        setPdfs((all) => ({ ...all, [kind]: file }));
      } catch (error) {
        problem ??= error; // một bên hỏng (thư quá một trang) thì bên kia vẫn phải có
      }
    }
    if (problem) throw problem;
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current || ready.length === 0) return; // StrictMode chạy hiệu ứng hai lần
    started.current = true;
    void make();
  }, []);
  const makeWord = (kind: Kind, name: string) => jobs.run(async () => {
    setWord(null);
    setNote(null);
    if (!contact || blockers[kind].length > 0) return; // nút đã tắt; chặn thêm ở đây phòng gọi lạc
    setWord({ file: await draftFile(kind, "docx", draft, contact), name });
  });

  // Gọi share NGAY trong cú chạm này: không `await` gì trước nó (kể cả jobs.run).
  const sharing = useRef(false); // chặn bấm đúp: bảng chia sẻ thứ hai sẽ bị từ chối, hay tải thêm một bản về máy
  const share = async (...files: File[]) => {
    if (files.length === 0 || sharing.current) return;
    sharing.current = true;
    let result;
    try {
      result = await shareOrDownload(...files);
    } finally {
      sharing.current = false;
    }
    if (result === "shared" || result === "downloaded") setOut(true);
    setNote(result === "retry" ? "Bấm Chia sẻ lần nữa nhé." : result === "cancelled" ? null : RESULT[result]);
  };
  const applied = () => jobs.run(async () => {
    await onApplied?.();
    setOut(false);
    setNote("Đã ghi vào Đang theo dõi.");
  });

  // Chỉ chuẩn bị và hỏi lại. Việc gửi thật nằm ở nút "Gửi" của màn xác nhận (JobsShare), không ở đâu khác.
  const kinds = (["letter", "cv"] as const).filter((kind) => {
    const share = companion ? buildDraftShare(draft, kind) : null;
    return share !== null && !("error" in share && share.error === "empty");
  });
  const ask = (kind: Kind) => {
    const share = buildDraftShare(draft, kind);
    if ("error" in share) return setTooLong(share.error === "too_long" ? kind : null);
    setTooLong(null);
    setConfirm(share);
  };
  if (companion && confirm) {
    return (
      <JobsShare title={`Gửi ${draftTitle(confirm).replace("Bản nháp ", "")} cho ${companion.partnerName}`} label={confirm.role ? `${draftTitle(confirm)} · ${confirm.role}` : draftTitle(confirm)} preview={confirm.body}
        warning={`${companion.partnerName} đọc và chép được nội dung dưới đây. Không kèm Thông tin liên hệ, nhưng tên hay số điện thoại có trong bản nháp vẫn lộ.`}
        onSend={() => companion.send(draftIntro(confirm), { draft: confirm })} onClose={() => setConfirm(null)} />
    );
  }

  const all = [...new Set([...blockers.letter, ...blockers.cv])];
  const files = KINDS.flatMap(({ kind }) => pdfs[kind] ?? []);
  return (
    <main className="page jobs">
      <Header title="Xuất file" onBack={onBack} />
      <div className="stack">
        <p className="jobs__text"><strong>{draft.role}</strong>{draft.company ? `, ${draft.company}` : ""}</p>
        {link && <a className="jobs__open" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
        <JobsBrief made draft={draft} cv={cv} qa={qa} profile={profile} />
        <p className="hint">File tạo trên máy bạn. Chia sẻ rồi thì app không còn bảo vệ được.</p>
        {all.length > 0 && (
          <ul className="jobs__issues" role="alert" aria-label="Chưa xuất được">
            {all.map((text) => <li key={text} className="error">{text}</li>)}
          </ul>
        )}
        {!contact && <button type="button" onClick={onContact}>Điền thông tin liên hệ</button>}
        {!word && jobs.busy && files.length < ready.length && <p role="status">Đang tạo file…</p>}
        {KINDS.map(({ kind, name }) => pdfs[kind] && (
          <section key={kind} className="card stack" aria-label={name}>
            <p className="jobs__text">{pdfs[kind].name}</p>
            <PdfPreview file={pdfs[kind]} label={name} />
          </section>
        ))}
        <JobsProblem jobs={jobs} />
        {jobs.error !== null && files.length < ready.length && <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void make()}>Tạo lại file</button>}
        <div className="actions">
          <button type="button" className="secondary" onClick={onReview}>Xem lại bản soạn</button>
          {contact && <button type="button" className="secondary" onClick={onContact}>Sửa thông tin liên hệ</button>}
        </div>
        <details className="card">
          <summary>Từng file, bản Word</summary>
          <div className="stack">
            <div className="jobs__row jobs__row--two">
              {KINDS.map(({ kind, name }) => <button key={kind} type="button" className="secondary" disabled={!pdfs[kind]} onClick={() => void share(pdfs[kind]!)}>{name} (PDF)</button>)}
              {KINDS.map(({ kind, name }) => <button key={kind} type="button" className="secondary" disabled={jobs.busy || blockers[kind].length > 0} onClick={() => void makeWord(kind, `${name} (Word)`)}>{name} (Word)</button>)}
            </div>
            {word && !jobs.busy && (
              <>
                <p className="jobs__text">Đã tạo {word.name}: {word.file.name}</p>
                <p className="hint">File Word không xem được ở đây. Nội dung giống bản PDF, chỗ ngắt dòng có thể khác.</p>
                <button type="button" onClick={() => void share(word.file)}>Chia sẻ {word.name}</button>
              </>
            )}
          </div>
        </details>
        {companion && kinds.length > 0 && (
          <details className="card">
            <summary>Nhờ {companion.partnerName} đọc</summary>
            <div className="stack">
              <p className="hint">Bạn xem trước khi gửi. Không kèm thông tin liên hệ.</p>
              <div className="actions">
                {kinds.map((kind) => (
                  <button key={kind} type="button" className="secondary" onClick={() => ask(kind)}>{kind === "letter" ? "Gửi thư" : "Gửi CV"} cho {companion.partnerName} đọc</button>
                ))}
              </div>
              {tooLong && <p className="error" role="alert">{tooLong === "letter" ? "Thư" : "CV"} này dài quá để gửi qua tin nhắn. Rút gọn bản soạn rồi thử lại.</p>}
            </div>
          </details>
        )}
        {(files.length > 0 || note || out) && (
          <div className="jobs__bar">
            {note && <p role="status" className="note">{note}</p>}
            {out && link && <a className="button" href={link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc để nộp</a>}
            {out && onApplied ? (
              <div className="jobs__row" role="group" aria-label="Đã nộp chưa?">
                <button type="button" className={link ? "secondary" : ""} disabled={jobs.busy} onClick={() => void applied()}>Đã nộp</button>
                <button type="button" className="secondary" onClick={() => { setOut(false); setNote(null); }}>Chưa nộp</button>
              </div>
            ) : files.length > 0 && (
              <button type="button" className={out && link ? "secondary" : ""} disabled={files.length < ready.length && jobs.error === null} onClick={() => void share(...files)}>
                {files.length === 2 ? "Chia sẻ cả hai" : `Chia sẻ ${pdfs.letter ? "thư" : "CV"}`}
              </button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
