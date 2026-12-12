import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { spoken, spokenPlural } from "../../study/audio";
import { type Answer, type Item, type Lesson, type Level, answer, begin, finishes, levelAfter, progress } from "../../study/lesson";
import { pluralChoices } from "../../study/plural";
import { quizChoices } from "../../study/quiz";
import { grade, isSoon } from "../../study/schedule";
import type { Card, Deck } from "../../study/types";
import { EDGE_PX, useEdgeBack } from "../edgeBack";
import { Burst } from "../Flame";
import { Icon } from "../Icon";
import { play } from "../sounds";
import type { Speech } from "../speech";
import { type Study, levelOf, recorded } from "../study";

const LEVELS: Record<Level, string> = { 0: "Mới gặp", 1: "Quen mặt", 2: "Thân quen", 3: "Thuộc lòng" };
const DOUBLE_TAP_MS = 300; // các nút thay nhau ở cùng một chỗ, nên bỏ qua cú chạm thừa
const RIGHT_MS = 900; // cho xem mình đúng rồi mới sang thẻ
const FLY_MS = 180;
const FLASH_MS = 1700;

type Props = {
  deck: Deck; study: Study; items: Item[]; speech: Speech; save: (study: Study) => void;
  news: ReactNode; problem: ReactNode; onBack: () => void;
  /** Màn hình khi học xong. */
  end: ReactNode;
};

