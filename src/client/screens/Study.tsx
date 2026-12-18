import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type Run, covers, dayOf, lengthOf, runOf, sharedStreak } from "../../study/days";
import { DECKS } from "../../study/decks";
import { type FlameState, flameState } from "../../study/flame";
import { type Item, pickWords } from "../../study/lesson";
import type { Card, Deck } from "../../study/types";
import { Burst, Flame } from "../Flame";
import { Icon } from "../Icon";
import { Orbs, type Tone, other } from "../Orbs";
import { play, setSound, soundOn } from "../sounds";
import { useSpeech } from "../speech";
import { DAY_GOAL, type Study, type StudyStore, doneToday, wordsLeft } from "../study";
import { StudySession } from "./StudySession";
import { Header } from "./Welcome";
import { pop, push } from "../nav";

/** Hai người cùng giữ lửa. Chưa ghép cặp thì không có. */
export type Couple = {
  me: string; partner: string; tone: Tone;
  myRun: Run | null; partnerRun: Run | null;
  /** Gửi tin được chưa. */
  ready: boolean;
  onPoke: () => void;
};

type Props = { store: StudyStore; couple?: Couple; unread?: number; onBack: () => void };

const PICTURE: Record<string, string> = {
  "Chào hỏi": "👋", "Gia đình": "💞", "Mua đồ": "🛍️", "Nhà ở": "🛋️", "Một ngày": "⏰", "Thời tiết và sở thích": "⛅", "Trường học": "🎒",
};
const POKED = "poked";

export type Today = FlameState & { mine: boolean; theirs: boolean | null; streak: number };

/** Hôm nay của hai người: ai học rồi, chuỗi bao nhiêu ngày. */
export function todayFor(study: Study, couple: Pick<Couple, "myRun" | "partnerRun"> | undefined, now = new Date()): Today {
  const day = dayOf(now);
  const mine = doneToday(study, now);
  const theirs = couple ? covers(couple.partnerRun, day) : null;
  const streak = couple ? sharedStreak(couple.myRun, couple.partnerRun, day) : lengthOf(runOf(study.days, day));
  return { mine, theirs, streak, ...flameState({ mine, theirs, streak, hour: now.getHours() }) };
}

export function StudyScreen({ store, couple, unread = 0, onBack }: Props) {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [broken, setBroken] = useState(false);
  const extra = useRef(false); // bắt đầu bài này khi hôm nay đã đủ
  const speech = useSpeech(deck?.speech ?? "", DECKS.de.audio); // tải ngay khi mở, để lúc bấm là có tiếng
  const { study, save } = store;

  useEffect(() => {
    DECKS.de.load().then(setDeck, () => setBroken(true));
  }, []);

  if (broken || store.broken) {
    return (
      <main className="page">
        <Header title="Học" onBack={onBack} />
        <p>Chưa tải được bộ thẻ. Kiểm tra mạng rồi thử lại nhé.</p>
        <button type="button" onClick={() => window.location.reload()}>Tải lại app</button>
      </main>
    );
  }
  if (!deck || !study) return <main className="page" aria-busy="true"><Header title="Học" onBack={onBack} /></main>;

  const problem = store.unsaved && <p className="error" role="alert">Chưa lưu được tiến độ. Máy có thể đã hết chỗ trống; làm thẻ tiếp theo thì app sẽ lưu lại.</p>;
  const news = unread > 0 && <button type="button" className="chip" aria-label={`${unread} tin mới, về chat`} onClick={() => pop(onBack)}>💬 {unread}</button>;

  const start = (cards: Card[]) => {
    const now = new Date();
    extra.current = doneToday(study, now);
    push(() => setItems(pickWords(cards, study.cards, now, wordsLeft(study, now) || DAY_GOAL)));
  };

  if (items) {
    return <StudySession deck={deck} study={study} items={items} speech={speech} save={save} news={news} problem={problem} onBack={() => pop(() => setItems(null))}
      end={<End today={todayFor(study, couple)} couple={couple} extra={extra.current} left={wordsLeft(study, new Date())} onBack={() => pop(() => setItems(null))} />} />;
  }
  return <StudyHome deck={deck} study={study} couple={couple} news={news} problem={problem} onBack={onBack} onStart={start} />;
}

type HomeProps = { deck: Deck; study: Study; couple: Couple | undefined; news: React.ReactNode; problem: React.ReactNode; onBack: () => void; onStart: (cards: Card[]) => void };

