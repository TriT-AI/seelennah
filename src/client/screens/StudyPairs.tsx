import { useEffect, useRef, useState } from "react";
import { shuffled } from "../../study/random";
import type { Card, Deck } from "../../study/types";
import { Burst } from "../Flame";
import { Momo, type MomoMood } from "../Momo";

type Side = "word" | "meaning";
type Tile = { side: Side; id: string };
type Props = {
  cards: Card[]; deck: Deck;
  /** Có giá trị sau khi nối xong mà không trượt, ở theme có Momo. */
  mood: MomoMood | null;
  /** Vừa nối đúng một cặp, trừ cặp cuối. */
  onMatch: (card: Card) => void;
  /** Nối xong hết. `slips`: trượt mấy lần. `last`: cặp cuối. */
  onDone: (slips: number, last: Card) => void;
};

const SHAKE_MS = 400;

/** Nối từ với nghĩa: chạm một bên rồi chạm bên kia, bên nào trước cũng được. Sai thì không mất gì. */
export function StudyPairs({ cards, deck, mood, onMatch, onDone }: Props) {
  const [columns] = useState(() => ({ word: shuffled(cards), meaning: shuffled(cards) }));
  const [chosen, setChosen] = useState<Tile | null>(null);
  const [slip, setSlip] = useState<Tile[]>([]); // hai ô vừa nối sai, đang rung
  const [matched, setMatched] = useState<string[]>([]);
  const slips = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const done = matched.length === cards.length;

  useEffect(() => {
    if (slip.length === 0) return;
    const calm = window.setTimeout(() => setSlip([]), SHAKE_MS);
    return () => clearTimeout(calm);
  }, [slip]);
  // Ô vừa nối bị khóa nên con trỏ của VoiceOver rơi mất: đưa nó sang từ kế tiếp.
  useEffect(() => {
    if (matched.length > 0) box.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus();
  }, [matched]);

  const tap = (side: Side, card: Card) => {
    setSlip([]);
    if (!chosen || chosen.side === side) return setChosen(chosen?.id === card.id ? null : { side, id: card.id });
    setChosen(null);
    if (chosen.id !== card.id) {
      slips.current++;
      return setSlip([chosen, { side, id: card.id }]);
    }
    setMatched([...matched, card.id]);
    if (matched.length + 1 === cards.length) onDone(slips.current, card);
    else onMatch(card);
  };

  const is = (tile: Tile | null | undefined, side: Side, card: Card) => tile?.side === side && tile.id === card.id;
  const column = (side: Side, label: string) => (
    <div role="group" aria-label={label} className="pairs__column">
      {columns[side].map((card) => (
        <button key={card.id} type="button" disabled={matched.includes(card.id)} aria-pressed={is(chosen, side, card)} lang={side === "word" ? deck.speech : undefined}
          className={`pairs__tile ${matched.includes(card.id) ? "pairs__tile--matched" : ""} ${slip.some((tile) => is(tile, side, card)) ? "pairs__tile--slip" : ""}`}
          onClick={() => tap(side, card)}>
          {side === "meaning" ? card.meaning : <span>{card.article && <span className={`article--${deck.articles.indexOf(card.article) + 1}`}>{card.article} </span>}{card.word}</span>}
        </button>
      ))}
    </div>
  );
  return (
    <>
      <div ref={box} className={`study__card study__card--quiz drill pairs ${done ? "pairs--done" : ""}`} data-drill="pairs">
        <p className="study__kind">Nối từ với nghĩa 🔗</p>
        <div className="pairs__board">
          {column("word", "Từ")}
          {column("meaning", "Nghĩa")}
        </div>
        {done && slips.current === 0 && <Burst />}
        <p className="visually-hidden" role="status">{done ? "Nối xong" : slip.length > 0 ? "Chưa khớp" : matched.length > 0 ? `Khớp, còn ${cards.length - matched.length} cặp` : ""}</p>
      </div>
      <div className="drill__bank pairs__foot">
        {!done && <p className="hint">Chạm một từ rồi chạm nghĩa của nó.</p>}
        {done && mood && <Momo size="peek" mood={mood} />}
      </div>
    </>
  );
}
