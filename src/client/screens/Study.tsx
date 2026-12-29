import { useEffect, useMemo, useRef, useState } from "react";
import { type Run, covers, dayOf, lengthOf, runOf, sharedStreak } from "../../study/days";
import { DECKS } from "../../study/decks";
import { type FlameState, flameState } from "../../study/flame";
import { pickDrills } from "../../study/drills";
import { type Point, grammarLesson, nextPoint, skillsOf } from "../../study/grammar";
import { DEBT, type Item, dueCount, isDrill, pickWords, spread } from "../../study/lesson";
import { spoken } from "../../study/audio";
import { type Skill, pickSkills } from "../../study/skill";
import { talkLesson } from "../../study/talk";
import { shuffled } from "../../study/random";
import type { Card, Deck } from "../../study/types";
import { type Ask, AskScreen } from "../Ask";
import { Burst, Flame } from "../Flame";
import { Icon } from "../Icon";
import { Momo, MomoPet, useMomo } from "../Momo";
import { heroOf } from "../momoRest";
import { Orbs, type Tone, other } from "../Orbs";
import { PrankSheet } from "../PrankScene";
import type { Prank } from "../prank";
import { play, setSound, soundOn } from "../sounds";
import { type Clip, canRecord } from "../recorder";
import { useSpeech } from "../speech";
import { DAY_GOAL, type Study, type StudyStore, doneToday, wordsLeft } from "../study";
import { STUDY_KEY_ELSEWHERE } from "../studyKey";
import type { CopyState } from "../studySync";
import { VoiceComposer, useRecorder } from "./ChatVoice";
import { StageDots, StudyGrammar } from "./StudyGrammar";
import { StudySession } from "./StudySession";
import { Header } from "./Welcome";
import { LESSON_ART } from "../lessonArt";
import { pop, push } from "../nav";
import { Tabbed } from "../TabBar";

/** Hai người cùng giữ lửa. Chưa ghép cặp thì không có. */
export type Couple = {
  me: string; partner: string; tone: Tone;
  myRun: Run | null; partnerRun: Run | null;
  /** Gửi tin được chưa. */
  ready: boolean;
  onPrank: (prank: Prank) => Promise<void>;
  /** Gửi một từ vừa học cho người kia, như một tin nhắn thường. */
  onShare: (text: string) => void;
  /** Gửi một câu đã ghi, như tin thoại của chat. */
  onVoice: (clip: Clip) => Promise<void>;
};

type Props = { store: StudyStore; couple?: Couple; unread?: number; tabs?: React.ReactNode; onBack: () => void };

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

