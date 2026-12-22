import { useRef, useState } from "react";
import { MAX_DRAFTS, MAX_EXTRA_BYTES, textBytes, tidy } from "../../jobs/draft";
import { parseAdReading, readAdMessages } from "../../jobs/adPrompts";
import { adReadingSchema } from "../../jobs/schemas";
import { askAi } from "../ai";
import { adState, createFromAd } from "../draftFlow";
import type { AiConfig } from "../jobs";
import { formatCount } from "../jobsFlow";
import type { Seed } from "../jobsList";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; count: number; seed?: Seed; onBack: () => void; onCreated: (id: string) => void };

/** Dán tin tuyển dụng. AI của bạn đọc nó; chỉ khi đọc đúng khuôn thì mới tạo bản soạn. */
export function JobsAd({ jobs, ai, count, seed, onBack, onCreated }: Props) {
  const [ad, setAd] = useState(seed?.ad ?? "");
  const [extra, setExtra] = useState("");
  const pending = useRef<{ id: string | null }>({ id: null }); // id của bản đang tạo: giữ qua các lần bấm lại (xem createFromAd)
  const state = adState(ad);
  const extraBytes = textBytes(tidy(extra));
  const full = count >= MAX_DRAFTS;

  const read = () => jobs.run(async () => {
    if (!state.canRead || extraBytes > MAX_EXTRA_BYTES) return;
    // Chỉ ghi sau khi đọc được: đọc hỏng thì không để lại gì.
    const made = await createFromAd(pending.current, ad, extra, Date.now(),
      async (draft) => parseAdReading(await askAi(ai, readAdMessages(draft.ad, draft.extra), { format: adReadingSchema })), jobs.saveDraft);
    onCreated(made.id);
  });

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void read(); }}>
      <Header title="Tin tuyển dụng" onBack={onBack} />
      <div className="stack">
        <p className="hint">Chỉ chữ trong các ô bên dưới mới được gửi tới AI của bạn, khi bạn bấm Đọc tin. Seelennah không tự mở trang web của công ty.</p>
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
        <p className="hint">Thấy tin trong app LinkedIn? Chụp màn hình, mở ảnh, giữ ngón tay lên chữ để chép (Live Text của iPhone), rồi dán vào đây.</p>
        <label>
          Giới thiệu công ty (không bắt buộc)
          <textarea rows={4} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Đoạn “Über uns” hay tin tức bạn tìm được" spellCheck={false} />
          {extraBytes > MAX_EXTRA_BYTES && <span className="error" role="alert">Đoạn này dài quá ({formatCount(extraBytes)}/{formatCount(MAX_EXTRA_BYTES)} byte).</span>}
        </label>
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || full || !state.canRead || extraBytes > MAX_EXTRA_BYTES}>{jobs.busy ? "AI đang đọc tin…" : "Đọc tin"}</button>
      </div>
    </form>
  );
}
