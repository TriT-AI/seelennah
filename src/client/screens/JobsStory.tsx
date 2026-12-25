import { useEffect, useRef, useState } from "react";
import type { Draft } from "../../jobs/draft";
import { parseStoryPick, storyMessages } from "../../jobs/adPrompts";
import { storyCandidates } from "../../jobs/interview";
import type { LeanProfile } from "../../jobs/profile";
import type { Qa } from "../../jobs/prompts";
import { storySchema } from "../../jobs/schemas";
import { AiWaiting, useAiWait } from "../AiWait";
import { setStory, storyValid } from "../draftFlow";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import type { Jobs } from "../useJobs";
import { JobsBrief } from "./JobsDetail";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; ai: AiConfig; cv: string; profile: LeanProfile; draft: Draft; qa: Qa[]; onBack: () => void; onTell: () => void; /** Báo TRƯỚC khi lưu chuyện: lưu xong thì màn viết có chạy luôn không. */ onWrite: (now: boolean) => void; /** false: đang bị màn kể chuyện che, đừng gọi AI. */ active: boolean };

/** Chọn MỘT chuyện thật làm bằng chứng. AI đề xuất, bạn đổi được. */
export function JobsStory({ jobs, ai, cv, profile, draft, qa, onBack, onTell, onWrite, active }: Props) {
  const usable = storyCandidates(qa).map((i) => ({ item: qa[i]!, i }));
  const [pick, setPick] = useState<number | null>(storyValid(draft, qa) ? draft.story : null);
  const [reason, setReason] = useState<string | null>(null);
  const asked = useRef(false);
  const wait = useAiWait();

  const suggest = () => jobs.run(() => wait.run(async ({ ask }) => {
    const confirmed = draft.hypotheses.filter((h) => h.status === "confirmed").map((h) => h.text);
    if (!draft.reading || usable.length === 0) return;
    const answer = parseStoryPick(await ask(ai, storyMessages(draft.reading, confirmed, qa), storySchema), qa);
    if (!answer) throw userError("AI chưa chọn được. Bạn tự chọn bên dưới.");
    setPick(answer.answer);
    setReason(answer.reason);
  }));

  useEffect(() => {
    if (!active || asked.current || pick !== null || usable.length === 0) return; // StrictMode chạy hiệu ứng hai lần: chỉ hỏi AI một lần
    asked.current = true;
    void suggest();
  }, [usable.length === 0, active]);

  if (usable.length === 0) {
    return (
      <main className="page jobs">
        <Header title="Chọn chuyện" onBack={onBack} />
        <div className="stack">
          <p>Chưa có chuyện nào để làm bằng chứng. Kể một chuyện rồi viết tiếp.</p>
          <button type="button" onClick={onTell}>Kể chuyện</button>
        </div>
      </main>
    );
  }

  const use = (write: boolean) => {
    if (pick === null) return;
    void jobs.run(async () => {
      onWrite(write);
      await jobs.replaceDraft(draft, setStory(draft, pick));
    });
  };

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); use(true); }}>
      <Header title="Chọn chuyện" onBack={onBack} />
      <div className="stack">
        <p>Chuyện nào của bạn chứng minh được bạn giải được việc họ cần?</p>
        <JobsBrief draft={draft} cv={cv} qa={qa} profile={profile} />
        <AiWaiting wait={wait} label="AI đang chọn chuyện…" parts={[{ keys: ["reason"], title: "Vì sao" }]} />
        {reason && <p className="note" role="status">AI đề xuất vì: {reason}</p>}
        <fieldset className="stack">
          <legend className="visually-hidden">Các câu trả lời của bạn</legend>
          {usable.map(({ item, i }) => (
            <label key={i} className="card jobs__pick">
              <input type="radio" name="story" checked={pick === i} onChange={() => { setPick(i); setReason(null); }} />
              <span className="jobs__pickText">
                <span className="hint">{item.q}</span>
                <span className="jobs__text">{item.a}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || pick === null}>Viết với chuyện này</button>
        <button type="button" className="secondary" disabled={jobs.busy || pick === null} onClick={() => use(false)}>Chỉ chọn, chưa viết</button>
        {pick === null && !jobs.busy && <button type="button" className="secondary" onClick={() => void suggest()}>Nhờ AI chọn lại</button>}
      </div>
    </form>
  );
}
