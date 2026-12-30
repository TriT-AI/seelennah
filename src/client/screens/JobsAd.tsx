import { useEffect, useRef, useState } from "react";
import { type Draft, MAX_DRAFTS, MAX_EXTRA_BYTES, textBytes, tidy } from "../../jobs/draft";
import { parseAdReading, readAdMessages } from "../../jobs/adPrompts";
import { adReadingSchema } from "../../jobs/schemas";
import { fitGaps } from "../../jobs/fit";
import { draftForAd } from "../../jobs/written";
import { AiWaiting, useAiWait } from "../AiWait";
import { adState, createFromAd, type Pending } from "../draftFlow";
import type { AiConfig } from "../jobs";
import { formatCount } from "../jobsFlow";
import type { Seed } from "../jobsList";
import type { Jobs } from "../useJobs";
import type { LeanProfile } from "../../jobs/profile";
import { JobsFit } from "./JobsFit";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; profile: LeanProfile; count: number; drafts: Record<string, Draft>; seed?: Seed; onBack: () => void; onCreated: (id: string, ad: string) => Promise<void> };

/** Dán tin tuyển dụng. AI của bạn đọc nó; chỉ khi đọc đúng khuôn thì mới tạo bản soạn. */
export function JobsAd({ jobs, ai, profile, count, drafts, seed, onBack, onCreated }: Props) {
  const [ad, setAd] = useState(seed?.ad ?? "");
  const [extra, setExtra] = useState("");
  const pending = useRef<Pending>({ id: null }); // id của bản đang tạo: giữ qua các lần bấm lại (xem createFromAd)
  const wait = useAiWait();
  const state = adState(ad);
  const extraBytes = textBytes(tidy(extra));
  const same = draftForAd(drafts, ad);
  const full = count >= MAX_DRAFTS;

  const read = () => jobs.run(() => wait.run(async (call) => {
    if (!state.canRead || extraBytes > MAX_EXTRA_BYTES) return;
    // Chỉ ghi sau khi đọc được: đọc hỏng thì không để lại gì.
    const made = await createFromAd(pending.current, ad, extra, Date.now(),
      async (draft) => parseAdReading(await call.ask(ai, readAdMessages(draft.ad, draft.extra), adReadingSchema)), jobs.saveDraft);
    await onCreated(made.id, ad);
  }));

  // Từ một tin có đủ mô tả thì đọc luôn: người dùng vừa bấm Soạn, cạnh câu "Tin này sẽ gửi tới AI của bạn". Đúng một lần.
  // Không tự đọc khi có điều cần quyết trước: đã có bản soạn cho tin này, hết chỗ, tin quá dài hay lệch với hồ sơ.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || jobs.busy || !seed?.complete) return;
    asked.current = true;
    if (!same && !full && state.canRead && fitGaps(ad, profile).length === 0) void read();
  }, [jobs.busy]);
  const waiting = (
    <AiWaiting wait={wait} label="AI đang đọc tin…" parts={[
      { keys: ["must"], title: "Yêu cầu" }, { keys: ["culture"], title: "Văn hóa" }, { keys: ["hypotheses"], title: "Điều họ có thể cần (đoán)" },
    ]} />
  );

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void read(); }}>
      <Header title="Tin tuyển dụng" onBack={onBack} />
      <div className="stack">
        <p className="hint">Bấm Đọc tin thì chỉ chữ trong các ô dưới được gửi tới AI của bạn.</p>
        {seed?.complete && waiting}
        {seed && <p className="note" role="status">{seed.note}</p>}
        {seed?.link && <a className="jobs__open" href={seed.link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Mở tin gốc</a>}
        {full && <p className="warning" role="alert">Đã có {MAX_DRAFTS} bản soạn. Xóa bớt bản cũ nhé.</p>}
        <label>
          <span className="visually-hidden">Tin tuyển dụng</span>
          <textarea className="jobs__cv" rows={10} value={ad} onChange={(e) => setAd(e.target.value)} placeholder="Dán tin tuyển dụng ở đây" spellCheck={false} />
        </label>
        <p className={state.problem ? "error" : "hint"} role={state.problem ? "alert" : undefined}>
          {formatCount(state.bytes)}/{formatCount(9000)} byte{state.problem && ` · ${state.problem}`}
        </p>
        {same && !jobs.busy && (
          <section className="card stack" aria-label="Bản đã có">
            <p className="jobs__text">Bạn đã soạn cho tin này{same.letter && same.cv ? ", có cả thư và CV" : same.letter ? ", đã có thư" : same.cv ? ", đã có CV" : ""}. Mở lại thì không phải gọi AI.</p>
            <button type="button" disabled={jobs.busy} onClick={() => void jobs.run(() => onCreated(same.id, ad))}>Mở bản đã có</button>
          </section>
        )}
        <JobsFit ad={ad} profile={profile} />
        <p className="hint">LinkedIn: chụp màn hình, giữ tay lên chữ trong ảnh để chép.</p>
        <label>
          Giới thiệu công ty (không bắt buộc)
          <textarea rows={4} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Đoạn “Über uns” hay tin tức bạn tìm được" spellCheck={false} />
          {extraBytes > MAX_EXTRA_BYTES && <span className="error" role="alert">Đoạn này dài quá ({formatCount(extraBytes)}/{formatCount(MAX_EXTRA_BYTES)} byte).</span>}
        </label>
        {!seed?.complete && waiting}
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || full || !state.canRead || extraBytes > MAX_EXTRA_BYTES}>{jobs.busy ? "AI đang đọc tin…" : "Đọc tin"}</button>
      </div>
    </form>
  );
}