function StudyHome({ deck, study, couple, news, problem, onBack, onStart }: HomeProps) {
  const today = todayFor(study, couple);
  const all = deck.lessons.flatMap((lesson) => lesson.cards);
  const left = wordsLeft(study, new Date());
  const says = saying(today, couple?.partner);
  return (
    <main className="page">
      <Header title={`Học ${deck.title}`} onBack={onBack}>{news}<SoundSwitch /></Header>
      {problem}
      <section className="hero">
        <Fire today={today} couple={couple} />
        {says && <p className="hero__say" role="status">{says}</p>}
        {today.action === "more"
          ? <div className="hero__more">
              {couple && !today.theirs && <Poke couple={couple} />}
              <button type="button" className="secondary" onClick={() => onStart(all)}>Học thêm</button>
            </div>
          : <button type="button" className={`hero__start ${today.action === "rescue" ? "hero__start--rescue" : ""}`} onClick={() => onStart(all)}>
              {today.action === "rescue" ? `Cứu lửa: ${left} từ thôi` : left < DAY_GOAL ? `Học tiếp, còn ${left} từ` : `Học ${DAY_GOAL} từ hôm nay`}
            </button>}
      </section>
      <ul className="lessons">
        {deck.lessons.map((lesson, i) => {
          const met = lesson.cards.filter((card) => study.cards[card.id]).length;
          return (
            <li key={lesson.id}>
              <button type="button" className="lesson" onClick={() => onStart(lesson.cards)}>
                <span className="ring" style={{ "--part": `${(met / lesson.cards.length) * 100}%` } as CSSProperties} aria-hidden="true">{PICTURE[lesson.title] ?? i + 1}</span>
                <span>{lesson.title}<span className="visually-hidden"> {met} trên {lesson.cards.length} từ</span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <details className="card">
        <summary>Học thế nào?</summary>
        <p>Chạm thẻ để xem nghĩa. Nhớ rồi thì vuốt phải, chưa nhớ thì vuốt trái. Danh từ thì chọn der, die hay das trước.</p>
        <p>Thỉnh thoảng app kiểm tra lại. Trả lời đúng thì từ lên bậc, tới Thuộc lòng. Nhớ càng chắc, app càng ít hỏi lại.</p>
        <p>Mỗi ngày {DAY_GOAL} từ.{couple && ` Hai bạn cùng xong thì lửa lớn thêm một ngày.`}</p>
      </details>
    </main>
  );
}

/** Câu nói dưới ngọn lửa. Việc cần làm thì nút đã nói rồi, nên có lúc không cần câu nào. */
function saying({ mine, theirs, streak, action }: Today, partner: string | undefined): string | null {
  if (mine) return theirs === false ? `Bạn xong rồi, còn chờ ${partner}` : "Xong hôm nay rồi, mai gặp nhé";
  if (theirs) return `${partner} xong rồi, chờ bạn đó`;
  if (action === "rescue" || streak > 0) return null;
  return partner ? `Cùng ${partner} nhóm lửa nhé` : "Nhóm lửa hôm nay nhé";
}

/** Bé Lửa, con số, và hai vòng tròn: ai học xong thì sáng, cả hai xong thì nhập lại. */
function Fire({ today: { mood, streak, mine, theirs }, couple, party = false }: { today: Today; couple: Couple | undefined; party?: boolean }) {
  const before = useRef(mood);
  const celebrate = party || (mood === "happy" && before.current !== "happy"); // người kia vừa xong lúc mình đang xem
  return (
    <>
      <div className="hero__flame">
        <Flame key={mood} mood={party ? "happy" : mood} streak={streak} />
        {celebrate && <Burst />}
      </div>
      {streak > 0 && <p key={streak} className={`hero__days ${mood === "sleep" || mood === "scared" ? "hero__days--cold" : ""}`}><span className="visually-hidden">Chuỗi </span>{streak}<span className="visually-hidden"> ngày</span></p>}
      {couple && (
        <div className="hero__pair">
          <Orbs gap={mine && theirs ? 0 : 1} left={{ tone: couple.tone, name: couple.me, state: mine ? "on" : "off" }} right={{ tone: other(couple.tone), name: couple.partner, state: theirs ? "on" : "off" }} />
        </div>
      )}
    </>
  );
}

function Poke({ couple }: { couple: Couple }) {
  const day = dayOf(new Date());
  const [done, setDone] = useState(() => localStorage.getItem(POKED) === day);
  return (
    <button type="button" className="poke" disabled={done || !couple.ready} onClick={() => {
      localStorage.setItem(POKED, day);
      setDone(true);
      couple.onPoke();
      play("knew");
    }}>{done ? "Đã chọc ✓" : `Chọc ${couple.partner} 👉`}</button>
  );
}

function SoundSwitch() {
  const [on, setOn] = useState(soundOn);
  return (
    <button type="button" className="icon" aria-label={on ? "Tắt âm thanh" : "Bật âm thanh"} onClick={() => {
      setSound(!on);
      setOn(!on);
      play("right"); // đang bật thì nghe thử luôn; vừa tắt thì im
    }}><Icon name={on ? "sound" : "soundOff"} /></button>
  );
}

function End({ today, couple, extra, left, onBack }: { today: Today; couple: Couple | undefined; extra: boolean; left: number; onBack: () => void }) {
  return (
    <>
      <section className="hero hero--end" role="status">
        <Fire today={today} couple={couple} party />
        <h2>{extra ? "Học thêm luôn, đỉnh quá" : today.mine ? "Xong bài hôm nay" : `Còn ${left} từ nữa thôi`}</h2>
        {today.mine && couple && <p className="hint">{today.theirs ? "Hai bạn giữ được lửa rồi" : `Còn chờ ${couple.partner} nữa là lửa cháy`}</p>}
      </section>
      <div className="actions">
        {today.mine && couple && !today.theirs && <Poke couple={couple} />}
        <button type="button" onClick={onBack}>Xong</button>
      </div>
    </>
  );
}