export function StudyScreen({ store, couple, unread = 0, tabs, onBack }: Props) {
  const [deck, setDeck] = useState<Deck | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [topic, setTopic] = useState<Point | "talk" | null>(null); // bài riêng: một điểm ngữ pháp, hay nghe và nói. null: bài từ vựng
  const [listing, setListing] = useState(false); // đang xem danh sách ngữ pháp
  const [broken, setBroken] = useState(false);
  const extra = useRef(false); // bắt đầu bài này khi hôm nay đã đủ
  const speech = useSpeech(deck?.speech ?? "", DECKS.de.audio); // tải ngay khi mở, để lúc bấm là có tiếng
  const { study, save, sync } = store;
  const [ask, setAsk] = useState<Ask | null>(null);
  const lessonOf = useMemo(() => {
    const lessons = new Map(deck?.lessons.flatMap((lesson) => lesson.cards.map((card) => [card.id, lesson.id] as const)));
    return (id: string) => lessons.get(id);
  }, [deck]);
  // Đồng bộ lúc mở màn và mỗi lần đóng một bài, xong hay bỏ dở. Đang trong bài thì để yên.
  const resting = deck !== null && study !== null && items === null;
  useEffect(() => (resting ? sync(lessonOf) : undefined), [resting, sync, lessonOf]);
  // Bấm "tin mới" giữa bài thì cả màn này biến mất, không quay về đây để đồng bộ nữa.
  const leaving = useRef<(() => void) | null>(null);
  leaving.current = items === null ? null : () => { sync(lessonOf); };
  useEffect(() => () => leaving.current?.(), []);
  const stopRestart = useRef(() => {}); // như trên: đang trong bài thì phần kéo về không được chen vào

  useEffect(() => {
    DECKS.de.load().then(setDeck, () => setBroken(true));
  }, []);

  if (broken || store.broken) {
    return (
      <Tabbed tabs={tabs}>
        <main className="page">
          <Header title="Học" />
          <p>Chưa tải được bộ thẻ. Thử lại.</p>
          <button type="button" onClick={() => window.location.reload()}>Tải lại app</button>
        </main>
      </Tabbed>
    );
  }
  if (!deck || !study) return <Tabbed tabs={tabs}><main className="page" aria-busy="true"><Header title="Học" /></main></Tabbed>;

  const problem = store.unsaved && <p className="error" role="alert">Chưa lưu được (máy có thể đầy). Sẽ lưu lại ở thẻ sau.</p>;
  const news = unread > 0 && <button type="button" className="chip" aria-label={`${unread} tin mới, về chat`} onClick={() => pop(onBack)}>💬 {unread}</button>;

  // Không chọn chủ đề thì từ mới đi theo lộ trình, từ chủ đề đầu.
  const start = (topic?: Card[]) => {
    const now = new Date();
    const all = deck.lessons.flatMap((lesson) => lesson.cards);
    const fresh = topic ? spread(topic) : deck.lessons.flatMap((lesson) => spread(lesson.cards));
    extra.current = doneToday(study, now);
    stopRestart.current();
    const words = pickWords(fresh, study.cards, now, wordsLeft(study, now) || DAY_GOAL, Math.random, all);
    // Nút Cứu lửa đã hứa còn mấy từ, nên lúc đó không thêm bài luyện.
    const drills = todayFor(study, couple, now).action === "rescue" ? [] : pickDrills(words, deck.sentences, new Map(all.map((card) => [card.id, card])), study.cards, Math.random, pickSkills(skillsOf(deck.grammar, study.grammar), now, 2));
    push(() => { setTopic(null); setItems([...words, ...drills]); });
  };
  const startPoint = (to: Point) => {
    stopRestart.current();
    push(() => { setTopic(to); setItems(grammarLesson(to.id, skillsOf(deck.grammar, study.grammar), new Date())); });
  };

  const allCards = deck.lessons.flatMap((lesson) => lesson.cards);
  const startTalk = () => {
    stopRestart.current();
    push(() => { setTopic("talk"); setItems(talkLesson(allCards, study.cards)); });
  };

  if (items) {
    const close = () => pop(() => setItems(null));
    const onShow = () => { sync(lessonOf)(); };
    return <StudySession deck={deck} study={study} items={items} speech={speech} save={save} news={news} problem={problem} onBack={close}
      end={topic === "talk" ? <TalkEnd couple={couple} onShow={onShow} onBack={close} /> : topic ? <GrammarEnd point={topic} skill={study.grammar[topic.id]} onShow={onShow} onBack={close} /> : <End onShow={onShow} today={todayFor(study, couple)} couple={couple} extra={extra.current} left={wordsLeft(study, new Date())} onBack={close}
        learned={deck.lessons.flatMap((lesson) => lesson.cards).filter((card) => items.some((item) => !isDrill(item) && item.id === card.id))} />} />;
  }
  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;
  if (listing) return <StudyGrammar deck={deck} skills={study.grammar} problem={problem} onStart={startPoint} onBack={() => setListing(false)} />;
  const askRestart = () => setAsk({
    title: "Tạo bản sao mới?", text: "Xóa bản sao cũ và lưu lại từ máy này. Từ chỉ có trong bản sao cũ sẽ mất.", action: "Tạo bản sao mới",
    run: async () => { stopRestart.current = sync(lessonOf, true); setAsk(null); },
  });
  return <Tabbed tabs={tabs}><StudyHome deck={deck} study={study} couple={couple} problem={problem} onStart={start} onGrammar={() => push(() => setListing(true))} onTalk={talkLesson(allCards, study.cards).length > 0 ? startTalk : undefined} copy={store.copy} onRestart={askRestart} /></Tabbed>;
}

type HomeProps = { deck: Deck; study: Study; couple: Couple | undefined; problem: React.ReactNode; onStart: (topic?: Card[]) => void; onGrammar: () => void; onTalk: (() => void) | undefined; copy: CopyState | null; onRestart: () => void };

