import { type Typed, key, missingIn, wordsOf } from "./grammar";
import { eachLine } from "./order";
import type { Check, Question } from "./types";

export type { Check } from "./types";

const PASS = 0.6;
/** Qua chặng chưa. Chưa qua thì chỉ mời ôn lại, không khóa gì. */
export const passed = ({ right, total }: { right: number; total: number }): boolean => right / total >= PASS;

/** Đọc các câu kiểm tra. Luật viết: đầu file decks/deChecks.ts. */
export function parseChecks(lang: string, lessons: string[], text: string): Map<string, Check[]> {
  const checks = new Map<string, Check[]>();
  let current: Check[] | undefined;
  eachLine(text, (line) => {
    const cells = line.slice(1).split("|").map((cell) => cell.trim());
    if (line.startsWith("#")) {
      const id = `${lang}-${cells[0]}`;
      if (!lessons.includes(id) || checks.has(id)) throw new Error("chủ đề lạ hoặc trùng");
      checks.set(id, (current = []));
      return;
    }
    if (!current) throw new Error("chưa có chủ đề nào");
    if (/^[hr] /.test(line)) return void current.push({ kind: line.startsWith("h") ? "hear" : "read", question: questionOf(cells) });
    if (line.startsWith("w ")) return void current.push(writeOf(cells));
    throw new Error("dòng phải bắt đầu bằng # h r hoặc w");
  });
  return checks;
}

function questionOf([text, ask, right, wrong, why, ...more]: string[]): Question {
  if (!text || !ask || !right || !wrong || !why || more.length > 0) throw new Error("thiếu cột");
  return { text, ask, right, wrong: wrong.split(" ~ "), why };
}

function writeOf([text, meaning, cue, others, ...more]: string[]): Check {
  if (!text || !meaning || !cue || !others || more.length > 0) throw new Error("thiếu cột");
  return { kind: "write", text, meaning, cue, others: others === "=" ? [] : others.split(" ~ ") };
}

/** Chấm câu viết. Mọi cách nói trong danh sách đều được nhận. */
export function judgeWritten({ text, others }: Extract<Check, { kind: "write" }>, typed: string): Typed {
  const words = (line: string) => wordsOf(line).filter((word) => word !== "uhr"); // "um acht" và "um acht Uhr" đều đúng
  const said = words(typed), at = [text, ...others].findIndex((line) => key(words(line)) === key(said));
  if (at >= 0) return { right: true, model: at === 0, why: null, missing: [] };
  const missing = missingIn(text, said);
  return { right: false, model: false, missing, why: missing.length === 0 && said.length === words(text).length ? "Đủ từ rồi, chỉ sai thứ tự." : null };
}
