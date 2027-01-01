import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { spoken, spokenPlural } from "../../study/audio";
import { type Exercise, cloze, clozeChoices, exerciseFor, judge, withExample } from "../../study/exercise";
import { exerciseOf, judgeTyped } from "../../study/grammar";
import { type Answer, type Item, type Lesson, type Level, answer, begin, drilled, finishes, isDrill, levelAfter, progress, rests, seen } from "../../study/lesson";
import type { Verdict } from "../../study/order";
import { pluralChoices } from "../../study/plural";
import { quizChoices } from "../../study/quiz";
import { shuffled } from "../../study/random";
import { grade, isSoon, restUntilTomorrow } from "../../study/schedule";
import { practised } from "../../study/skill";
import type { Card, Deck, GrammarSentence } from "../../study/types";
import { cheer } from "../cheer";
import { EDGE_PX, useEdgeBack } from "../edgeBack";
import { Burst } from "../Flame";
import { Icon } from "../Icon";
import { Momo, type MomoMood } from "../Momo";
import { MEOW_MS, play, soundOn } from "../sounds";
import type { Speech } from "../speech";
import { type Study, levelOf, recalled, recorded } from "../study";
import { hasMomo, useTheme } from "../theme";
import { GrammarQuestion, GrammarRule, GrammarType } from "./GrammarDrill";
import { STAGES } from "./StudyGrammar";
import { StudyOrder } from "./StudyOrder";
import { StudyPairs } from "./StudyPairs";
import { StudyHear, StudySay } from "./StudyTalk";
import { Write } from "./StudyWrite";

const LEVELS: Record<Level, string> = { 0: "Mới gặp", 1: "Quen mặt", 2: "Thân quen", 3: "Thuộc lòng" };
const DOUBLE_TAP_MS = 300; // các nút thay nhau ở cùng một chỗ, nên bỏ qua cú chạm thừa
const RIGHT_MS = 900; // cho xem mình đúng rồi mới sang thẻ
const READ_MS = 1800; // xếp đúng cả câu: để đọc lại câu đó, ít nhất chừng này
const READ_MAX_MS = 6000; // câu dài nhất đọc 4,3 giây. Quá chừng này thì cứ sang thẻ, kẻo máy nghe bị kẹt là đứng luôn
const LISTEN_MS = 150;
const FLY_MS = 180;
const FLASH_MS = 1700;
const UNDO_MS = 5000; // ở màn chúc mừng còn hoàn tác được chừng này, rồi mới lưu bản sao

/** Câu hỏi "… komme aus Hanoi" giấu một từ: đọc lên thì nghe như câu sai. */
const whole = (text: string) => !text.includes("…");

type Props = {
  deck: Deck; study: Study; items: Item[]; speech: Speech; save: (study: Study) => void;
  news: ReactNode; problem: ReactNode; onBack: () => void;
  /** Màn hình khi học xong. */
  end: ReactNode;
  /** Đã xong hẳn, không hoàn tác được nữa: lưu bản sao. */
  onSettled: () => void;
};

