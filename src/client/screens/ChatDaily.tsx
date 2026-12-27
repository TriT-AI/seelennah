import { useEffect, useState } from "react";
import { type Answer, type Daily, type DailyDay, MAX_ANSWER, type Nudge, cleanAnswer, nudgeOf, todayOf } from "../../chat/daily";
import { questionText } from "../../chat/questions";
import { errorText } from "../errors";
import { Icon } from "../Icon";
import { FIRST_DAY, type Love, lastDay } from "../love";
import type { Room } from "../room";
import { Sheet } from "../Sheet";

const OFF = "daily-nudge";
const seenKey = (roomId: string) => `daily-seen:${roomId}`;
const hiddenKey = (roomId: string) => `daily-hidden:${roomId}`;

/** Nhắc gì trên màn chat, và mở câu ngày nào từ bảng "+". */
export function useDaily(roomId: string, daily: Daily | null) {
  const [seen, setSeen] = useState(() => (localStorage.getItem(seenKey(roomId)) ?? "").split(","));
  const [hidden, setHidden] = useState(() => localStorage.getItem(hiddenKey(roomId)));
  const [on, setOn] = useState(() => localStorage.getItem(OFF) !== "off");
  const [open, setOpen] = useState<string | null>(null); // ngày của bảng đang mở
  const [drafts, setDrafts] = useState<Record<string, string>>({}); // để ở đây thì đóng bảng không mất chữ đang soạn
  const today = daily && todayOf(daily, Date.now());
  const nudge = daily && nudgeOf(daily, Date.now(), seen);
  const day = open === null ? undefined : daily?.days[open];
  const opened = day?.mine && day.theirs ? day.day : null;
  useEffect(() => {
    if (!opened || seen.includes(opened)) return;
    const next = [opened, ...seen].slice(0, 2); // chỉ hôm nay và hôm qua là còn nhắc
    localStorage.setItem(seenKey(roomId), next.join(","));
    setSeen(next);
  }, [opened, seen, roomId]);
  return {
    today, open, day, drafts, on,
    nudge: on && hidden !== today && open === null ? nudge : null,
    show: () => setOpen(nudge?.day ?? today),
    close: () => setOpen(null),
    hide: () => { localStorage.setItem(hiddenKey(roomId), today!); setHidden(today); },
    toggle: () => { localStorage.setItem(OFF, on ? "off" : "on"); setOn(!on); },
    draft: (text: string) => setDrafts((old) => ({ ...old, [open!]: text })),
  };
}

/** Dải trên danh sách tin, chỉ hiện khi có việc để làm. */
export function DailyStrip({ kind, partner, onOpen, onHide }: { kind: Nudge["kind"]; partner: string; onOpen: () => void; onHide: () => void }) {
  return (
    <div className="banner banner--ask">
      <Icon name="ask" />
      <p>{kind === "ask" ? "Câu hỏi hôm nay" : kind === "locked" ? `${partner} đã trả lời. Trả lời để cùng mở.` : `Câu trả lời của ${partner} đã mở`}</p>
      <button type="button" onClick={onOpen}>{kind === "open" ? "Xem" : "Trả lời"}</button>
      <button type="button" className="icon" aria-label="Ẩn câu hỏi hôm nay" onClick={onHide}><Icon name="close" /></button>
    </div>
  );
}

const ddmm = (day: string) => day.split("-").reverse().join("/");
const titleOf = (id: string) => questionText(id) ?? "Câu hỏi từ bản app mới hơn";

/** `asked`: câu đang hiện ở trên. Người ấy trả lời câu khác (bản app khác) thì nói rõ là câu nào. */
function Said({ who, answer, asked, mine = false }: { who: string; answer: Answer | "broken"; asked: string; mine?: boolean }) {
  return (
    <div className={mine ? "said said--mine" : "said"}>
      <b>{who}</b>
      {answer !== "broken" && answer.q !== asked && <small>{titleOf(answer.q)}</small>}
      <p>{answer === "broken" ? "Không giải mã được câu trả lời này." : answer.text}</p>
    </div>
  );
}

type DailyProps = { room: Room; date: string; today: string; day: DailyDay | undefined; partner: string; draft: string; setDraft: (text: string) => void; nudging: boolean; onToggle: () => void; onClose: () => void };