export function StudySession({ deck, study, items, speech, save, news, problem, onBack, end }: Props) {
  const [lesson, setLesson] = useState<Lesson>(() => begin(items));
  const [flipped, setFlipped] = useState(false);
  const [guess, setGuess] = useState<string | null>(null); // mạo từ đã chọn
  const [pluralGuess, setPluralGuess] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null); // đáp án kiểm tra đã chọn
  const [undo, setUndo] = useState<{ study: Study; lesson: Lesson } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const combo = useRef(0);
  const changedAt = useRef(0);
  const next = useRef<Lesson | null>(null); // đã trả lời và lưu rồi, chỉ chờ sang thẻ
  const timer = useRef(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  useEdgeBack(barRef, onBack);

  const { cards, pools } = useMemo(() => ({
    cards: new Map(deck.lessons.flatMap((l) => l.cards).map((card) => [card.id, card])),
    pools: new Map(deck.lessons.flatMap((l) => l.cards.map((card) => [card.id, l.cards] as const))),
  }), [deck]);

  const item = lesson.queue[0];
  const card = item && cards.get(item.id);
  const turn = `${lesson.answered}-${item?.id}`;
  const choices = useMemo(() => (card && item.kind === "quiz" ? quizChoices(card, pools.get(card.id)!) : []), [turn]);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (flash === null) return;
    const hide = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(hide);
  }, [flash, turn]);

  const tapped = (action: () => void) => () => {
    if (Date.now() - changedAt.current > DOUBLE_TAP_MS) action();
  };
  const showCard = (to: Lesson) => {
    clearTimeout(timer.current);
    next.current = null;
    changedAt.current = Date.now();
    setLesson(to);
    setFlipped(false);
    setGuess(null);
    setPluralGuess(null);
    setChoice(null);
  };
  const advance = () => {
    const to = next.current;
    if (!to) return;
    showCard(to);
    if (to.queue.length === 0) play("done");
  };

  /** Lưu câu trả lời ngay, rồi `wait` mili giây sau mới sang thẻ. `wait` null: chờ người dùng bấm. */
  const reply = (how: Answer, wait: number | null) => {
    if (next.current || !item) return;
    const now = new Date();
    const remembered = how === "knew" || how === "right";
    const state = item.practice ? undefined : grade(study.cards[item.id], remembered ? 3 : 1, now);
    const level = item.practice ? undefined : levelAfter(levelOf(study, item.id), how);
    const soon = state !== undefined && isSoon(state, now);
    const finished = finishes(item, remembered, soon);
    combo.current = how === "right" ? combo.current + 1 : how === "wrong" ? 0 : combo.current;
    setUndo({ study, lesson });
    setFlash(flashText(how, finished, level, combo.current));
    save(recorded(study, { id: item.id, finished, ...(state && { state }), ...(level !== undefined && { level }) }, now));
    next.current = answer(lesson, remembered, soon);
    if (wait !== null) timer.current = window.setTimeout(advance, wait);
  };

  const rate = (knew: boolean) => {
    if (next.current) return;
    play(knew ? "knew" : "forgot");
    const el = cardRef.current;
    if (el) {
      el.style.transition = `transform ${FLY_MS}ms ease-in, opacity ${FLY_MS}ms`;
      el.style.transform = `translateX(${knew ? 110 : -110}%) rotate(${knew ? 12 : -12}deg)`;
      el.style.opacity = "0";
    }
    reply(knew ? "knew" : "forgot", FLY_MS);
  };

  const { value, max } = progress(next.current ?? lesson);
  const bar = (
    <header className="study__bar" ref={barRef}>
      <h1 className="visually-hidden">Học {deck.title}</h1>
      <button type="button" className="icon" aria-label="Dừng học" onClick={onBack}><Icon name="close" /></button>
      <div className="bar" role="progressbar" aria-label={`Đã xong ${lesson.words} từ`} aria-valuemin={0} aria-valuenow={value} aria-valuemax={max}>
        <span style={{ "--part": max === 0 ? 1 : value / max } as CSSProperties} />
      </div>
      {undo && <button type="button" className="icon" aria-label="Hoàn tác" onClick={() => {
        save(undo.study);
        showCard(undo.lesson);
        setFlash(null);
        setUndo(null);
      }}><Icon name="undo" /></button>}
      {news}
    </header>
  );

  if (!item || !card) return <main className="page">{bar}{problem}{end}</main>;

  const level = levelOf(study, item.id);
  const right = (guess === null || guess === card.article) && (pluralGuess === null || pluralGuess === card.plural);
  // Từ chưa gặp bao giờ thì số nhiều chỉ là đoán mò, nên chỉ đố từ lần sau.
  const asksPlural = card.plural !== undefined && !item.fresh;
  const choosing = !flipped && guess !== null; // đã chọn mạo từ, đang chọn số nhiều

  const flip = (correct: boolean | null) => {
    changedAt.current = Date.now();
    if (correct !== null) combo.current = correct ? combo.current + 1 : 0;
    play(correct === null ? "flip" : correct ? "right" : "wrong", combo.current - 1);
    setFlipped(true);
  };
  const chooseArticle = (article: string) => {
    setGuess(article);
    changedAt.current = Date.now();
    if (!asksPlural) flip(article === card.article);
  };
  const choosePlural = (plural: string) => {
    setPluralGuess(plural);
    flip(guess === card.article && plural === card.plural);
  };
  const chooseMeaning = (meaning: string) => {
    if (choice !== null) return;
    const correct = meaning === card.meaning;
    changedAt.current = Date.now();
    play(correct ? "right" : "wrong", combo.current);
    setChoice(meaning);
    reply(correct ? "right" : "wrong", correct ? RIGHT_MS : null);
  };

  const quiz = item.kind === "quiz";
  const wrongChoice = choice !== null && choice !== card.meaning;
  const open = quiz ? wrongChoice : flipped; // đang cho xem nghĩa
  const canFlip = !quiz && !flipped && !card.article;
  const wrongText = [spoken(card), pluralGuess !== null && spokenPlural(card)].filter(Boolean).join(", ");
  return (
    <main className="page study">
      {bar}
      {problem}
      <SwipeCard key={turn} cardRef={cardRef} className={`${quiz ? "study__card--quiz" : ""} ${!quiz && flipped ? "study__card--turn" : ""} ${wrongChoice ? "study__card--wrong" : ""}`}
        enabled={!quiz && flipped && right} onSwipe={rate}>
        <p className="level"><span className="visually-hidden">Độ nhớ: </span>{([0, 1, 2, 3] as Level[]).map((step) => <i key={step} className={step <= level ? "level__on" : ""} />)}{LEVELS[level]}</p>
        {quiz && <p className="study__kind">Kiểm tra nhanh ⚡</p>}
        {choice !== null && !wrongChoice && <><Burst /><p className="visually-hidden">Đúng rồi</p></>}
        {wrongChoice && <p className="study__wrong">Nhớ lại nè</p>}
        {flipped && guess !== null && <p className={right ? "study__right" : "study__wrong"}>{right ? "Đúng rồi ✓" : `Chưa đúng, là ${wrongText}`}</p>}
        <div className="study__line">
          <p className="study__word" lang={deck.speech}>
            {(quiz || flipped || choosing) && card.article && <span className={`article--${deck.articles.indexOf(card.article) + 1}`}>{card.article} </span>}{card.word}
          </p>
          <Listen label="Nghe từ" text={quiz || flipped ? spoken(card) : card.word} speech={speech} />
        </div>
        {open && card.plural && <Forms label="Nghe số nhiều" note="số nhiều: " text={spokenPlural(card)!} deck={deck} speech={speech} />}
        {open && card.forms && <Forms label="Nghe các dạng" text={card.forms} deck={deck} speech={speech} />}
        {open && <Meaning card={card} deck={deck} speech={speech} />}
        {canFlip && (
          <>
            <span className="veil" aria-hidden="true"><i /><i /><i /></span>
            <button type="button" className="study__flip" aria-label="Lật thẻ" onClick={tapped(() => flip(null))} />
          </>
        )}
      </SwipeCard>
      <div className="flash" role="status">{flash && <p key={turn + flash}>{flash}</p>}</div>
      {!quiz && !flipped && card.article && <p className="hint study__ask">{choosing ? "Số nhiều là gì?" : "der, die hay das?"}</p>}
      {quiz ? (
        wrongChoice
          ? <button type="button" onClick={tapped(advance)}>Tiếp</button>
          : <div className="study__answers" role="group" aria-label="Nghĩa là gì?">
              {choices.map((meaning) => (
                <button key={meaning} type="button" className={`secondary ${choice === meaning ? "study__answer--right" : ""}`} disabled={choice !== null && choice !== meaning}
                  onClick={tapped(() => chooseMeaning(meaning))}>{meaning}</button>
              ))}
            </div>
      ) : choosing ? (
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
        <div className="study__actions study__actions--empty" />
      ) : !right ? (
        <button type="button" onClick={tapped(() => rate(false))}>Học lại</button>
      ) : (
        <div className="study__actions" role="group" aria-label="Bạn nhớ từ này chưa?">
          <button type="button" className="study__no" onClick={tapped(() => rate(false))}><span aria-hidden="true">←</span>Chưa nhớ</button>
          <button type="button" className="study__yes" onClick={tapped(() => rate(true))}>Nhớ rồi<span aria-hidden="true">→</span></button>
        </div>
      )}
    </main>
  );
}

