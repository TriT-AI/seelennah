import { type ReactNode, useState } from "react";
import { type GrammarSentence, type Point, type Question, type Typed } from "../../study/grammar";
import type { Verdict } from "../../study/order";
import { shuffled } from "../../study/random";
import { Burst } from "../Flame";
import { Momo, type MomoMood } from "../Momo";
import { Write } from "./StudyWrite";

/** "-st" không được gãy thành "-" ở cuối dòng và "st" ở dòng sau. */
const endings = (text: string) => text.replace(/(^|[\s(])-(?=\p{L})/gu, "$1\u2011");

type Props = {
  title: string; lang: string;
  /** Có giá trị sau khi trả lời, ở theme có Momo. */
  mood: MomoMood | null;
  /** Nút nghe một câu. */
  listen: (text: string) => ReactNode;
  onNext: () => void;
};

/** Quy tắc và hai câu ví dụ, trước khi luyện. */
export function GrammarRule({ point, lang, listen, onNext }: Omit<Props, "mood" | "title"> & { point: Point }) {
  return (
    <>
      <div className="study__card study__card--quiz drill" data-drill="rule">
        <p className="study__kind">Ngữ pháp 📐</p>
        <h2 className="grammar__title">{point.title}</h2>
        <p className="grammar__rule">{endings(point.rule)}</p>
        <ul className="grammar__examples">
          {point.sentences.slice(0, 2).map(({ text, meaning }) => (
            <li key={text}>
              <div><b lang={lang}>{text}</b><small>{meaning}</small></div>
              {listen(text)}
            </li>
          ))}
        </ul>
      </div>
      <button type="button" onClick={onNext}>Luyện thử</button>
    </>
  );
}

/** Bậc hiểu: đọc câu, chọn nghĩa. Phải nhìn dạng từ mới trả lời được. */
export function GrammarQuestion({ title, question, lang, mood, listen, hidden, tapped, onAnswer, onNext }: Props & {
  /** Câu nghe: hiện cái này thay cho chữ, tới khi trả lời. */
  hidden?: ReactNode;
  question: Question; onAnswer: (right: boolean) => void;
  /** Bỏ qua cú chạm thừa: các lựa chọn hiện ra đúng chỗ nút vừa bấm. */
  tapped: (action: () => void) => () => void;
}) {
  const [options] = useState(() => shuffled([question.right, ...question.wrong]));
  const [chosen, setChosen] = useState<string | null>(null);
  const right = chosen === question.right;
  return (
    <>
      <div className={`study__card study__card--quiz drill ${chosen !== null && !right ? "study__card--wrong" : ""}`} data-drill="question">
        <p className="study__kind">{title} {hidden ? "🎧" : "👀"}</p>
        {hidden && chosen === null ? hidden : <div className="study__line"><p className="grammar__text" lang={lang}>{question.text}</p>{listen(question.text)}</div>}
        <p className="drill__ask">{question.ask}</p>
        <Result mood={mood} verdict={chosen === null ? null : { right, model: right, why: right ? null : question.why }}>
          <p className="drill__model">{question.right}</p>
        </Result>
      </div>
      {chosen === null || right ? (
        <div className="grammar__options" role="group" aria-label="Chọn câu trả lời">
          {options.map((option) => (
            <button key={option} type="button" className={`secondary ${chosen === option ? "study__answer--right" : ""}`} disabled={chosen !== null && chosen !== option}
              onClick={tapped(() => { if (chosen === null) { setChosen(option); onAnswer(option === question.right); } })}>{option}</button>
          ))}
          {right && mood && <Momo size="peek" mood={mood} />}
        </div>
      ) : <button type="button" onClick={onNext}>Tiếp</button>}
    </>
  );
}

/** Bậc gõ: từ nghĩa tiếng Việt và các từ ở dạng gốc, tự viết ra cả câu. */
export function GrammarType({ title, item, judge, lang, mood, listen, onAnswer, onNext }: Props & { item: Pick<GrammarSentence, "text" | "meaning" | "cue">; judge: (typed: string) => Typed; onAnswer: (verdict: Typed) => void }) {
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<Typed | null>(null);
  const check = (text: string) => {
    const result = judge(text);
    setVerdict(result);
    onAnswer(result);
  };
  const done = verdict?.model === true; // tự sang câu sau
  return (
    <>
      <div className={`study__card study__card--quiz drill ${verdict && !verdict.right ? "study__card--wrong" : ""}`} data-drill="type">
        <p className="study__kind">{title} ✍️</p>
        <p className="drill__ask">{item.meaning}</p>
        <p className="hint" lang={lang}><span className="visually-hidden" lang="vi">Gợi ý: </span>{item.cue}</p>
        <Result mood={mood} verdict={verdict}>
          {verdict && !verdict.right && typed.trim() && <p className="grammar__typed" lang={lang}><span className="visually-hidden" lang="vi">Bạn gõ: </span>{typed}</p>}
          <div className="study__line"><Model text={item.text} missing={verdict?.missing ?? []} lang={lang} />{listen(item.text)}</div>
        </Result>
        {done && mood && <Momo size="peek" mood={mood} />}
      </div>
      {verdict && !done ? <button type="button" onClick={onNext}>Tiếp</button>
        : <Write value={typed} onChange={setTyped} disabled={verdict !== null} lang={lang} maxLength={120} onCheck={() => check(typed)} onGiveUp={() => { setTyped(""); check(""); }} />}
    </>
  );
}

/** Kết quả. Vùng này có sẵn từ trước, vì VoiceOver chỉ đọc vùng báo tin đã có trong trang. */
export function Result({ verdict, mood, children }: { verdict: Verdict | null; mood: MomoMood | null; children: ReactNode }) {
  return (
    <div className="drill__result" role="status">
      {verdict?.model && <><Burst /><p className="visually-hidden">Đúng rồi</p></>}
      {verdict && !verdict.model && (
        <>
          <div className="study__said">
            {mood && <Momo size="inline" mood={mood} />}
            <p className={verdict.right ? "study__right" : "study__wrong"}>{verdict.right ? "Cũng đúng. Câu mẫu:" : "Gần được rồi"}</p>
          </div>
          {children}
          {verdict.why && <p className="drill__why">{endings(verdict.why)}</p>}
        </>
      )}
    </div>
  );
}

/** Câu mẫu, tô những từ người học gõ thiếu hoặc sai dạng. */
export function Model({ text, missing, lang }: { text: string; missing: string[]; lang: string }) {
  const left = [...missing];
  return (
    <p className="drill__model" lang={lang}>
      {text.split(" ").map((word, i) => {
        const at = left.indexOf(word.replace(/[.,!?]/g, ""));
        if (at >= 0) left.splice(at, 1);
        return <span key={i}>{i > 0 && " "}{at >= 0 ? <mark>{word}</mark> : word}</span>;
      })}
    </p>
  );
}
