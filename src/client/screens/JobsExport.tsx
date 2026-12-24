import { useRef, useState } from "react";
import type { Contact, Draft } from "../../jobs/draft";
import { cvDoc, fileName, letterDoc } from "../../jobs/document";
import { exportBlockers } from "../../jobs/drafting";
import type { LeanProfile } from "../../jobs/profile";
import type { Qa } from "../../jobs/prompts";
import { type DraftShare, buildDraftShare } from "../../jobs/share";
import { WRITING } from "../../jobs/writing";
import { type Companion, draftIntro, draftTitle } from "../companion";
import { userError } from "../errors";
import { shareOrDownload } from "../export/save";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { JobsShare } from "./JobsShare";
import { Header } from "./Welcome";

type Kind = "letter" | "cv";
type Format = "pdf" | "docx";
type Props = {
  jobs: Jobs; draft: Draft; contact: Contact | undefined; cv: string; qa: Qa[]; profile: LeanProfile;
  onBack: () => void; onContact: () => void; onReview: () => void;
  /** Có khi đã ghép cặp. Thiếu thì không có nút gửi nào. */
  companion?: Companion | null;
};

const BUTTONS: { kind: Kind; format: Format; label: string }[] = [
  { kind: "letter", format: "pdf", label: "Thư (PDF)" },
  { kind: "letter", format: "docx", label: "Thư (Word)" },
  { kind: "cv", format: "pdf", label: "CV (PDF)" },
  { kind: "cv", format: "docx", label: "CV (Word)" },
];
const RESULT: Record<"shared" | "downloaded", string> = { shared: "Đã chia sẻ.", downloaded: "Đã tải về máy." };

/**
 * Xuất file. Hai bước vì iPhone: (1) "Thư (PDF)"... tạo file trên máy (mất vài giây); (2) "Chia sẻ hoặc lưu" là một cú chạm
 * mới, chạy `share` ngay. Tạo xong mà share luôn thì cú chạm đã hết hạn và iPhone từ chối. Không có request nào khi tạo file.
 * Thư viện PDF và Word chỉ tải ở đây (import động), nên chunk chính không nặng thêm.
 */
