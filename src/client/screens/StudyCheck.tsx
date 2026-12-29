import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { CheckResult } from "../../study/copy";
import { type Check, judgeWritten, passed } from "../../study/checks";
import type { Lesson } from "../../study/types";
import { useEdgeBack } from "../edgeBack";
import { Burst } from "../Flame";
import { Icon } from "../Icon";
import { Momo, useMomo } from "../Momo";
import { play, soundOn } from "../sounds";
import type { Speech } from "../speech";
import { GrammarQuestion, GrammarType } from "./GrammarDrill";
import { Replay } from "./StudyTalk";

const DOUBLE_TAP_MS = 300, RIGHT_MS = 1200;
const KINDS: Record<Check["kind"], string> = { hear: "Nghe", read: "Đọc", write: "Viết" };
type Score = Record<Check["kind"], number>;

type Props = {
  lesson: Lesson; checks: Check[]; lang: string; speech: Speech; problem: React.ReactNode;
  /** Kết quả lần trước. */
  before: CheckResult | undefined;
  onDone: (right: number) => void; onReview: () => void; onBack: () => void;
};

/** Kiểm tra cuối chủ đề. Không hoàn tác, không hỏi lại câu sai, không đụng lịch ôn. Thoát giữa chừng thì không ghi gì. */
export function StudyCheck({ lesson, checks, lang, speech, problem, before, onDone, onReview, onBack }: Props) {
  const [at, setAt] = useState(0);
  const [score, setScore] = useState<Score>({ hear: 0, read: 0, write: 0 });
  const [repeated] = useState(before !== undefined);
  const timer = useRef(0), changedAt = useRef(Date.now()), answered = useRef(false);
  const barRef = useRef<HTMLElement>(null);
  useEdgeBack(barRef, onBack);
  const check = checks[at];
  const right = score.hear + score.read + score.write;
  // Máy không đọc được câu này thì cho đọc bằng mắt, còn hơn là bắt đoán.
  const hidden = check?.kind === "hear" && speech.can(check.question.text);

  useEffect(() => {
    if (hidden && soundOn()) speech.say(check.question.text);
  }, [at]);
  useEffect(() => () => { clearTimeout(timer.current); speech.hush(); }, []);

  const tapped = (action: () => void) => () => { if (Date.now() - changedAt.current > DOUBLE_TAP_MS) action(); };
  const next = () => {
    clearTimeout(timer.current);
    speech.hush();
    changedAt.current = Date.now();
    answered.current = false;
    setAt((old) => old + 1);
    if (at + 1 === checks.length) { play("done"); onDone(right); }
  };
  const latest = useRef(next);
  latest.current = next;
  const reply = (correct: boolean, model: boolean) => {
    if (answered.current || !check) return;
    answered.current = true;
    changedAt.current = Date.now();
    play(correct ? "right" : "wrong");
    if (correct) setScore((old) => ({ ...old, [check.kind]: old[check.kind] + 1 }));
    if (model) timer.current = window.setTimeout(() => latest.current(), RIGHT_MS);
  };
  const listen = (text: string) => (speech.can(text) ? <button type="button" className="icon study__listen" aria-label="Nghe câu" onClick={() => speech.say(text)}><Icon name="sound" /></button> : null);

  const label = check && `${KINDS[check.kind]} ${at + 1}/${checks.length}`;
  return (
    <main className="page study">
      <header className="study__bar" ref={barRef}>
        <h1 className="visually-hidden">Kiểm tra: {lesson.subtitle}</h1>
        <button type="button" className="icon" aria-label="Dừng kiểm tra" onClick={onBack}><Icon name="close" /></button>
        <div className="bar" role="progressbar" aria-label="Đã trả lời" aria-valuemin={0} aria-valuenow={at} aria-valuemax={checks.length}>
          <span style={{ "--part": at / checks.length } as CSSProperties} />
        </div>
      </header>
      {problem}
      {!check ? <CheckEnd lesson={lesson} score={score} right={right} total={checks.length} each={(kind) => checks.filter((one) => one.kind === kind).length} repeated={repeated} onReview={onReview} onBack={onBack} />
        : check.kind === "write"
          ? <GrammarType key={at} title={label!} item={check} judge={(typed) => judgeWritten(check, typed)} lang={lang} mood={null} listen={listen} onAnswer={({ right, model }) => reply(right, model)} onNext={tapped(next)} />
          : <GrammarQuestion key={at} title={label!} question={check.question} lang={lang} mood={null} listen={listen} tapped={tapped}
              hidden={hidden ? <Replay text={check.question.text} speech={speech} /> : undefined} onAnswer={(right) => reply(right, right)} onNext={tapped(next)} />}
    </main>
  );
}

function CheckEnd({ lesson, score, right, total, each, repeated, onReview, onBack }: { lesson: Lesson; score: Score; right: number; total: number; each: (kind: Check["kind"]) => number; repeated: boolean; onReview: () => void; onBack: () => void }) {
  const momo = useMomo(), good = passed({ right, total });
  return (
    <>
      <section className="hero hero--end" role="status">
        <div className="hero__flame">{momo ? <Momo size="hero" mood="feast" /> : <span aria-hidden="true">🏁</span>}{good && <Burst />}</div>
        <h2>Đúng {right}/{total} câu</h2>
        <p>{good ? `Vững chủ đề ${lesson.subtitle} rồi` : "Nên ôn lại chủ đề này. Muốn đi tiếp cũng được."}</p>
        <ul className="plan__score">{(Object.keys(KINDS) as Check["kind"][]).map((kind) => <li key={kind}><b>{score[kind]}/{each(kind)}</b> {KINDS[kind].toLowerCase()}</li>)}</ul>
        {repeated && <p className="hint">Bạn đã gặp các câu này, nên điểm dễ cao hơn lần đầu.</p>}
      </section>
      <div className="actions">
        {!good && <button type="button" onClick={onReview}>Ôn {lesson.subtitle}</button>}
        <button type="button" className={good ? "" : "secondary"} onClick={onBack}>{good ? "Xong" : "Để sau"}</button>
      </div>
    </>
  );
}
