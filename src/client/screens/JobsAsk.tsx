import { useEffect, useRef, useState } from "react";
import { MAX_QUESTIONS, type Analysis, parseTurn, questionMessages } from "../../jobs/prompts";
import { turnSchema } from "../../jobs/schemas";
import { AiWaiting, useAiWait } from "../AiWait";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { MAX_ANSWER_UI, SKIPPED, cleanAnswer, clipToBudget, formatCount, hasRoom, roomLeft, withAnswer } from "../jobsFlow";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Answers = { qa: { q: string; a: string }[]; done: boolean };
type Props = {
  jobs: Jobs; ai: AiConfig; cv: string; profile: Analysis; answers: Answers | undefined; onBack: () => void; onDone: (note?: string) => void;
  /** Lối ra khi AI hỏng mãi: Thử lại không bao giờ được. */
  onChangeAi: () => void;
};
const NO_ROOM = "Chỗ lưu các câu trả lời đã gần đầy nên app dừng hỏi thêm.";

/** AI hỏi từng câu để hiểu bạn hơn. Mỗi câu trả lời được lưu ngay. */
export function JobsAsk({ jobs, ai, cv, profile, answers, onBack, onDone, onChangeAi }: Props) {
  const qa = answers?.qa ?? [];
  const full = qa.length >= MAX_QUESTIONS;
  const crowded = !full && !hasRoom(answers); // chữ có dấu tốn chỗ: không còn đủ để nhận thêm một câu trả lời đáng kể
  const closed = full || crowded;
  // Câu hỏi gắn với số lượt đã có: dữ liệu đổi (máy khác ghi) thì câu cũ không còn hợp, bỏ đi và hỏi lại.
  const [turn, setTurn] = useState<{ after: number; question: string } | null>(null);
  const [text, setText] = useState("");
  const asked = useRef<number | null>(null);
  const wait = useAiWait();

  const finish = async () => {
    await jobs.save("answers", { qa, done: true });
    onDone();
  };

  const next = () => jobs.run(() => wait.run(async ({ ask }) => {
    const after = qa.length;
    if (after >= MAX_QUESTIONS || !hasRoom(answers)) return; // đủ rồi hoặc hết chỗ: không hỏi, không nhận thêm câu nào
    const reply = parseTurn(await ask(ai, questionMessages(cv, profile.profile, qa), turnSchema));
    if (!reply) throw userError("AI trả lời chưa đúng khuôn, bấm Thử lại.");
    if ("done" in reply) return finish();
    setTurn({ after, question: reply.question });
    setText("");
  }));

  useEffect(() => {
    if (closed || asked.current === qa.length) return; // StrictMode chạy hiệu ứng hai lần: mỗi lượt chỉ gọi AI một lần
    asked.current = qa.length;
    void next();
  }, [qa.length, closed]);

  const current = turn && turn.after === qa.length && !closed ? turn.question : null;
  // Đang chờ AI, hoặc chưa kịp hỏi cho lượt này (lần vẽ đầu, trước khi hiệu ứng chạy). Ngoài lúc đó mà vẫn chưa có câu
  // hỏi (AI hỏng, hoặc lượt hỏi bị bỏ vì đang lưu dở) thì phải có lối ra, không được treo ở "AI đang nghĩ".
  const thinking = jobs.busy || asked.current !== qa.length;
  const answer = cleanAnswer(text);

  const record = (a: string) => jobs.run(async () => {
    if (!current) return;
    const saved = withAnswer(answers, current, a);
    const stop = !saved.done && !hasRoom(saved); // hết chỗ thì kết thúc như bấm "Đủ rồi"
    await jobs.save("answers", stop ? { ...saved, done: true } : saved);
    setText("");
    if (saved.done || stop) onDone(stop ? NO_ROOM : undefined);
  });

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); if (answer) void record(answer); }}>
      <Header title="Hỏi thêm" onBack={onBack} />
      <div className="stack">
        <p className="hint" role="status">Đã trả lời {qa.length}/{MAX_QUESTIONS} câu</p>
        {closed ? (
          <>
            <p>{full ? `Đủ ${MAX_QUESTIONS} câu rồi, cảm ơn bạn.` : NO_ROOM}</p>
            <JobsProblem jobs={jobs} />
            <button type="button" disabled={jobs.busy} onClick={() => void jobs.run(finish)}>Xong</button>
          </>
        ) : (
          <>
            {current || wait.since === null ? (
              <div className="card">
                {current ? <h2 className="jobs__question">{current}</h2> : <p role="status">{thinking ? "AI đang nghĩ câu hỏi…" : "Chưa lấy được câu hỏi."}</p>}
              </div>
            ) : null}
            {!current && <AiWaiting wait={wait} label="AI đang nghĩ câu hỏi…" parts={[{ keys: ["question"] }]} />}
            {current && (
              <>
                <label>
                  <span className="visually-hidden">Câu trả lời của bạn</span>
                  <textarea rows={6} maxLength={MAX_ANSWER_UI} value={text} onChange={(e) => setText(clipToBudget(answers, current, e.target.value))} placeholder="Trả lời ở đây" />
                  <span className="hint">{formatCount(text.length)}/{formatCount(MAX_ANSWER_UI)}. Trả lời dài hơn thế sẽ bị cắt bớt. Chỗ lưu còn đủ cho ít nhất {formatCount(roomLeft(answers, current, text))} chữ nữa (chữ có dấu tốn nhiều chỗ hơn).</span>
                </label>
                <p className="hint">Nếu dán đoạn văn của bạn, bỏ tên người khác và chuyện bí mật của công ty trước khi dán.</p>
              </>
            )}
            <JobsProblem jobs={jobs} />
            {current ? (
              <div className="actions">
                <button type="submit" disabled={jobs.busy || !answer}>Trả lời</button>
                <button type="button" className="secondary" disabled={jobs.busy} onClick={() => void record(SKIPPED)}>Bỏ qua</button>
                <button type="button" className="plain" disabled={jobs.busy} onClick={() => void jobs.run(finish)}>Đủ rồi</button>
              </div>
            ) : (
              !thinking && (
                <div className="actions">
                  <button type="button" onClick={() => void next()}>Thử lại</button>
                  <button type="button" className="secondary" onClick={onChangeAi}>Đổi AI</button>
                  <button type="button" className="plain" onClick={() => void jobs.run(finish)}>Đủ rồi</button>
                </div>
              )
            )}
          </>
        )}
      </div>
    </form>
  );
}
