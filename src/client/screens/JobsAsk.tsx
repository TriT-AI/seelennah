import { useEffect, useRef, useState } from "react";
import { droppedStory, fallbackStory, interview, storyEntry, storyNumbersUnknown, TARGET_STORIES } from "../../jobs/interview";
import { type Analysis, parseTurn, type Qa, questionMessages, type Story } from "../../jobs/prompts";
import { turnSchema } from "../../jobs/schemas";
import { AutoText } from "../AutoText";
import { AiWaiting, useAiWait } from "../AiWait";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { MAX_ANSWER_UI, SKIPPED, cleanAnswer, clipToBudget, formatCount, hasRoom, roomLeft, withAnswer } from "../jobsFlow";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Answers = { qa: Qa[]; done: boolean };
type Props = {
  jobs: Jobs; ai: AiConfig; cv: string; profile: Analysis; answers: Answers | undefined; onBack: () => void; onDone: (note?: string) => void;
  /** Lối ra khi AI hỏng mãi: Thử lại không bao giờ được. */
  onChangeAi: () => void;
};
const NO_ROOM = "Gần hết chỗ lưu nên dừng hỏi.";
type Pending = { after: number; question?: string; reply?: string; story?: Story };
const FIELDS: [keyof Story, string][] = [["title", "Tên chuyện"], ["context", "Bối cảnh"], ["action", "Việc mình làm"], ["result", "Kết quả"]];