export function StudySession({ deck, study, items, speech, save, news, problem, onBack, end, onSettled }: Props) {
  const [lesson, setLesson] = useState<Lesson>(() => begin(items));
  const [flipped, setFlipped] = useState(false);
  const [guess, setGuess] = useState<string | null>(null); // mạo từ đã chọn
  const [pluralGuess, setPluralGuess] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null); // đáp án kiểm tra đã chọn
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<boolean | null>(null); // đã trả lời bài kiểm tra: đúng hay sai
  const [round, setRound] = useState(0); // mỗi lần sang thẻ hay hoàn tác là một lượt mới, để bài luyện dựng lại từ đầu
  const [undo, setUndo] = useState<{ study: Study; lesson: Lesson } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const momo = hasMomo(useTheme());
  const [mood, setMood] = useState<MomoMood | null>(null); // null: đang hỏi, Momo không ngồi đó để khỏi chia trí
  const meows = useRef(0);
  const speaking = useRef(0); // giọng đọc đang chờ meow dứt
  const combo = useRef(0);
  const changedAt = useRef(0);
  const next = useRef<Lesson | null>(null); // đã trả lời và lưu rồi, chỉ chờ sang thẻ
  const timer = useRef(0);
  const [began] = useState(() => Date.now()); // câu ngữ pháp nào trả lời trước mốc này là của một buổi khác
  const cardRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLElement>(null);
  useEdgeBack(barRef, onBack);

  const { cards, pools, sentences, points } = useMemo(() => ({
    points: new Map(deck.grammar.map((point) => [point.id, point])),
    sentences: new Map(deck.sentences.map((sentence) => [sentence.id, sentence])),
    cards: new Map(deck.lessons.flatMap((l) => l.cards).map((card) => [card.id, card])),
    pools: new Map(deck.lessons.flatMap((l) => l.cards.map((card) => [card.id, l.cards] as const))),
  }), [deck]);

  const item = lesson.queue[0];
  const card = item && cards.get(item.id);
  const turn = `${lesson.answered}-${item?.id}`;
  // Dạng bài và các đáp án chọn một lần cho mỗi thẻ, không đổi khi vẽ lại.
  const { exercise, choices, gap, shown } = useMemo(() => {
    if (!card || item.kind !== "check") return { exercise: null as Exercise | null, choices: [] as string[], gap: null, shown: card };
    const asked = study.cards[card.id]?.reps ?? 0;
    const shown = withExample(card, asked, [...cards.values()]); // mỗi lần gặp một câu ví dụ
    const frame = deck.frameNeeds.every((id) => study.grammar[id]) ? deck.frames.get(card.id) : undefined;
    const exercise = exerciseFor(shown, levelOf(study, card.id), speech.can(card.word), Math.random, frame !== undefined, asked);
    if (frame && exercise === "frame") return { exercise, choices: shuffled([frame.text, ...frame.wrong]), gap: null, shown };
    const gap = exercise === "cloze" ? cloze(shown) : null;
    const choices = gap ? clozeChoices(card, gap.answer, pools.get(card.id)!)
      : exercise === "choice" || exercise === "listen" ? quizChoices(card, pools.get(card.id)!) : [];
    return { exercise, choices, gap, shown };
  }, [turn]);
  const say = (text: string) => { if (text && soundOn()) speech.say(text); };
  // Từ mới và bài nghe thì đọc ngay khi thẻ hiện.
  useEffect(() => {
    if (card && (item.kind === "meet" || exercise === "listen")) say(spoken(card));
    if (card && item.kind === "hear") say(card.example);
  }, [turn]);

  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(speaking.current); }, []);
  useEffect(() => {
    if (flash === null) return;
    const hide = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(hide);
  }, [flash, turn]);

  const ended = lesson.queue.length === 0;
  // Lên bản sao rồi thì không rút lại được: bên ôn nhiều lần hơn thắng, nên câu vừa hoàn tác sẽ quay lại. Vì vậy hết hạn
  // hoàn tác mới lưu. Nhiều người xem xong là tắt app ở màn này, nên app vừa bị che thì lưu luôn.
  useEffect(() => {
    if (!ended) return;
    const settle = () => { stop(); setUndo(null); onSettled(); };
    const covered = () => { if (document.hidden) settle(); };
    const wait = window.setTimeout(settle, UNDO_MS);
    const stop = () => { clearTimeout(wait); document.removeEventListener("visibilitychange", covered); };
    document.addEventListener("visibilitychange", covered);
    return stop;
  }, [ended]);

  const tapped = (action: () => void) => () => {
    if (Date.now() - changedAt.current > DOUBLE_TAP_MS) action();
  };
  const showCard = (to: Lesson) => {
    clearTimeout(timer.current);
    clearTimeout(speaking.current);
    next.current = null;
    changedAt.current = Date.now();
    setLesson(to);
    setRound((old) => old + 1);
    setFlipped(false);
    setGuess(null);
    setPluralGuess(null);
    setChoice(null);
    setTyped("");
    setResult(null);
    setMood(null);
  };
  const advance = () => {
    const to = next.current;
    if (!to) return;
    showCard(to);
    if (to.queue.length === 0) {
      play("done");
      if (momo) play("meowLong", 0, 1.2); // sau điệu nhạc
    }
  };

  /** Lưu câu trả lời ngay, rồi `wait` mili giây sau mới sang thẻ. `wait` null: chờ người dùng bấm. */
  const reply = (how: Answer, wait: number | null) => {
    if (next.current || !item || isDrill(item)) return;
    const now = new Date();
    const remembered = how === "knew" || how === "right";
    const resting = rests(item, remembered);
    const graded = item.practice ? undefined : grade(study.cards[item.id], remembered ? 3 : 1, now);
    const state = graded && resting ? restUntilTomorrow(graded, now) : graded;
    const level = item.practice ? undefined : levelAfter(levelOf(study, item.id), how);
    const soon = state !== undefined && isSoon(state, now);
    const finished = finishes(remembered, soon) || resting;
    combo.current = how === "right" ? combo.current + 1 : how === "wrong" ? 0 : combo.current;
    setUndo({ study, lesson });
    setFlash(flashText(how, finished, level, combo.current));
    save(recorded(study, { id: item.id, finished, right: remembered, ...(state && { state }), ...(level !== undefined && { level }) }, now));
    next.current = answer(lesson, remembered, soon);
    if (wait !== null) timer.current = window.setTimeout(advance, wait);
  };

  const rate = (knew: boolean) => {
    if (next.current) return;
    clearTimeout(speaking.current);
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

  /** Báo đúng sai rồi đọc `text`. Có meow thì giọng đọc chờ meow dứt. Trả về số mili giây phải chờ thêm. */
  const respond = (correct: boolean, streak: number, text: string): number => {
    const { mood, meow } = cheer(correct, streak, momo);
    setMood(mood);
    if (!meow) {
      play(correct ? "right" : "wrong", streak - 1);
      say(text);
      return 0;
    }
    play("meow", meows.current++);
    if (!soundOn()) return 0;
    speaking.current = window.setTimeout(() => say(text), MEOW_MS);
    return MEOW_MS;
  };
  const flashes = <div className="flash" role="status">{flash && <p key={turn + flash}>{flash}</p>}</div>;

  /** Sang thẻ sau ít nhất `wait` mili giây, và khi giọng đọc xong: thẻ cuối bài mà sang sớm thì nhạc mừng đè lên tiếng Đức. */
  const leaveAfter = (wait: number) => {
    const latest = Date.now() + READ_MAX_MS;
    const leave = () => {
      if (speech.busy() && Date.now() < latest) timer.current = window.setTimeout(leave, LISTEN_MS);
      else advance();
    };
    timer.current = window.setTimeout(leave, wait);
  };

  if (item?.kind === "pairs") {
    /** Trượt rồi mới xong thì vẫn là xong: không khen to, không đứt chuỗi đúng, và không bắt nối lại. */
    const connected = (slips: number, last: Card) => {
      if (next.current) return;
      changedAt.current = Date.now();
      let extra = 0;
      if (slips === 0) extra = respond(true, ++combo.current, spoken(last));
      else {
        play("right");
        say(spoken(last));
      }
      setUndo({ study, lesson });
      setFlash(slips === 0 ? flashText("right", true, undefined, combo.current) : null);
      next.current = drilled(lesson, true);
      leaveAfter(RIGHT_MS + extra);
    };
    return (
      <main className="page study">
        {bar}
        {flashes}
        {problem}
        <StudyPairs key={`${turn}-${round}`} cards={item.ids.map((id) => cards.get(id)!)} deck={deck} mood={mood} onMatch={(matched) => say(spoken(matched))} onDone={connected} />
      </main>
    );
  }
  /** Để sau: không chấm gì, không lưu gì. */
  const skip = () => {
    if (next.current) return;
    setUndo({ study, lesson });
    setFlash(null);
    showCard(drilled(lesson, true));
  };
  if (item?.kind === "rule" || item?.kind === "grammar") {
    const point = points.get(item.id)!;
    const shared = { lang: deck.speech, mood, listen: (text: string) => (whole(text) ? <Listen label="Nghe câu" text={text} speech={speech} /> : null) };
    const read = () => {
      play("flip");
      setUndo({ study, lesson });
      setFlash(null);
      showCard(drilled(lesson, true));
    };
    // Tiến độ lưu ngay khi trả lời, còn bài thì lấy theo tiến độ lúc thẻ hiện ra: không thì vừa trả lời xong là thẻ đã thành câu khác.
    const before = next.current && undo ? undo.study : study;
    const now = exerciseOf(point, before.grammar[point.id]);
    const answered = (right: boolean, model: boolean, text: string) => {
      if (next.current) return;
      changedAt.current = Date.now();
      combo.current = right ? combo.current + 1 : 0;
      const extra = respond(right, combo.current, whole(text) ? text : "");
      const skill = practised(study.grammar[point.id], right, new Date(), began);
      setUndo({ study, lesson });
      setFlash(!right ? null : skill.stage > (study.grammar[point.id]?.stage ?? 1) ? `Lên bậc ${STAGES[skill.stage].toLowerCase()} ✨` : flashText("right", true, undefined, combo.current));
      const old = study.grammar[point.id];
      save({ ...recalled(study, point.id, old?.last, right, new Date()), grammar: { ...study.grammar, [point.id]: skill } });
      next.current = drilled(lesson, right);
      if (model) leaveAfter(READ_MS + extra);
    };
    return (
      <main className="page study">
        {bar}
        {flashes}
        {problem}
        {item.kind === "rule" ? <GrammarRule key={`${turn}-${round}`} {...shared} point={point} onNext={tapped(read)} />
          : now.stage === 1 ? <GrammarQuestion key={`${turn}-${round}`} {...shared} title={point.title} question={now.question} tapped={tapped} onAnswer={(right) => answered(right, right, now.question.text)} onNext={tapped(advance)} />
          : now.stage === 2 ? <StudyOrder key={`${turn}-${round}`} sentence={now.item.sentence} label={point.title} ask={now.item.meaning} model={now.item.text} lang={deck.speech} mood={mood}
              listen={shared.listen(now.item.text)} onAnswer={({ right, model }) => answered(right, model, now.item.text)} onNext={tapped(advance)} />
          : now.stage === 4 ? <StudySay key={`${turn}-${round}`} {...shared} label={point.title} text={now.item.text} meaning={now.item.meaning} speech={speech} tapped={tapped}
              onAnswer={(right) => answered(right, right, "")} onNext={tapped(advance)} onSkip={skip} />
          : <GrammarType key={`${turn}-${round}`} {...shared} title={point.title} item={now.item} judge={(typed) => judgeTyped(point, now.item as GrammarSentence, typed)} onAnswer={({ right, model }) => answered(right, model, now.item.text)} onNext={tapped(advance)} />}
      </main>
    );
  }
  if (!item || !card) return <main className="page">{bar}{problem}{end}</main>;

  if (item.kind === "hear" || item.kind === "say") {
    /** Như xếp câu: chép sai hay nói chưa giống thì không có nghĩa là quên từ, nên lịch ôn đứng yên. */
    const done = (right: boolean, text: string) => {
      if (next.current) return;
      changedAt.current = Date.now();
      combo.current = right ? combo.current + 1 : 0;
      const extra = respond(right, combo.current, text);
      setUndo({ study, lesson });
      setFlash(right ? flashText("right", true, undefined, combo.current) : null);
      next.current = drilled(lesson, right);
      if (right) leaveAfter(READ_MS + extra);
    };
    const shared = { text: card.example, meaning: card.exampleMeaning, lang: deck.speech, speech, mood, onNext: tapped(advance) };
    return (
      <main className="page study">
        {bar}
        {flashes}
        {problem}
        {item.kind === "hear"
          ? <StudyHear key={`${turn}-${round}`} {...shared} listen={<Listen label="Nghe câu" text={card.example} speech={speech} />} onAnswer={({ right }) => done(right, card.example)} />
          : <StudySay key={`${turn}-${round}`} {...shared} label="Nói theo" tapped={tapped} onAnswer={(right) => done(right, "")} onSkip={skip} />}
      </main>
    );
  }
  if (isDrill(item)) {
    const sentence = sentences.get(item.id);
    /** Không gọi `save`: xếp sai trật tự không có nghĩa là quên từ, nên lịch ôn đứng yên. */
    const arranged = ({ right, model }: Verdict) => {
      if (next.current) return;
      changedAt.current = Date.now();
      combo.current = right ? combo.current + 1 : 0;
      const extra = respond(right, combo.current, card.example);
      setUndo({ study, lesson });
      setFlash(right ? flashText("right", true, undefined, combo.current) : null);
      next.current = drilled(lesson, right);
      if (model) leaveAfter(READ_MS + extra);
    };
    return (
      <main className="page study">
        {bar}
        {flashes}
        {problem}
        {sentence && <StudyOrder key={`${turn}-${round}`} sentence={sentence} label="Xếp thành câu" ask={card.exampleMeaning} model={card.example} lang={deck.speech} mood={mood}
          listen={<Listen label="Nghe câu" text={card.example} speech={speech} />} onAnswer={arranged} onNext={tapped(advance)} />}
      </main>
    );
  }

  const level = levelOf(study, item.id);
  const right = (guess === null || guess === card.article) && (pluralGuess === null || pluralGuess === card.plural);
  // Từ chưa gặp bao giờ thì số nhiều chỉ là đoán mò, nên chỉ đố từ lần sau.
  const asksPlural = card.plural !== undefined && !item.fresh;
  const choosing = !flipped && guess !== null; // đã chọn mạo từ, đang chọn số nhiều

  const flip = (correct: boolean | null) => {
    changedAt.current = Date.now();
    setFlipped(true);
    if (correct === null) {
      play("flip");
      say(spoken(card));
      return;
    }
    combo.current = correct ? combo.current + 1 : 0;
    respond(correct, combo.current, spoken(card));
  };
  /** Chấm một bài kiểm tra: đúng thì cho xem một chút rồi sang thẻ, sai thì dừng lại xem đáp án. */
  const check = (correct: boolean) => {
    changedAt.current = Date.now();
    setResult(correct);
    const extra = respond(correct, correct ? combo.current + 1 : 0, spoken(card));
    reply(correct ? "right" : "wrong", correct ? RIGHT_MS + extra : null);
  };
  const meet = () => {
    if (next.current) return;
    play("flip");
    setUndo({ study, lesson });
    setFlash(null);
    showCard(seen(lesson));
  };
  const recall = exercise === "recall";
  // Chọn nghĩa mà là danh từ thì chọn mạo từ trước.
  const articleFirst = exercise === "choice" && card.article !== undefined;
  const chooseArticle = (article: string) => {
    setGuess(article);
    changedAt.current = Date.now();
    if (articleFirst) {
      if (article !== card.article) check(false);
    } else if (!asksPlural) flip(article === card.article);
  };
  const choosePlural = (plural: string) => {
    setPluralGuess(plural);
    flip(guess === card.article && plural === card.plural);
  };
  const choose = (value: string) => {
    if (result !== null) return;
    setChoice(value);
    check(value === (gap ? gap.answer : framing ? framing.text : card.meaning));
  };

  const frame = deck.frames.get(card.id);
  const framing = exercise === "frame" ? frame : undefined; // đang hỏi khuôn
  const meeting = item.kind === "meet";
  const tested = !meeting && !recall;
  const wrong = result === false;
  const open = meeting || wrong || (recall && flipped); // đang cho xem nghĩa
  const answered = result !== null;
  const canFlip = recall && !flipped && !card.article;
  const needArticle = card.article !== undefined && ((articleFirst && guess === null && !answered) || (recall && !flipped && !choosing));
  const wrongText = [spoken(card), pluralGuess !== null && spokenPlural(card)].filter(Boolean).join(", ");
  // Bài gõ và điền câu hỏi ngược từ tiếng Việt, nên giấu từ tới khi trả lời xong.
  const hidden = !answered && (exercise === "write" || exercise === "cloze" || exercise === "listen");
  const showArticle = card.article && (meeting || answered || (recall && (flipped || choosing)) || (tested && !articleFirst));
  return (
    <main className="page study">
      {bar}
      {flashes}
      {problem}
      <SwipeCard key={turn} cardRef={cardRef} className={`${tested ? "study__card--quiz" : ""} ${recall && flipped ? "study__card--turn" : ""} ${wrong ? "study__card--wrong" : ""} ${momo && tested && !wrong ? "study__card--momo" : ""}`}
        enabled={recall && flipped && right} onSwipe={rate}>
        <p className="level"><span className="visually-hidden">Độ nhớ: </span>{([0, 1, 2, 3] as Level[]).map((step) => <i key={step} className={step <= level ? "level__on" : ""} />)}{LEVELS[level]}</p>
        {meeting && <p className="study__kind">Từ mới ✨</p>}
        {tested && <p className="study__kind">Kiểm tra nhanh ⚡</p>}
        {result === true && <><Burst />{mood && <Momo size="peek" mood={mood} />}<p className="visually-hidden">Đúng rồi</p></>}
        {wrong && <div className="study__said">{mood && <Momo size="inline" mood={mood} />}<p className="study__wrong">Nhớ lại nè</p></div>}
        {wrong && !item.practice && rests(item, false) && <p className="hint">Từ này nghỉ, mai gặp lại</p>}
        {recall && flipped && guess !== null && <div className="study__said">{mood && <Momo size="inline" mood={mood} />}<p className={right ? "study__right" : "study__wrong"}>{right ? "Đúng rồi ✓" : `Chưa đúng, là ${wrongText}`}</p></div>}
        {hidden && exercise === "write" && (
          <>
            <p className="study__meaning study__prompt">{card.meaning}</p>
            <p className="hint">{card.article ? "Gõ tiếng Đức, kèm der/die/das" : "Gõ tiếng Đức"} · bắt đầu bằng “{card.word[0]}”</p>
          </>
        )}
        {hidden && gap && (
          <>
            <p className="study__gap" lang={deck.speech}>{gap.before}<span>_____</span>{gap.after}</p>
            <p className="hint">{shown!.exampleMeaning}</p>
          </>
        )}
        {hidden && exercise === "listen" && (
          <button type="button" className="secondary study__replay" onClick={() => speech.say(spoken(card))}><Icon name="sound" />Nghe lại</button>
        )}
        {!hidden && (
          <div className="study__line">
            <p className="study__word" lang={deck.speech}>
              {showArticle && <span className={`article--${deck.articles.indexOf(card.article!) + 1}`}>{card.article} </span>}{card.word}
            </p>
            <Listen label="Nghe từ" text={showArticle ? spoken(card) : card.word} speech={speech} />
          </div>
        )}
        {open && card.plural && <Forms label="Nghe số nhiều" note="số nhiều: " text={spokenPlural(card)!} deck={deck} speech={speech} />}
        {open && card.forms && <Forms label="Nghe các dạng" text={card.forms} deck={deck} speech={speech} />}
        {open && framing && <p className="frame"><b>{framing.text}</b></p>}
        {framing && !answered && <p className="drill__ask">{framing.meaning}</p>}
        {open && <Meaning card={framing ? { ...card, ...framing } : shown!} deck={deck} speech={speech} />}
        {open && frame && !framing && <p className="frame"><b>{frame.text}</b><small>{frame.meaning}</small></p>}
        {canFlip && (
          <>
            <span className="veil" aria-hidden="true"><i /><i /><i /></span>
            <button type="button" className="study__flip" aria-label="Lật thẻ" onClick={tapped(() => flip(null))} />
          </>
        )}
      </SwipeCard>
      {needArticle && <p className="hint study__ask">der, die hay das?</p>}
      {choosing && recall && <p className="hint study__ask">Số nhiều là gì?</p>}
      {meeting ? (
        <button type="button" onClick={tapped(meet)}>Tiếp</button>
      ) : wrong ? (
        <button type="button" onClick={tapped(advance)}>Tiếp</button>
      ) : needArticle ? (
        <div className="study__actions" role="group" aria-label="Mạo từ nào?">
          {deck.articles.map((article, i) => (
            <button key={article} type="button" className={`secondary article--${i + 1}`} lang={deck.speech} onClick={tapped(() => chooseArticle(article))}>{article}</button>
          ))}
        </div>
      ) : exercise === "write" ? (
        <Write value={typed} onChange={setTyped} disabled={answered} lang={deck.speech}
          onCheck={tapped(() => check(judge(card, typed, [...cards.values()])))} onGiveUp={tapped(() => check(false))} />
      ) : tested ? (
        <div className={framing ? "grammar__options" : "study__answers"} role="group" aria-label={gap ? "Từ nào còn thiếu?" : framing ? "Đi với gì?" : "Nghĩa là gì?"}>
          {choices.map((value) => (
            <button key={value} type="button" className={`secondary ${choice === value ? "study__answer--right" : ""}`} disabled={answered && choice !== value}
              lang={gap ? deck.speech : undefined} onClick={tapped(() => choose(value))}>{value}</button>
          ))}
        </div>
      ) : choosing ? (
        <div className="study__actions" role="group" aria-label="Số nhiều nào?">
          {pluralChoices(card.word, card.plural!).map((plural) => (
            <button key={plural} type="button" className="secondary study__plural" lang={deck.speech} onClick={tapped(() => choosePlural(plural))}>{plural}</button>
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
  if (how === "forgot") return !finished ? "Không sao, lát nữa gặp lại" : level === undefined ? "Không sao, bữa khác gặp lại" : "Cho từ này nghỉ, mai gặp lại";
  if (how === "knew") return finished ? "Ngon, nhớ tốt đó ✨" : "Oke, lát hỏi lại nha";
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