export function DailySheet({ room, date, today, day, partner, draft, setDraft, nudging, onToggle, onClose }: DailyProps) {
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    let live = true;
    void room.question(date).then((id) => { if (live) setAsked(id); });
    return () => { live = false; };
  }, [room, date]);
  if (past) return <PastSheet room={room} before={today} partner={partner} onClose={onClose} />;

  const { mine = null, theirs = null, locked = false } = day ?? {};
  return (
    <Sheet title={date === today ? "Câu hỏi hôm nay" : "Câu hỏi hôm qua"} onClose={onClose}>
      <p className="question">{asked ? titleOf(asked) : "…"}</p>
      {mine ? (
        <>
          {theirs ? <Said who={partner} answer={theirs} asked={asked} /> : <p className="hint note"><Icon name="clock" />Chờ {partner} trả lời để cùng mở.</p>}
          <Said who="Bạn" answer={mine} asked={asked} mine />
        </>
      ) : (
        <form className="stack" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await room.answerDaily(date, draft);
            setDraft("");
          } catch (e) {
            setError(errorText(e));
          }
          setBusy(false);
        }}>
          {locked && <p className="hint">{partner} đã trả lời.</p>}
          <label>Câu trả lời của bạn
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_ANSWER} rows={3} />
          </label>
          <p className="hint note"><Icon name="lock" />Chỉ mở khi cả hai trả lời. Gửi rồi không sửa được.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" disabled={busy || !asked || !cleanAnswer(draft)}><Icon name="send" />{busy ? "Đang gửi…" : "Gửi câu trả lời"}</button>
        </form>
      )}
      <div className="more">
        <button type="button" className="row" onClick={() => setPast(true)}><Icon name="clock" />Những ngày trước<Icon name="next" /></button>
        <button type="button" className="row" role="switch" aria-checked={nudging} onClick={onToggle}><Icon name="bell" />Nhắc trên màn chat<span className={nudging ? "switch switch--on" : "switch"} /></button>
      </div>
    </Sheet>
  );
}

const PAGE = 30; // bằng DAILY_PAGE trong RoomDO

function PastSheet({ room, before, partner, onClose }: { room: Room; before: string; partner: string; onClose: () => void }) {
  const [days, setDays] = useState<DailyDay[]>([]);
  const [state, setState] = useState<"loading" | "more" | "end" | "failed">("loading");
  const [questions, setQuestions] = useState<Record<string, string>>({});
  const last = days.at(-1)?.day ?? before;
  useEffect(() => {
    if (state !== "loading") return;
    let live = true;
    void (async () => {
      const next = await room.olderDaily(last);
      const ids = await Promise.all(next.map(async ({ day }) => [day, await room.question(day)] as const));
      if (!live) return;
      setQuestions((old) => ({ ...old, ...Object.fromEntries(ids) }));
      setDays((old) => [...old, ...next]);
      setState(next.length < PAGE ? "end" : "more");
    })().catch(() => { if (live) setState("failed"); });
    return () => { live = false; };
  }, [state]);
  return (
    <Sheet title="Những ngày trước" onClose={onClose}>
      {days.map(({ day, mine, theirs }) => (
        <section key={day} className="past">
          <small>{ddmm(day)}</small>
          <p className="question">{titleOf(questions[day]!)}</p>
          {theirs && <Said who={partner} answer={theirs} asked={questions[day]!} />}
          {mine && <Said who="Bạn" answer={mine} asked={questions[day]!} mine />}
        </section>
      ))}
      {state === "end" && days.length === 0 && <p className="hint">Chưa có ngày nào cả hai cùng trả lời.</p>}
      {state === "loading" && <p className="hint" role="status">Đang tải…</p>}
      {state === "failed" && <button type="button" className="secondary" onClick={() => setState("loading")}>Chưa tải được. Thử lại</button>}
      {state === "more" && <button type="button" className="secondary" onClick={() => setState("loading")}>Xem thêm</button>}
    </Sheet>
  );
}

export function LoveSheet({ love, onSave, onClose }: { love: Love | null; onSave: (day: string) => void; onClose: () => void }) {
  const [day, setDay] = useState(love?.day ?? "");
  const max = lastDay(new Date());
  return (
    <Sheet title="Ngày yêu" onClose={onClose}>
      <label>Ngày bắt đầu
        <input type="date" value={day} min={FIRST_DAY} max={max} onChange={(e) => setDay(e.target.value)} />
      </label>
      <p className="hint note"><Icon name="lock" />Hiện ở cả hai máy, ai cũng đổi được. Máy chủ không thấy.</p>
      <button type="button" disabled={!day || day < FIRST_DAY || day > max} onClick={() => onSave(day)}>Lưu</button>
      {love?.day && <button type="button" className="plain" onClick={() => onSave("")}>Bỏ ngày yêu</button>}
    </Sheet>
  );
}