/** Phỏng vấn dạng chat. Mỗi câu trả lời được lưu ngay; mỗi chuyện thành một thẻ bạn xác nhận. */
export function JobsAsk({ jobs, ai, cv, profile, answers, onBack, onDone, onChangeAi }: Props) {
  const qa = answers?.qa ?? [];
  // Buổi đã đóng mà mở lại khi đủ chuyện nghĩa là muốn kể thêm; đủ ngay trong buổi này thì dừng và hỏi.
  const [more, setMore] = useState(() => answers?.done === true && interview(qa).stories >= TARGET_STORIES);
  const state = interview(qa, more);
  const [enough, setEnough] = useState(false); // AI báo đủ: nói ra và chờ bấm, không tự rời màn
  const crowded = state.phase !== "done" && !hasRoom(answers); // chữ có dấu tốn chỗ: không còn đủ để nhận thêm một câu trả lời đáng kể
  const closed = state.phase === "done" || crowded || enough;
  // Câu hỏi và thẻ gắn với số mục đã có: dữ liệu đổi (máy khác ghi) thì cái cũ không còn hợp, bỏ đi và hỏi lại.
  const [turn, setTurn] = useState<Pending | null>(null);
  const [edit, setEdit] = useState<Story | null>(null);
  const [edited, setEdited] = useState(false); // tự sửa thẻ thì chữ trong đó là của bạn
  const [text, setText] = useState("");
  const asked = useRef<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const wait = useAiWait();
  const step = `${qa.length}:${more}`;

  const finish = async () => {
    await jobs.save("answers", { qa, done: true });
    onDone();
  };

  const next = () => jobs.run(() => wait.run(async ({ ask }) => {
    const after = qa.length;
    if (closed) return;
    const summarize = state.phase === "summarize";
    const reply = parseTurn(await ask(ai, questionMessages(cv, profile.profile, qa, summarize), turnSchema));
    if (!reply) throw userError("AI trả lời lỗi. Bấm Thử lại.");
    setEdit(null);
    setEdited(false);
    // Đến lúc tóm mà AI cứ hỏi tiếp: dừng là dừng, app tự dựng thẻ.
    if ("story" in reply) setTurn({ after, story: reply.story });
    else if (summarize) setTurn({ after, story: fallbackStory(qa) });
    else if ("done" in reply) setEnough(true);
    else setTurn({ after, ...reply });
    setText("");
  }));

  useEffect(() => {
    if (closed || asked.current === step) return; // StrictMode chạy hiệu ứng hai lần: mỗi lượt chỉ gọi AI một lần
    asked.current = step;
    void next();
  }, [step, closed]);

  const current = turn && turn.after === qa.length && !closed ? turn : null;
  const question = current?.question ?? null;
  const story = current?.story ?? null;
  // Đang chờ AI, hoặc chưa kịp hỏi cho lượt này (lần vẽ đầu, trước khi hiệu ứng chạy). Ngoài lúc đó mà vẫn chưa có gì
  // (AI hỏng, hoặc lượt hỏi bị bỏ vì đang lưu dở) thì phải có lối ra, không được treo ở "AI đang nghĩ".
  const thinking = jobs.busy || asked.current !== step;
  const answer = cleanAnswer(text);
  const unknown = story && !edited ? storyNumbersUnknown(story, cv, qa) : [];

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [qa.length, question, story]);

  const record = (a: string) => jobs.run(async () => {
    if (!question) return;
    const saved = withAnswer(answers, question, a);
    await jobs.save("answers", { qa: saved.qa, done: !hasRoom(saved) || saved.done });
    setText("");
    if (!hasRoom(saved)) onDone(NO_ROOM); // hết chỗ thì kết thúc như bấm "Đủ rồi"
  });
  // Không tự đánh dấu "xong" ở đây: màn sẽ nhảy về tổng quan trước khi người dùng thấy lời kết. Nút "Xong" làm việc đó.
  const keep = (entry: Qa) => jobs.run(() => jobs.save("answers", { qa: [...qa, entry], done: answers?.done ?? false }));

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); if (answer) void record(answer); }}>
      <Header title="Kể chuyện" onBack={onBack} />
      <div className="stack">
        {!closed && <p className="hint" role="status">{state.stories < TARGET_STORIES ? `Chuyện ${state.stories + 1} trong ${TARGET_STORIES}` : `Chuyện ${state.stories + 1}`}</p>}

        <ol className="jobs__talk" aria-label="Cuộc trò chuyện">
          {qa.map((item, i) => item.story ? (item.a !== SKIPPED && (
            <li key={i} className="jobs__storyCard"><strong>{item.q}</strong><p className="jobs__text">{item.a}</p></li>
          )) : (
            <li key={i}>
              <p className="jobs__bubble jobs__text">{item.q}</p>
              <p className="jobs__bubble jobs__bubble--me jobs__text">{item.a}</p>
            </li>
          ))}
        </ol>

        {current?.reply && <p className="jobs__bubble jobs__text">{current.reply}</p>}
        {question && <h2 className="jobs__bubble jobs__question">{question}</h2>}
        {!closed && !current && (wait.since === null
          ? <p className="jobs__bubble" role="status">{thinking ? "AI đang nghĩ câu hỏi…" : "Chưa lấy được câu hỏi."}</p>
          : null)}
        {!closed && !current && <AiWaiting wait={wait} label="AI đang nghĩ câu hỏi…" parts={[{ keys: ["question"] }]} />}

        {story && (
          <section className="jobs__storyCard stack" aria-label="Thẻ chuyện">
            {edit ? (
              <>
                {FIELDS.map(([key, label]) => (
                  <label key={key}>{label}
                    <AutoText rows={key === "title" ? 1 : 3} maxLength={key === "title" ? 80 : 400} value={edit[key]} onChange={(e) => setEdit({ ...edit, [key]: e.target.value })} />
                  </label>
                ))}
                <div className="jobs__row">
                  <button type="button" disabled={jobs.busy || edit.title.trim() === "" || edit.action.trim() === ""} onClick={() => { setTurn({ after: qa.length, story: edit }); setEdit(null); setEdited(true); }}>Xong sửa</button>
                  <button type="button" className="plain" onClick={() => setEdit(null)}>Hủy</button>
                </div>
              </>
            ) : (
              <>
                <strong>{story.title}</strong>
                {FIELDS.slice(1).map(([key, label]) => <p key={key} className="jobs__text"><span className="hint">{label}</span><br />{story[key] || "Chưa có. Bấm Sửa để thêm."}</p>)}
                {unknown.length > 0 && <p className="warning" role="alert">Số {unknown.join(", ")} không có trong CV hay lời bạn kể. Bấm Sửa.</p>}
                <div className="jobs__row">
                  <button type="button" disabled={jobs.busy || unknown.length > 0} onClick={() => void keep(storyEntry(story))}>Đúng</button>
                  <button type="button" className="secondary" disabled={jobs.busy} onClick={() => setEdit(story)}>Sửa</button>
                  <button type="button" className="danger" disabled={jobs.busy} onClick={() => void keep(droppedStory)}>Bỏ</button>
                </div>
              </>
            )}
          </section>
        )}

        {closed && (
          <>
            <p>{crowded ? NO_ROOM : enough ? "Đủ rồi. AI không cần hỏi thêm." : state.canAddMore ? `Đủ ${TARGET_STORIES} chuyện, đủ để viết thư.` : "Đủ rồi, cảm ơn bạn."}</p>
            <button type="button" disabled={jobs.busy} onClick={() => void jobs.run(finish)}>Xong</button>
            {!crowded && state.canAddMore && <button type="button" className="secondary" disabled={jobs.busy} onClick={() => { asked.current = null; setEnough(false); setMore(true); }}>Kể thêm một chuyện</button>}
          </>
        )}

        {question && (
          <>
            {state.tired && <p className="hint">Đã bỏ qua 2 câu. Dừng cũng được.</p>}
            <label>
              <span className="visually-hidden">Câu trả lời của bạn</span>
              <textarea rows={3} readOnly={jobs.busy} maxLength={MAX_ANSWER_UI} value={text} onChange={(e) => setText(clipToBudget(answers, question, e.target.value))} placeholder="Trả lời ở đây" />
              {text.length > 0 && <span className="hint">{formatCount(text.length)}/{formatCount(MAX_ANSWER_UI)}. Còn chỗ cho ít nhất {formatCount(roomLeft(answers, question, text))} chữ.</span>}
            </label>
            {qa.length === 0 && <p className="hint">Đừng nêu tên người khác hay bí mật công ty.</p>}
          </>
        )}
        <JobsProblem jobs={jobs} />
        {question && (
          <div className="jobs__row">
            <button type="submit" disabled={jobs.busy || !answer}>Trả lời</button>
            <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void record(SKIPPED)}>Bỏ qua</button>
            <button type="button" className="plain" disabled={jobs.busy} onClick={() => void jobs.run(finish)}>Đủ rồi</button>
          </div>
        )}
        {story && !edit && <button type="button" className="plain" disabled={jobs.busy} onClick={() => void jobs.run(finish)}>Đủ rồi</button>}
        {!closed && !current && !thinking && (
          <div className="actions">
            <button type="button" onClick={() => void next()}>Thử lại</button>
            <button type="button" className="secondary" onClick={onChangeAi}>Đổi AI</button>
            <button type="button" className="plain" onClick={() => void jobs.run(finish)}>Đủ rồi</button>
          </div>
        )}
        <div ref={end} />
      </div>
    </form>
  );
}
