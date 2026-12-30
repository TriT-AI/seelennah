import { type ReactNode, useEffect, useRef, useState } from "react";
import { type Verdict, bankOf, judgeOrder } from "../../study/order";
import type { Sentence } from "../../study/types";
import { put, useTileDrag } from "../dragTiles";
import { Burst } from "../Flame";
import { Momo, type MomoMood } from "../Momo";

type Props = {
  sentence: Sentence; lang: string;
  /** Dòng nhỏ trên đầu thẻ. */
  label: string;
  /** Nghĩa tiếng Việt, và câu mẫu. */
  ask: string; model: string;
  /** Có giá trị sau khi trả lời, ở theme có Momo. */
  mood: MomoMood | null;
  /** Nút nghe câu mẫu. */
  listen: ReactNode;
  onAnswer: (verdict: Verdict) => void; onNext: () => void;
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Xếp các miếng thành câu: chạm hoặc kéo đều được, kết quả như nhau. */
export function StudyOrder({ sentence, label, ask, model, lang, mood, listen, onAnswer, onNext }: Props) {
  const [bank] = useState(() => bankOf(sentence));
  const [placed, setPlaced] = useState<number[]>([]); // số thứ tự trong kho, theo thứ tự trong câu
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const line = useRef<HTMLDivElement>(null);
  const store = useRef<HTMLDivElement>(null);
  const checkRef = useRef<HTMLButtonElement>(null);
  const focus = useRef<number | "next" | null>(null); // sau cú chạm, miếng vừa chạm đổi chỗ, nên phải tự đưa con trỏ của VoiceOver đi tiếp
  const answered = verdict !== null;
  const full = placed.length === sentence.tiles.length;
  const { onPointerDown, drag } = useTileDrag({ enabled: !answered, line, onDrop: (tile, at) => setPlaced((old) => put(old, tile, at)) });

  useEffect(() => {
    const to = focus.current;
    focus.current = null;
    if (to === null) return;
    const tiles = [...store.current?.querySelectorAll("button") ?? []];
    const target = to === "next" ? (full ? checkRef.current : tiles.find((tile) => !tile.disabled)) : tiles[to];
    target?.focus();
  }, [placed]);

  const add = (tile: number) => {
    focus.current = "next";
    setPlaced((old) => put(old, tile, old.length));
  };
  const remove = (tile: number) => {
    focus.current = tile;
    setPlaced((old) => put(old, tile, null));
  };
  const check = () => {
    const result = judgeOrder(sentence, placed.map((tile) => bank[tile]!));
    setVerdict(result);
    onAnswer(result);
  };

  const others = placed.filter((tile) => tile !== drag?.tile);
  /** Chữ trên miếng khi đã nằm trong câu: đầu câu viết hoa, đủ câu thì có dấu cuối. */
  const shown = (tile: number, i: number) => (i === 0 ? capital(bank[tile]!) : bank[tile]!) + (full && i === placed.length - 1 ? sentence.end : "");
  /** Vạch báo chỗ sẽ chen vào. */
  const mark = (tile: number) => {
    if (drag?.at == null) return "";
    if (others[drag.at] === tile) return "drill__tile--before";
    return drag.at === others.length && others.at(-1) === tile ? "drill__tile--after" : "";
  };
  const done = verdict?.model === true; // tự sang thẻ sau
  return (
    <>
      <div className={`study__card study__card--quiz drill ${answered && !verdict.right ? "study__card--wrong" : ""}`} data-drill="order">
        <p className="study__kind">{label} 🧩</p>
        <p className="drill__ask">{ask}</p>
        <div ref={line} role="group" aria-label="Câu đang xếp"
          className={`drill__line ${drag?.at != null ? "drill__line--over" : ""} ${verdict ? (verdict.right ? "drill__line--right" : "drill__line--wrong") : ""} ${done ? "drill__line--done" : ""}`}>
          {placed.map((tile, i) => (
            <button key={tile} type="button" lang={lang} data-tile={tile} disabled={answered} className={`drill__tile ${mark(tile)} ${drag?.tile === tile ? "drill__tile--drag" : ""}`}
              onPointerDown={onPointerDown(tile)} onClick={() => remove(tile)}>{shown(tile, i)}</button>
          ))}
        </div>
        <div className="drill__result" role="status">
          {done && <><Burst /><p className="visually-hidden">Đúng rồi</p></>}
          {verdict && !done && (
            <>
              <div className="study__said">
                {mood && <Momo size="inline" mood={mood} />}
                <p className={verdict.right ? "study__right" : "study__wrong"}>{verdict.right ? "Cũng đúng. Câu mẫu:" : "Gần được rồi"}</p>
              </div>
              {verdict.why && <p className="drill__why">{verdict.why}</p>}
              <div className="study__line"><p className="drill__model" lang={lang}>{model}</p>{listen}</div>
            </>
          )}
        </div>
      </div>
      {(!answered || done) && (
        <div ref={store} role="group" aria-label="Các miếng" className="drill__bank">
          {bank.map((text, tile) => {
            const used = placed.includes(tile);
            return (
              <button key={tile} type="button" lang={lang} disabled={used || answered} aria-hidden={used || undefined}
                className={`drill__tile ${used ? "drill__tile--used" : ""} ${done ? "drill__tile--gone" : ""} ${drag?.tile === tile && !used ? "drill__tile--drag" : ""}`}
                onPointerDown={onPointerDown(tile)} onClick={() => add(tile)}>{text}</button>
            );
          })}
          {done && mood && <Momo size="peek" mood={mood} />}
        </div>
      )}
      {answered && !done
        ? <button type="button" onClick={onNext}>Tiếp</button>
        : <button ref={checkRef} type="button" disabled={!full || answered} onClick={check}>Kiểm tra</button>}
    </>
  );
}
