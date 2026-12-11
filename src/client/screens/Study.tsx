import { useEffect, useMemo, useRef, useState } from "react";
import { spoken, spokenPlural } from "../../study/audio";
import { dayOf, streak } from "../../study/days";
import { DECKS } from "../../study/decks";
import { pluralChoices } from "../../study/plural";
import { RATINGS, type Rating, grade, plan, preview } from "../../study/schedule";
import type { Card, Deck } from "../../study/types";
import { Icon } from "../Icon";
import { type Speech, useSpeech } from "../speech";
import { DAY_GOAL, NEW_PER_DAY, type Study, loadStudy, reviewed, saveStudy, todayOf } from "../study";
import { Header } from "./Welcome";

type Session = { queue: string[]; done: number; practice: boolean };
type Props = { userId: string; unread?: number; onBack: () => void };

const LABEL: Record<Rating, string> = { 1: "Quên", 2: "Khó", 3: "Được", 4: "Dễ" };
const FACE: Record<Rating, string> = { 1: "😵‍💫", 2: "😬", 3: "🙂", 4: "😎" };
const PICTURE: Record<string, string> = {
  "Chào hỏi": "👋", "Gia đình": "💞", "Mua đồ": "🛍️", "Nhà ở": "🛋️", "Một ngày": "⏰", "Thời tiết và sở thích": "⛅", "Trường học": "🎒",
};
const SOON_MS = 20 * 60_000; // gặp lại sớm hơn mức này thì hỏi lại ngay trong lượt học
const PRACTICE = 10;
const DOUBLE_TAP_MS = 300; // các nút thay nhau ở cùng một chỗ, nên bỏ qua cú chạm thừa

function waitText(ms: number): string {
  if (ms < SOON_MS) return "lát nữa";
  const days = Math.max(1, Math.round(ms / 86_400_000));
  if (days < 30) return `${days} ngày`;
  return days < 365 ? `${Math.round(days / 30)} tháng` : `${Math.round(days / 365)} năm`;
}

function shuffled<T>(list: T[]): T[] {
  return list.map((item) => [Math.random(), item] as const).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
}

export function StudyScreen({ userId, unread = 0, onBack }: Props) {
  const [data, setData] = useState<{ deck: Deck; study: Study } | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [broken, setBroken] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const speech = useSpeech(data?.deck.speech ?? "", DECKS.de.audio); // tải ngay khi mở, để lúc bấm là có tiếng

  useEffect(() => {
    Promise.all([DECKS.de.load(), loadStudy(userId)]).then(([deck, study]) => setData({ deck, study }), () => setBroken(true));
  }, [userId]);

  if (broken) {
    return (
      <main className="page">
        <Header title="Học" onBack={onBack} />
        <p>Chưa tải được bộ thẻ. Kiểm tra mạng rồi thử lại nhé.</p>
        <button type="button" onClick={() => window.location.reload()}>Tải lại app</button>
      </main>
    );
  }
  if (!data) return <main className="page" aria-busy="true"><Header title="Học" onBack={onBack} /></main>;

  const { deck, study } = data;
  const save = (next: Study) => {
    setData({ deck, study: next });
    saveStudy(next).then(() => setUnsaved(false), () => setUnsaved(true));
  };
  const problem = unsaved && <p className="error" role="alert">Chưa lưu được tiến độ. Máy có thể đã hết chỗ trống; chấm thẻ tiếp theo thì app sẽ lưu lại.</p>;
  const news = unread > 0 && <button type="button" className="chip" aria-label={`${unread} tin mới, về chat`} onClick={onBack}>💬 {unread}</button>;

  if (session) {
    return <SessionScreen deck={deck} study={study} session={session} speech={speech} save={save} news={news} problem={problem} onBack={() => setSession(null)} />;
  }
  return <StudyHome deck={deck} study={study} news={news} problem={problem} onBack={onBack} onStart={setSession} />;
}

type HomeProps = { deck: Deck; study: Study; news: React.ReactNode; problem: React.ReactNode; onBack: () => void; onStart: (session: Session) => void };

