import { type Point, nextPoint } from "../../study/grammar";
import { type Skill, type Skills, type Stage } from "../../study/skill";
import type { Deck } from "../../study/types";
import { pop } from "../nav";
import { Header } from "./Welcome";

export const STAGES: Record<Stage, string> = { 1: "Hiểu", 2: "Xếp", 3: "Gõ", 4: "Nói" };

type Props = { deck: Deck; skills: Skills; problem: React.ReactNode; onStart: (point: Point) => void; onBack: () => void };

/** Mọi điểm ngữ pháp, theo chủ đề. Học điểm nào trước cũng được. */
export function StudyGrammar({ deck, skills, problem, onStart, onBack }: Props) {
  const next = nextPoint(deck.grammar, skills);
  return (
    <main className="page">
      <Header title="Ngữ pháp" onBack={() => pop(onBack)} />
      {problem}
      <p className="hint">Mỗi điểm bốn bậc: hiểu, xếp, gõ, nói. Đúng hai lần thì lên bậc.</p>
      <div className="grammar__list">
        {deck.lessons.map((lesson) => (
          <section key={lesson.id} aria-labelledby={`grammar-${lesson.id}`}>
            <h2 id={`grammar-${lesson.id}`}>{lesson.subtitle}</h2>
            <ul>
              {deck.grammar.filter((point) => point.lesson === lesson.id).map((point) => (
                <li key={point.id}>
                  <button type="button" className="grammar__point" aria-current={point === next ? "step" : undefined} onClick={() => onStart(point)}>
                    <span>{point.title}</span>
                    <StageDots skill={skills[point.id]} next={point === next} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

/** Bậc hiện tại: chữ và ba chấm. */
export function StageDots({ skill, next = false }: { skill: Skill | undefined; next?: boolean }) {
  return (
    <span className="grammar__stage">
      {next ? <b>Tiếp theo</b> : <small>{skill ? STAGES[skill.stage] : "Mới"}</small>}
      {([1, 2, 3, 4] as Stage[]).map((stage) => <i key={stage} aria-hidden="true" className={skill && stage <= skill.stage ? "level__on" : ""} />)}
    </span>
  );
}
