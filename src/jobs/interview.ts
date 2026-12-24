// Khi nào phỏng vấn dừng. App đếm, không để AI quyết: AI (hay một CV cài lời lệnh) có thể cứ hỏi mãi và đốt tiền AI của
// người dùng. Thuần logic.
import { MAX_STORIES, MAX_TURNS, type Qa, SKIPPED, type Story, TARGET_STORIES } from "./prompts";
import { corpusOf, unknownNumbers } from "./truth";

export { MAX_STORIES, MAX_TURNS, TARGET_STORIES };
/** Một chuyện được hỏi sâu tối đa chừng này lượt, rồi phải tóm thành thẻ. */
const MAX_FOLLOW = 3;

export type Phase = "ask" | "summarize" | "done";

/** `more`: người dùng đã đủ số chuyện mà tự xin kể thêm. */
export function interview(qa: Qa[], more = false) {
  let turns = 0;
  let stories = 0;
  let open = 0; // lượt đã kể cho chuyện đang dở (bỏ qua không tính là kể)
  let skips = 0;
  for (const item of qa) {
    if (item.story) {
      if (item.a !== SKIPPED) stories++;
      open = 0;
      skips = 0;
      continue;
    }
    turns++;
    if (item.a === SKIPPED) skips++;
    else {
      open++;
      skips = 0;
    }
  }
  const full = turns >= MAX_TURNS || stories >= MAX_STORIES;
  const canAddMore = !full;
  const phase: Phase =
    stories >= MAX_STORIES ? "done"
    : turns >= MAX_TURNS ? (open > 0 ? "summarize" : "done")
    : stories >= TARGET_STORIES && !more ? "done"
    : open >= MAX_FOLLOW ? "summarize"
    : "ask";
  return { turns, stories, phase, tired: skips >= 2, canAddMore };
}

/** Người dùng bỏ thẻ: khép chuyện đang dở để app không đòi tóm lại, nhưng không tính là một chuyện. */
export const droppedStory: Qa = { q: "Chuyện đã bỏ", a: SKIPPED, story: true };

export const storyEntry = (s: Story): Qa => ({
  q: `Chuyện: ${s.title}`,
  a: [["Bối cảnh", s.context], ["Việc mình làm", s.action], ["Kết quả", s.result]].filter(([, text]) => text!.trim() !== "").map(([label, text]) => `${label}: ${text!.trim()}`).join("\n"),
  story: true,
});

/**
 * Số trong thẻ mà người dùng chưa từng nói (không có trong CV hay câu họ tự gõ). Thẻ được xác nhận sẽ thành "lời người
 * dùng" trong bộ kiểm số của thư, nên số AI bịa phải bị chặn ở đây.
 */
export const storyNumbersUnknown = (s: Story, cv: string, qa: Qa[]): string[] =>
  unknownNumbers([s.title, s.context, s.action, s.result].join("\n"), corpusOf(cv, qa.filter((item) => !item.story), "", ""));

/** AI không chịu tóm: dựng thẻ từ đúng lời người dùng của chuyện đang dở, để họ tự điền phần còn lại. */
export function fallbackStory(qa: Qa[]): Story {
  const last = qa.map((item) => !!item.story).lastIndexOf(true);
  const action = qa.slice(last + 1).filter((item) => item.a !== SKIPPED).map((item) => item.a).join("\n");
  return { title: "Chuyện của mình", context: "", action: action.slice(0, 1200), result: "" };
}

/** Chuyện dùng được làm bằng chứng cho thư: thẻ đã xác nhận. Dữ liệu cũ chưa có thẻ thì mọi câu đã trả lời. */
export function storyCandidates(qa: Qa[]): number[] {
  const answered = qa.map((_, i) => i).filter((i) => qa[i]!.a !== SKIPPED);
  const cards = answered.filter((i) => qa[i]!.story);
  return cards.length > 0 ? cards : answered;
}