function StudyHome({ deck, study, news, problem, onBack, onStart }: HomeProps) {
  const now = new Date();
  const today = todayOf(study, now);
  const all = deck.lessons.flatMap((lesson) => lesson.cards);
  const { due, fresh } = plan(all, study.cards, now, NEW_PER_DAY - today.fresh);
  const learned = (cards: Card[]) => cards.filter((card) => study.cards[card.id]);
  const days = streak(study.days, dayOf(now));

  const start = (queue: string[]) => onStart({ queue, done: 0, practice: false });
  const practice = (cards: Card[]) => onStart({ queue: shuffled(learned(cards).map((c) => c.id)).slice(0, PRACTICE), done: 0, practice: true });
  /** Tự chọn bài là muốn học thêm, nên không tính giới hạn từ mới mỗi ngày. */
  const openLesson = (cards: Card[]) => {
    const todo = plan(cards, study.cards, now, NEW_PER_DAY);
    if (todo.due.length + todo.fresh.length > 0) start([...todo.due, ...todo.fresh]);
    else practice(cards);
  };

  const parts = [fresh.length > 0 && `học ${fresh.length} từ mới`, due.length > 0 && `ôn ${due.length} từ`].filter(Boolean).join(" · ");
  return (
    <main className="page">
      <div className="study__bar"><Header title={`Học ${deck.title}`} onBack={onBack} />{news}</div>
      {problem}
      <section className="card">
        <h2>{days > 0 ? `🔥 ${days} ngày liền` : "Bắt đầu hôm nay nhé"}</h2>
        <div className="goal"><progress value={Math.min(today.count, DAY_GOAL)} max={DAY_GOAL} aria-label="Thẻ đã học hôm nay" /><b>{today.count >= DAY_GOAL ? "✓" : `${today.count}/${DAY_GOAL}`}</b></div>
        {parts
          ? <button type="button" onClick={() => start([...due, ...fresh])}>{parts[0]!.toUpperCase() + parts.slice(1)}</button>
          : <button type="button" className="secondary" onClick={() => practice(all)}>Luyện thêm</button>}
      </section>
      <ul className="lessons">
        {deck.lessons.map((lesson, i) => (
          <li key={lesson.id}>
            <button type="button" className="lesson" onClick={() => openLesson(lesson.cards)}>
              <span className="lesson__icon" aria-hidden="true">{PICTURE[lesson.title] ?? i + 1}</span>
              <span>{lesson.title}</span>
              <span className="goal hint"><progress value={learned(lesson.cards).length} max={lesson.cards.length} aria-hidden="true" />{learned(lesson.cards).length}/{lesson.cards.length}</span>
            </button>
          </li>
        ))}
      </ul>
      <details className="card">
        <summary>Học thế nào?</summary>
        <p>Nhìn từ, nhớ nghĩa, rồi lật thẻ. Danh từ thì chọn der, die hay das trước; gặp lại thì chọn thêm số nhiều.</p>
        <p>Sau đó tự chấm. Chấm càng dễ thì càng lâu mới gặp lại, nên cứ chấm thật lòng.</p>
      </details>
    </main>
  );
}

type SessionProps = { deck: Deck; study: Study; session: Session; speech: Speech; save: (study: Study) => void; news: React.ReactNode; problem: React.ReactNode; onBack: () => void };