export function JobsExport({ jobs, draft, contact, cv, qa, profile, onBack, onContact, onReview, companion }: Props) {
  const [made, setMade] = useState<{ file: File; label: string } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<DraftShare | null>(null); // thứ đang chờ xác nhận gửi cho người ấy
  const [tooLong, setTooLong] = useState<Kind | null>(null);
  const input = { cv, qa, profile, draft };
  const blockers = { letter: exportBlockers(draft, contact, input, "letter"), cv: exportBlockers(draft, contact, input, "cv") };

  const build = (kind: Kind, format: Format, label: string) => jobs.run(async () => {
    setMade(null);
    setNote(null);
    if (!contact || blockers[kind].length > 0) return; // nút đã tắt; chặn thêm ở đây phòng gọi lạc
    const rules = WRITING[draft.lang];
    const doc = kind === "letter" ? letterDoc(draft, contact, new Date()) : cvDoc(draft, contact);
    const name = fileName(kind, rules, contact.name, draft.company, format);
    const lib = await import("../export");
    try {
      setMade({ file: await lib.buildFile(kind, format, doc, name), label });
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code === "too_long") throw userError(kind === "letter" ? "Thư dài hơn một trang A4. Rút gọn rồi thử lại." : "CV dài hơn hai trang A4. Rút gọn rồi thử lại.");
      if (code === "missing_chars") {
        const chars = (await lib.unprintable(doc)).join(" ");
        throw userError(`Phông không có các chữ: ${chars}. Chúng nằm trong thông tin liên hệ hoặc trong bản soạn: sửa ở “Sửa thông tin liên hệ” hay “Xem lại bản soạn” bên dưới, hoặc xuất bản Word.`);
      }
      if (code === "line_too_long") throw userError("Địa chỉ hay tên công ty dài quá, không vừa khung đầu thư. Rút gọn ở Thông tin liên hệ rồi thử lại, hoặc xuất bản Word.");
      if (code === "font_failed") throw userError("Không tải được phông chữ. Kiểm tra mạng rồi thử lại.");
      throw userError("Không tạo được file. Thử lại nhé.");
    }
  });

  // Gọi share NGAY trong cú chạm này: không `await` gì trước nó (kể cả jobs.run).
  const sharing = useRef(false); // chặn bấm đúp: bảng chia sẻ thứ hai sẽ bị từ chối, hay tải thêm một bản về máy
  const share = async () => {
    if (!made || sharing.current) return;
    sharing.current = true;
    let result;
    try {
      result = await shareOrDownload(made.file);
    } finally {
      sharing.current = false;
    }
    setNote(result === "retry" ? "Bấm Chia sẻ lần nữa nhé." : result === "cancelled" ? null : RESULT[result]);
  };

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
        warning={`${companion.partnerName} sẽ đọc được toàn bộ nội dung dưới đây và có thể chép đi. Phần Thông tin liên hệ của bạn không được gửi kèm; nhưng nếu chính bản nháp có tên hay số điện thoại thì người ấy cũng thấy.`}
        onSend={() => companion.send(draftIntro(confirm), { draft: confirm })} onClose={() => setConfirm(null)} />
    );
  }

  const all = [...new Set([...blockers.letter, ...blockers.cv])];
  return (
    <main className="page jobs">
      <Header title="Xuất file" onBack={onBack} />
      <div className="stack">
        <p className="jobs__text"><strong>{draft.role}</strong>{draft.company ? `, ${draft.company}` : ""}</p>
        <p className="hint">File được tạo ngay trên máy bạn. Seelennah không gửi nó đi đâu. Sau khi bạn chia sẻ, file nằm ngoài sự bảo vệ của app.</p>
        {all.length > 0 && (
          <ul className="jobs__issues" role="alert" aria-label="Chưa xuất được">
            {all.map((text) => <li key={text} className="error">{text}</li>)}
          </ul>
        )}
        <button type="button" className="secondary" onClick={onContact}>{contact ? "Sửa thông tin liên hệ" : "Điền thông tin liên hệ"}</button>
        <JobsProblem jobs={jobs} />
        <div className="jobs__row jobs__row--two">
          {BUTTONS.map(({ kind, format, label }) => (
            <button key={label} type="button" className={made?.label === label ? "" : "secondary"} disabled={jobs.busy || blockers[kind].length > 0} onClick={() => void build(kind, format, label)}>{label}</button>
          ))}
        </div>
        {jobs.busy && <p role="status">Đang tạo file…</p>}
        {made && !jobs.busy && (
          <section className="card stack" aria-label="File đã tạo">
            <p className="jobs__text">Đã tạo {made.label}: {made.file.name}</p>
            <button type="button" onClick={() => void share()}>Chia sẻ hoặc lưu</button>
          </section>
        )}
        {note && <p role="status" className="note">{note}</p>}
        {companion && kinds.length > 0 && (
          <section className="card stack" aria-label={`Gửi cho ${companion.partnerName} đọc`}>
            <p className="jobs__text"><strong>Gửi cho {companion.partnerName} đọc</strong></p>
            <p className="hint">Chỉ gửi khi bạn bấm. Bạn sẽ thấy đúng nội dung trước khi gửi. Thông tin liên hệ không đi kèm.</p>
            <div className="actions">
              {kinds.map((kind) => (
                <button key={kind} type="button" className="secondary" onClick={() => ask(kind)}>{kind === "letter" ? "Gửi thư" : "Gửi CV"} cho {companion.partnerName} đọc</button>
              ))}
            </div>
            {tooLong && <p className="error" role="alert">{tooLong === "letter" ? "Thư" : "CV"} này dài quá để gửi qua tin nhắn. Rút gọn bản soạn rồi thử lại.</p>}
          </section>
        )}
        <button type="button" className="plain" onClick={onReview}>Xem lại bản soạn</button>
      </div>
    </main>
  );
}
