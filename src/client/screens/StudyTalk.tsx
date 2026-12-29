import { useEffect, useState } from "react";
import type { Typed } from "../../study/grammar";
import { judgeHeard } from "../../study/talk";
import { Burst } from "../Flame";
import { Icon } from "../Icon";
import { Momo, type MomoMood } from "../Momo";
import { canRecord } from "../recorder";
import type { Speech } from "../speech";
import { Live, Player, hush, useRecorder } from "./ChatVoice";
import { Model, Result } from "./GrammarDrill";
import { Write } from "./StudyWrite";

type Props = {
  text: string; meaning: string; lang: string; speech: Speech;
  /** Có giá trị sau khi trả lời, ở theme có Momo. */
  mood: MomoMood | null;
  /** Bỏ qua cú chạm thừa: các nút thay nhau ở cùng một chỗ. */
  tapped: (action: () => void) => () => void;
  onNext: () => void;
};

export const Replay = ({ text, speech }: { text: string; speech: Speech }) => (
  <div className="talk__play">
    <button type="button" className="secondary" onClick={() => speech.say(text)}><Icon name="sound" />Nghe lại</button>
    <button type="button" className="secondary" onClick={() => speech.say(text, true)}>Chậm hơn</button>
  </div>
);

/** Nghe một câu rồi chép lại. Nghĩa chỉ hiện sau khi trả lời, để phải dựa vào tai. */
export function StudyHear({ text, meaning, lang, speech, mood, listen, onAnswer, onNext }: Omit<Props, "tapped"> & { listen: React.ReactNode; onAnswer: (verdict: Typed) => void }) {
  const [typed, setTyped] = useState("");
  const [verdict, setVerdict] = useState<Typed | null>(null);
  const check = (said: string) => {
    const result = judgeHeard(text, said);
    setVerdict(result);
    onAnswer(result);
  };
  const wrong = verdict !== null && !verdict.right;
  return (
    <>
      <div className={`study__card study__card--quiz drill ${wrong ? "study__card--wrong" : ""}`} data-drill="hear">
        <p className="study__kind">Nghe rồi chép 🎧</p>
        {!verdict && <Replay text={text} speech={speech} />}
        <Result mood={mood} verdict={verdict}>
          {typed.trim() && <p className="grammar__typed" lang={lang}><span className="visually-hidden" lang="vi">Bạn gõ: </span>{typed}</p>}
          <div className="study__line"><Model text={text} missing={verdict?.missing ?? []} lang={lang} />{listen}</div>
        </Result>
        {verdict && <p className="hint">{meaning}</p>}
        {verdict?.right && mood && <Momo size="peek" mood={mood} />}
      </div>
      {wrong ? <button type="button" onClick={onNext}>Tiếp</button>
        : <Write value={typed} onChange={setTyped} disabled={verdict !== null} lang={lang} maxLength={120} onCheck={() => check(typed)} onGiveUp={() => { setTyped(""); check(""); }} />}
    </>
  );
}

/**
 * Nói theo rồi nghe lại mình. Người học tự chấm: máy chấm được thì phải gửi giọng đi nơi khác.
 * Bản ghi chỉ nằm trong bộ nhớ của thẻ này. Rời thẻ bằng đường nào thì `useRecorder` cũng tắt micro và bỏ nó.
 */
export function StudySay({ label, text, meaning, lang, speech, mood, tapped, onAnswer, onNext, onSkip }: Props & { label: string; onAnswer: (right: boolean) => void; onSkip: () => void }) {
  const [recorder, rec] = useRecorder(false);
  const [aloud, setAloud] = useState(false); // nói mà không ghi: không có micro, hoặc không cho dùng
  const [rated, setRated] = useState<boolean | null>(null);
  const live = rec.at === "asking" || rec.at === "on";
  useEffect(() => () => hush(), []);
  const start = tapped(() => {
    speech.hush(); // không thì micro ghi luôn câu mẫu
    hush();
    if (rec.at === "done") recorder.drop();
    void recorder.start();
  });
  const rate = (right: boolean) => tapped(() => {
    if (rated !== null) return;
    hush();
    setRated(right);
    onAnswer(right);
  });
  const mic = canRecord();
  const rating = rec.at === "done" || (aloud && !live);
  return (
    <>
      <div className={`study__card study__card--quiz drill ${rated === false ? "study__card--wrong" : ""}`} data-drill="say">
        <p className="study__kind">{label} 🎙️</p>
        <div className="study__line">
          <p className="grammar__text" lang={lang}>{text}</p>
          {speech.can(text) && <button type="button" className="icon study__listen" aria-label="Nghe câu" disabled={live} onClick={() => { hush(); speech.say(text); }}><Icon name="sound" /></button>}
        </div>
        <p className="hint">{meaning}</p>
        {/* Một tiếng mỗi lúc: mở bản ghi của mình thì câu mẫu im. */}
        <div className="talk__mine" onPlayCapture={() => speech.hush()}>
          {rec.at === "on" ? <div className="recording"><Live recorder={recorder} since={rec.since} /></div>
            : rec.at === "done" ? <div className="recording"><Player bytes={rec.clip.bytes} s={rec.clip.s} label="Nghe lại mình" /></div>
            : <p className={rec.at === "idle" && rec.error ? "error" : "hint"} role="status">{rec.at === "asking" ? "Đang mở micro…" : rec.error ?? (aloud ? "" : "Nghe câu mẫu rồi nói theo")}</p>}
        </div>
        {rating && rated === null && <p className="drill__ask">Nghe giống chưa?</p>}
        <div className="drill__result" role="status">
          {rated && <><Burst /><p className="visually-hidden">Tốt lắm</p></>}
          {rated === false && <div className="study__said">{mood && <Momo size="inline" mood={mood} />}<p>Không sao, nói thêm lần nữa là quen</p></div>}
        </div>
        {rated && mood && <Momo size="peek" mood={mood} />}
      </div>
      {rated === false ? <button type="button" onClick={onNext}>Tiếp</button>
        : live ? <button type="button" className="talk__stop" disabled={rec.at !== "on"} onClick={() => recorder.stop()}><Icon name="stop" />Dừng</button>
        : (
          <div className="talk__actions">
            {rating && (
              <div className="study__actions" role="group" aria-label="Nghe giống chưa?">
                <button type="button" className="secondary" disabled={rated !== null} onClick={rate(false)}>Chưa giống</button>
                <button type="button" disabled={rated !== null} onClick={rate(true)}>Giống rồi</button>
              </div>
            )}
            <div className="study__actions">
              {mic && (rating ? <button type="button" className="secondary" disabled={rated !== null} onClick={start}><Icon name="mic" />Nói lại</button>
                : rec.error !== undefined ? <button type="button" className="secondary" onClick={start}>Thử lại</button>
                : <button type="button" onClick={start}><Icon name="mic" />Nói theo</button>)}
              {!rating && (!mic || rec.error !== undefined) && <button type="button" onClick={tapped(() => setAloud(true))}>Đã nói to</button>}
              <button type="button" className="secondary" disabled={rated !== null} onClick={tapped(onSkip)}>Để sau</button>
            </div>
          </div>
        )}
    </>
  );
}