function flashText(how: Answer, finished: boolean, level: Level | undefined, combo: number): string | null {
  if (how === "wrong") return null; // thẻ đang hiện đáp án đúng rồi
  if (how === "forgot") return "Không sao, lát nữa gặp lại";
  if (how === "knew") return finished ? "Ngon, nhớ tốt đó ✨" : "Oke, lát mình kiểm tra nha 👀";
  if (combo >= 3) return `${combo} câu liền 🔥`;
  return level === undefined ? "Chuẩn luôn ✨" : `${LEVELS[level]} rồi ✨`;
}

function Meaning({ card, deck, speech }: { card: Card; deck: Deck; speech: Speech }) {
  return (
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
  );
}

const SWIPE_PX = 90; // vuốt từ mép là quay lại (edgeBack), không phải chấm thẻ

type SwipeProps = { cardRef: React.RefObject<HTMLDivElement | null>; className: string; enabled: boolean; onSwipe: (right: boolean) => void; children: ReactNode };

/** Thẻ vuốt được sang hai bên. Nút bên dưới làm y hệt, nên ai không vuốt được cũng không sao. */
function SwipeCard({ cardRef, className, enabled, onSwipe, children }: SwipeProps) {
  const from = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const move = (dx: number) => {
    const el = cardRef.current!;
    el.style.transition = dx === 0 ? "transform 0.3s" : "none";
    el.style.transform = dx === 0 ? "" : `translateX(${dx}px) rotate(${dx / 18}deg)`;
    el.style.setProperty("--pull", String(Math.min(0.92, Math.abs(dx) / SWIPE_PX)));
    el.dataset.swipe = dx === 0 ? "" : dx > 0 ? "yes" : "no";
  };
  const start = (e: PointerEvent<HTMLDivElement>) => {
    const button = (e.target as Element).closest("button");
    if (!enabled || !e.isPrimary || button || e.clientX < EDGE_PX || e.clientX > window.innerWidth - EDGE_PX) return;
    from.current = { x: e.clientX, y: e.clientY, moved: false };
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const at = from.current;
    if (!at) return;
    const dx = e.clientX - at.x, dy = e.clientY - at.y;
    if (!at.moved) {
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      at.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    move(dx);
  };
  const drop = (e: PointerEvent<HTMLDivElement>) => {
    const at = from.current;
    from.current = null;
    if (!at?.moved) return;
    const dx = e.clientX - at.x;
    if (e.type === "pointerup" && Math.abs(dx) >= SWIPE_PX) onSwipe(dx > 0);
    else move(0);
  };
  return (
    <div ref={cardRef} className={`study__card ${className}`} role="status" onPointerDown={start} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
      {children}
      <span className="study__stamp study__stamp--yes" aria-hidden="true">Nhớ rồi</span>
      <span className="study__stamp study__stamp--no" aria-hidden="true">Chưa nhớ</span>
    </div>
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
