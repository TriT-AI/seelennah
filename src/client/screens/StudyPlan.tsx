import { useState } from "react";
import { dayOf, shift } from "../../study/days";
import { ENOUGH_RECALLS, MINUTES, type Minutes, type Plan, SESSIONS, edited, forecast, goalOf, memoryOf, paceOf, whenText } from "../../study/plan";
import { leftOf } from "../../study/planLesson";
import type { Deck } from "../../study/types";
import type { Study } from "../study";
import { Header } from "./Welcome";

const PARTS: Record<Minutes, string> = { 10: "10 từ, rồi ngữ pháp hoặc nghe nói", 15: "10 từ, ngữ pháp, nghe và nói", 20: "20 từ, ngữ pháp, nghe và nói" };

/** Mọi con số của lộ trình, tính lại từ hôm nay. */
export function outlook(deck: Deck, study: Study, plan: Plan, now = new Date()) {
  const today = dayOf(now), left = leftOf(deck, study);
  const pace = paceOf(plan, Object.keys(study.cards).length, study.days.length);
  return { today, left, when: forecast(plan, left, pace, today), goal: goalOf(plan, left, pace, today) };
}

type Props = { deck: Deck; study: Study; problem: React.ReactNode; onSave: (plan: Plan) => void; onBack: () => void };

/** Chọn nhịp, xem khoảng nào xong, và biết mình còn nhớ bao nhiêu. Chưa bật thì xem thử trước, chưa lưu gì. */
export function StudyPlan({ deck, study, problem, onSave, onBack }: Props) {
  const [draft, setDraft] = useState(() => study.plan ?? edited(null, {}, new Date()));
  const plan = study.plan?.on ? study.plan : draft;
  const { today, left, when, goal } = outlook(deck, study, plan);
  const memory = memoryOf(study.recalls);
  const change = (part: Partial<Plan>) => {
    const next = edited(plan, part, new Date());
    setDraft(next);
    if (plan.on) onSave(next);
  };
  return (
    <main className="page plan">
      <Header title="Lộ trình" onBack={onBack} />
      {problem}
      <section className="plan__when" aria-live="polite">
        {when ? <><p>Xong A1 khoảng</p><h2>{whenText(when)}</h2><p className="hint">Còn {left.words} từ và {left.points} điểm ngữ pháp. Ước lượng, luôn tính lại từ hôm nay.</p></>
          : <><h2>Bạn đã gặp hết A1 🎉</h2><p className="hint">Các buổi tới là ôn cho nhớ lâu.</p></>}
      </section>
      <section className="card">
        <Choice name="sessions" label="Số buổi mỗi tuần" options={SESSIONS} value={plan.sessions} onChange={(sessions) => change({ sessions })} />
        <Choice name="minutes" label="Mỗi buổi khoảng mấy phút" options={MINUTES} value={plan.minutes} onChange={(minutes) => change({ minutes })} />
        <p className="hint">{PARTS[plan.minutes]}</p>
      </section>
      {when && (
        <section className="card">
          <label>Ngày muốn xong (không bắt buộc)
            <span className="plan__date">
              <input type="date" value={plan.goal ?? ""} min={today} max={shift(today, 3650)} onChange={(e) => change({ goal: e.target.value || null })} />
              {!plan.goal && <span aria-hidden="true">Chọn ngày</span>}
            </span>
          </label>
          {goal && (
            <div className="plan__goal" role="status">
              {goal.state === "ok" && <p>Kịp với nhịp này.</p>}
              {goal.state === "more" && <><p>Nhịp này thì không kịp. Cần {goal.sessions} buổi mỗi tuần.</p><button type="button" className="secondary" onClick={() => change({ sessions: goal.sessions })}>Đổi thành {goal.sessions} buổi</button></>}
              {goal.state === "never" && <p>Học mỗi ngày cũng không kịp ngày này.</p>}
              {goal.state === "past" && <p>Ngày này đã qua.</p>}
              {goal.state !== "ok" && <button type="button" className="secondary" onClick={() => change({ goal: when.to })}>Dời đích tới {whenText({ from: when.to, to: when.to })}</button>}
            </div>
          )}
          {plan.goal && <button type="button" className="plain" onClick={() => change({ goal: null })}>Bỏ ngày đích</button>}
        </section>
      )}
      <section className="card plan__memory" aria-labelledby="memory-title">
        <h2 id="memory-title">Còn nhớ sau 7 ngày</h2>
        {memory.percent === null
          ? <p>Cần {ENOUGH_RECALLS} lần gặp lại mới đủ tin. Đã có {memory.asked}.</p>
          : <><p className="plan__percent">{memory.percent}%</p><p>Đúng {memory.right} trên {memory.asked} lần gặp lại đầu tiên sau ít nhất 7 ngày.</p></>}
        <p className="hint">Tính trên máy này. Chỉ bạn thấy.</p>
      </section>
      <details className="card">
        <summary>Muốn học quá A1?</summary>
        <p>App chỉ có từ, ngữ pháp và một phần nghe nói của A1. Đọc bài dài, viết thư và hội thoại thì cần thêm nguồn khác:</p>
        <p><a href="https://learngerman.dw.com/en/nicos-weg/c-36519789" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Nicos Weg của DW</a>: khóa video miễn phí, A1 tới B1.</p>
        <p><a href="https://www.goethe.de/ins/de/de/prf/gzsd1/ueb.html" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Đề mẫu A1 của Goethe</a>: thử xem đã sẵn sàng thi chưa.</p>
      </details>
      {plan.on
        ? <button type="button" className="plain" onClick={() => { change({ on: false }); onBack(); }}>Tắt lộ trình</button>
        : <div className="actions"><button type="button" onClick={() => { onSave(edited(plan, { on: true }, new Date())); onBack(); }}>Bật lộ trình</button></div>}
    </main>
  );
}

function Choice<T extends number>({ name, label, options, value, onChange }: { name: string; label: string; options: readonly T[]; value: number; onChange: (value: T) => void }) {
  return (
    <fieldset className="plan__choice">
      <legend>{label}</legend>
      <div>
        {options.map((option) => (
          <label key={option}><input type="radio" className="visually-hidden" name={name} checked={value === option} onChange={() => onChange(option)} /><span>{option}</span></label>
        ))}
      </div>
    </fieldset>
  );
}