const COPY_TEXT: Record<CopyState, string> = {
  saved: "Đã lưu bản sao",
  waiting: "Chưa lưu được bản sao. Sẽ thử lại lần sau.",
  stale: "Mã đã đổi ở máy khác. Mở lại app, nhập mã mới.",
  elsewhere: STUDY_KEY_ELSEWHERE,
  unreadable: "Không đọc được bản sao.",
};

/** Người dùng phải làm gì đó thì mới xong: báo ngay dưới lửa. Còn lại thì một dòng nhỏ ở cuối là đủ. */
const needsHelp = (state: CopyState | null) => state === "stale" || state === "elsewhere" || state === "unreadable";

function StudyHome({ deck, study, couple, problem, onStart, onGrammar, onTalk, copy, onRestart }: HomeProps) {
  const today = todayFor(study, couple);
  // Chủ đề đang học: chủ đề đầu tiên còn từ chưa gặp.
  const current = deck.lessons.findIndex((lesson) => lesson.cards.some((card) => !study.cards[card.id]));
  const behind = dueCount(study.cards, new Date()) > DEBT;
  const left = wordsLeft(study, new Date());
  const upcoming = nextPoint(deck.grammar, study.grammar);
  const says = saying(today, couple?.partner);
  return (
    <main className="page">
      <Header title={`Học ${deck.title}`}><SoundSwitch /></Header>
      {problem}
      <section className="hero">
        <Fire today={today} couple={couple} />
        {says && <p className="hero__say" role="status">{says}</p>}
        {today.action === "more"
          ? <div className="hero__more">
              {couple && !today.theirs && <Poke couple={couple} />}
              <button type="button" className="secondary" onClick={() => onStart()}>Học thêm</button>
            </div>
          : <button type="button" className={`hero__start ${today.action === "rescue" ? "hero__start--rescue" : ""}`} onClick={() => onStart()}>
              {today.action === "rescue" ? `Cứu lửa: ${left} từ thôi` : left < DAY_GOAL ? `Học tiếp, còn ${left} từ` : `Học ${DAY_GOAL} từ hôm nay`}
            </button>}
      </section>
      {copy && needsHelp(copy) && (
        <section className="copy" role="status">
          <p>{COPY_TEXT[copy]}</p>
          {copy !== "stale" && <button type="button" className="secondary" onClick={onRestart}>Tạo bản sao mới</button>}
        </section>
      )}
      {behind && <p className="hint path__note">Đang ôn bù, tạm chưa thêm từ mới.</p>}
      <button type="button" className="lesson" onClick={onGrammar}>
        <span className="path__name">
          <b>Ngữ pháp</b>
          <small>{upcoming ? `Tiếp: ${upcoming.title}` : "Đã gặp hết"} · {deck.grammar.filter(({ id }) => study.grammar[id]).length}/{deck.grammar.length}</small>
        </span>
        <span aria-hidden="true">📐</span>
      </button>
      {onTalk && (
        <button type="button" className="lesson" onClick={onTalk}>
          <span className="path__name"><b>Nghe và nói</b><small>Bốn câu: nghe, chép, nói theo</small></span>
          <span aria-hidden="true">🎧</span>
        </button>
      )}
      <ol className="path">
        {deck.lessons.map((lesson, i) => {
          const met = lesson.cards.filter((card) => study.cards[card.id]).length;
          const total = lesson.cards.length;
          const state = met === total ? "Đã gặp hết" : i === current ? `Đang học · ${met}/${total}` : met ? `${met}/${total}` : `${total} từ`;
          return (
            <li key={lesson.id} className={met === total ? "path__done" : i === current ? "path__now" : ""}>
              <button type="button" className="lesson" aria-current={i === current ? "step" : undefined} onClick={() => onStart(lesson.cards)}>
                <span className="path__dot" aria-hidden="true">{met === total ? "✓" : i + 1}</span>
                <span className="path__name">
                  <b lang={deck.speech}>{lesson.title}</b>
                  <small>{lesson.subtitle} · {state}</small>
                </span>
                <span aria-hidden="true">{LESSON_ART[lesson.id]}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {copy && !needsHelp(copy) && <p className="hint path__note">{COPY_TEXT[copy]}</p>}
      <details className="card">
        <summary>Học thế nào?</summary>
        <p>Từ mới: xem trước, vài thẻ sau mới hỏi.</p>
        <p>Nhớ càng chắc, câu hỏi càng khó: chọn nghĩa, nghe, rồi tự gõ tiếng Đức.</p>
        <p>Cuối bài: xếp câu và nối cặp. Sai không ảnh hưởng lịch ôn.</p>
        <p>Ngữ pháp: mỗi điểm bốn bậc. Điểm đã học tự trộn vào các bài sau.</p>
        <p>Mỗi ngày {DAY_GOAL} từ, kèm ôn từ cũ của mọi chủ đề.{couple && ` Cả hai học xong: lửa thêm một ngày.`}</p>
        <p>Tiến độ có bản sao mã hóa. Chỉ bạn mở được.</p>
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

/** Một nhân vật (Bé Lửa hoặc Momo), con số, và hai vòng tròn: ai học xong thì sáng, cả hai xong thì nhập lại. */
function Fire({ today: { mood, streak, mine, theirs }, couple, party = false }: { today: Today; couple: Couple | undefined; party?: boolean }) {
  const before = useRef(mood);
  const celebrate = party || (mood === "happy" && before.current !== "happy"); // người kia vừa xong lúc mình đang xem
  const showing = party ? "happy" : mood;
  const momo = useMomo() && heroOf({ flame: showing, celebrate, together: mine && theirs === true }) === "momo";
  return (
    <>
      <div className="hero__flame">
        {!momo ? <Flame key={mood} mood={showing} streak={streak} /> : party ? <Momo size="hero" mood="feast" /> : <MomoPet flame={mood} celebrate={celebrate} />}
        {celebrate && <Burst />}
      </div>
      {streak > 0 && <p key={streak} className={`hero__days ${mood === "sleep" || mood === "scared" ? "hero__days--cold" : ""}`}>{momo && <Flame mood={showing} />}<span className="visually-hidden">Chuỗi </span>{streak}<span className="visually-hidden"> ngày</span></p>}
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
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="poke" disabled={done || !couple.ready} onClick={() => setOpen(true)}>{done ? "Đã chọc ✓" : `Chọc ${couple.partner} 👉`}</button>
      {open && <PrankSheet partner={couple.partner} fire onClose={() => setOpen(false)} onSend={(prank) => {
        setOpen(false);
        void couple.onPrank(prank).then(() => {
          localStorage.setItem(POKED, day);
          setDone(true);
        }, () => undefined); // rớt mạng giữa chừng: nút vẫn còn để bấm lại
      }} />}
    </>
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

/** Đặt một câu với từ vừa học rồi gửi cho người kia: viết thật cho người thật. */
function Share({ couple, words }: { couple: Couple; words: Card[] }) {
  const [card, setCard] = useState<Card | null>(null);
  const [sentence, setSentence] = useState("");
  const [sent, setSent] = useState(false);
  if (words.length === 0) return null;
  if (sent) return <p className="hint share__done" role="status">Đã gửi cho {couple.partner} ✓</p>;
  return (
    <section className="card share" aria-labelledby="share-title">
      <h3 id="share-title">Đố {couple.partner} một từ</h3>
      <div className="share__words">
        {words.map((word) => (
          <button key={word.id} type="button" className="secondary" lang="de-DE" aria-pressed={card?.id === word.id} onClick={() => setCard(word)}>{spoken(word)}</button>
        ))}
      </div>
      {card && (
        <form onSubmit={(e) => {
          e.preventDefault();
          couple.onShare(`📖 ${spoken(card)}: ${card.meaning}${sentence.trim() && `\n${sentence.trim()}`}`);
          setSent(true);
        }}>
          <input value={sentence} onChange={(e) => setSentence(e.target.value)} maxLength={200} lang="de-DE" aria-label="Câu của bạn" placeholder="Đặt một câu (không bắt buộc)" autoComplete="off" />
          <button type="submit" disabled={!couple.ready}>Gửi</button>
        </form>
      )}
    </section>
  );
}

/** Xong bài của một điểm ngữ pháp. Không nhắc tới lửa: ngữ pháp không tính vào số từ mỗi ngày. */
function GrammarEnd({ point, skill, onShow, onBack }: { point: Point; skill: Skill | undefined; onShow: () => void; onBack: () => void }) {
  useEffect(onShow, []);
  const momo = useMomo();
  return (
    <>
      <section className="hero hero--end grammar__end" role="status">
        <div className="hero__flame">{momo ? <Momo size="hero" mood="feast" /> : <span aria-hidden="true">📐</span>}<Burst /></div>
        <h2>Xong: {point.title}</h2>
        <StageDots skill={skill} />
        <p className="hint">Sẽ gặp lại trong các bài tới</p>
      </section>
      <div className="actions"><button type="button" onClick={onBack}>Xong</button></div>
    </>
  );
}

const MISSIONS = [
  "Kể hôm nay bạn ăn gì", "Rủ đi chơi cuối tuần", "Nói bạn đang ở đâu", "Hỏi mấy giờ gặp nhau", "Khen một món đồ mới",
  "Nói thời tiết hôm nay", "Kể một việc bạn thích làm", "Chúc ngủ ngon",
];

/** Nói một câu thật cho người kia. Bản ghi ở đây là bản riêng, không dính gì tới phần nói theo, và chỉ đi khi bấm Gửi. */
function Mission({ couple }: { couple: Couple }) {
  const [recorder, rec] = useRecorder(false);
  const [sent, setSent] = useState(false);
  const [mission] = useState(() => shuffled(MISSIONS)[0]!);
  if (!canRecord()) return null;
  if (sent) return <p className="hint share__done" role="status">Đã gửi cho {couple.partner} ✓</p>;
  return (
    <section className="card share mission" aria-labelledby="mission-title">
      <h3 id="mission-title">Nói cho {couple.partner} nghe</h3>
      <p>{mission}, bằng tiếng Đức.</p>
      {rec.at === "idle"
        ? <>
            {rec.error && <p className="error" role="alert">{rec.error}</p>}
            <button type="button" className="secondary" disabled={!couple.ready} onClick={() => void recorder.start()}><Icon name="mic" />Ghi tin thoại</button>
          </>
        : <VoiceComposer recorder={recorder} state={rec} disabled={!couple.ready} onSend={async (clip) => { await couple.onVoice(clip); setSent(true); }} />}
    </section>
  );
}

/** Xong bài nghe nói. Có người kia thì mời nói một câu thật cho họ nghe; không gửi cũng được. */
function TalkEnd({ couple, onShow, onBack }: { couple: Couple | undefined; onShow: () => void; onBack: () => void }) {
  useEffect(onShow, []);
  const momo = useMomo();
  return (
    <>
      <section className="hero hero--end" role="status">
        <div className="hero__flame">{momo ? <Momo size="hero" mood="feast" /> : <span aria-hidden="true">🎧</span>}<Burst /></div>
        <h2>Xong bài nghe nói</h2>
        <p className="hint">Bản ghi nói theo đã xóa</p>
      </section>
      {couple && <Mission couple={couple} />}
      <div className="actions"><button type="button" onClick={onBack}>Xong</button></div>
    </>
  );
}

function End({ today, couple, extra, left, learned, onBack, onShow }: { onShow: () => void; today: Today; couple: Couple | undefined; extra: boolean; left: number; learned: Card[]; onBack: () => void }) {
  // Nhiều người học xong là tắt app luôn ở màn này: lưu bản sao ngay, không chờ bấm "Xong".
  useEffect(onShow, []);
  return (
    <>
      <section className="hero hero--end" role="status">
        <Fire today={today} couple={couple} party />
        <h2>{extra ? "Học thêm luôn, đỉnh quá" : today.mine ? "Xong bài hôm nay" : `Còn ${left} từ nữa thôi`}</h2>
        {today.mine && couple && <p className="hint">{today.theirs ? "Hai bạn giữ được lửa rồi" : `Còn chờ ${couple.partner} nữa là lửa cháy`}</p>}
      </section>
      {couple && <Share couple={couple} words={learned} />}
      <div className="actions">
        {today.mine && couple && !today.theirs && <Poke couple={couple} />}
        <button type="button" onClick={onBack}>Xong</button>
      </div>
    </>
  );
}
