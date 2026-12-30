import type { Card, Frame } from "./types";

const CASES: Record<string, string> = { A: "Akkusativ", D: "Dativ" };

/** Khuôn đầy đủ và hai đáp án sai: nhầm cách, và bê nguyên cách nói tiếng Việt ("chờ xe" không có giới từ, "nói chuyện với" thì có). */
function spell(code: string): Pick<Frame, "text" | "wrong"> | null {
  if (code === "DA") return { text: "ai: Dativ, cái gì: Akkusativ", wrong: ["ai: Akkusativ, cái gì: Dativ", "ai: Akkusativ, cái gì: Akkusativ"] };
  const [, prep, letter] = /^(?:(\p{Ll}+) )?([AD])$/u.exec(code) ?? [];
  if (!letter) return null;
  const right = CASES[letter]!, other = CASES[letter === "A" ? "D" : "A"]!;
  return prep
    ? { text: `${prep} + ${right}`, wrong: [`${prep} + ${other}`, "+ Akkusativ"] }
    : { text: `+ ${right}`, wrong: [`+ ${other}`, "mit + Dativ"] };
}

/** Đọc bảng khuôn (cách viết: xem decks/deFrames.ts). Dòng sai thì ném lỗi: test nội dung bắt được trước khi tới tay người học. */
export function parseFrames(lang: string, cards: Card[], text: string): Map<string, Frame> {
  const known = new Map(cards.map((card) => [card.id, card])), frames = new Map<string, Frame>();
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const cells = line.split("|").map((cell) => cell.trim());
    const [name, code, meaning, example, exampleMeaning] = cells;
    const id = `${lang}-${name}`, card = known.get(id), spelt = spell(code ?? "");
    if (cells.length !== 5 || !card || !spelt || !meaning || !example !== !exampleMeaning || frames.has(id)) throw new Error(`khuôn sai: ${line}`);
    frames.set(id, { ...spelt, meaning, example: example || card.example, exampleMeaning: exampleMeaning || card.exampleMeaning });
  }
  return frames;
}