function SessionScreen({ deck, study, session, speech, save, news, problem, onBack }: SessionProps) {
  const [{ queue, done }, setProgress] = useState<{ queue: string[]; done: number }>(session);
  const [flipped, setFlipped] = useState(false);
  const [guess, setGuess] = useState<string | null>(null);
  const [pluralGuess, setPluralGuess] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ study: Study; queue: string[]; done: number } | null>(null);
  const changedAt = useRef(0);
  const cards = useMemo(() => new Map(deck.lessons.flatMap((l) => l.cards).map((card) => [card.id, card])), [deck]);

  const card = cards.get(queue[0] ?? "");
  const now = new Date();

  const show = (next: boolean) => {
    changedAt.current = Date.now();
    setFlipped(next);
    if (next) return;
    setGuess(null);
    setPluralGuess(null);
  };
  const tapped = (action: () => void) => () => {
    if (Date.now() - changedAt.current > DOUBLE_TAP_MS) action();
  };
  /** `rating` là null khi chỉ luyện thêm. */
  const rate = (rating: Rating | null) => {
    const at = new Date();
    const id = card!.id;
    const state = rating && grade(study.cards[id], rating, at);
    const again = state !== null && state.due - at.getTime() < SOON_MS;
    setUndo({ study, queue, done });
    save(reviewed(study, id, state, at));
    setProgress({ queue: again ? [...queue.slice(1), id] : queue.slice(1), done: again ? done : done + 1 });
    show(false);
  };

  const bar = (
    <header className="study__bar">
      <h1 className="visually-hidden">Học {deck.title}</h1>
      <button type="button" className="icon" aria-label="Dừng học" onClick={onBack}><Icon name="close" /></button>
      <progress value={done} max={done + queue.length} aria-label={`Đã xong ${done} trên ${done + queue.length} thẻ`} />
      <span className="hint" aria-hidden="true">{done}/{done + queue.length}</span>
      {undo && <button type="button" className="icon" aria-label="Hoàn tác" onClick={() => {
        save(undo.study);
        setProgress(undo);
        setUndo(null);
        show(false);
      }}><Icon name="undo" /></button>}
      {news}
    </header>
  );

  if (!card) {
    const days = streak(study.days, dayOf(now));
    const left = DAY_GOAL - todayOf(study, now).count;
    return (
      <main className="page">
        {bar}
        {problem}
        <div className="study__card" role="status">
          <p className="study__word">Xong rồi 🎉</p>
          <p>Bạn vừa ôn {done} thẻ.</p>
          <p className="hint">{left > 0 ? `Thêm ${left} thẻ nữa là tính một ngày học.` : `🔥 ${days} ngày liền`}</p>
        </div>
        <button type="button" onClick={onBack}>Xong</button>
      </main>
    );
  }

  const right = (guess === null || guess === card.article) && (pluralGuess === null || pluralGuess === card.plural);
  // Từ chưa gặp bao giờ thì số nhiều chỉ là đoán mò, nên chỉ đố từ lần sau.
  const asksPlural = card.plural !== undefined && study.cards[card.id] !== undefined;
  const choosing = !flipped && guess !== null; // đã chọn mạo từ, đang chọn số nhiều
  const answer = [spoken(card), pluralGuess !== null && spokenPlural(card)].filter(Boolean).join(", ");
  const chooseArticle = (article: string) => {
    setGuess(article);
    if (asksPlural) changedAt.current = Date.now();
    else show(true);
  };
  const choosePlural = (plural: string) => {
    setPluralGuess(plural);
    show(true);
  };
  const waits = preview(study.cards[card.id], now);
  return (
    <main className="page">
      {bar}
      {problem}
      <div className="study__card" role="status">
        {flipped && guess !== null && <p className={right ? "study__right" : "error"}>{right ? "Đúng rồi ✓" : `Chưa đúng, là ${answer}`}</p>}
        <div className="study__line">
          <p className="study__word" lang={deck.speech}>
            {(flipped || choosing) && card.article && <span className={`article--${deck.articles.indexOf(card.article) + 1}`}>{card.article} </span>}{card.word}
          </p>
          <Listen label="Nghe từ" text={flipped ? spoken(card) : card.word} speech={speech} />
        </div>
        {flipped && card.plural && <Forms label="Nghe số nhiều" note="số nhiều: " text={spokenPlural(card)!} deck={deck} speech={speech} />}
        {flipped && card.forms && <Forms label="Nghe các dạng" text={card.forms} deck={deck} speech={speech} />}
        {flipped && (
          <>
            <p className="study__meaning">{card.meaning}</p>
            <div>
              <div className="study__line">
                <p lang={deck.speech}>{card.example}</p>
                <Listen label="Nghe câu" text={card.example} speech={speech} />
              </div>
              <p className="hint">{card.exampleMeaning}</p>
            </div>
          </>
        )}
      </div>
      {!flipped && card.article && <p className="hint study__ask">{choosing ? "Số nhiều là gì?" : "der, die hay das?"}</p>}
      {choosing ? (
        <div className="study__actions" role="group" aria-label="Số nhiều nào?">
          {pluralChoices(card.word, card.plural!).map((plural) => (
            <button key={plural} type="button" className="secondary study__plural" lang={deck.speech} onClick={tapped(() => choosePlural(plural))}>{plural}</button>
          ))}
        </div>
      ) : !flipped && card.article ? (
        <div className="study__actions" role="group" aria-label="Mạo từ nào?">
          {deck.articles.map((article, i) => (
            <button key={article} type="button" className={`secondary article--${i + 1}`} lang={deck.speech} onClick={tapped(() => chooseArticle(article))}>{article}</button>
          ))}
        </div>
      ) : !flipped ? (
        <button type="button" onClick={tapped(() => show(true))}>Lật thẻ</button>
      ) : session.practice ? (
        <button type="button" onClick={tapped(() => rate(null))}>Tiếp tục</button>
      ) : (
        <div className="study__actions" role="group" aria-label="Bạn nhớ từ này thế nào?">
          {RATINGS.filter((rating) => right || rating <= 2).map((rating) => (
            <button key={rating} type="button" className="secondary" onClick={tapped(() => rate(rating))}>
              <span className="study__face" aria-hidden="true">{FACE[rating]}</span>{LABEL[rating]} <small>{waitText(waits[rating] - now.getTime())}</small>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}

/** Số nhiều của danh từ, hoặc các dạng của động từ. */
function Forms({ label, note, text, deck, speech }: { label: string; note?: string; text: string; deck: Deck; speech: Speech }) {
  return (
    <div className="study__line">
      <p className="hint">{note}<span lang={deck.speech}>{text}</span></p>
      <Listen label={label} text={text} speech={speech} />
    </div>
  );
}

function Listen({ label, text, speech }: { label: string; text: string; speech: Speech }) {
  if (!speech.can(text)) return null;
  return <button type="button" className="icon study__listen" aria-label={label} onClick={() => speech.say(text)}><Icon name="sound" /></button>;
}
