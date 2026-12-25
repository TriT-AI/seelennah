// "Chỗ cần kiểm tra" ở màn Xem lại: đoạn AI tự thêm (không có nguồn) hay đoạn còn dính lỗi. Thuần logic, tính bằng code, không hỏi AI.
//
// Mối đe dọa: nút "Đã xem xong" luôn nằm trong tầm ngón cái thì người dùng ký vào câu AI bịa mà chưa đọc. Vì vậy nút chỉ mở sau khi
// đã đi qua từng chỗ, và "đã đi qua" gắn với CHỮ của chỗ đó (`key`): chữ đổi thì lần xem trước không còn tính.
import type { CvBody, Letter, Source } from "../jobs/draft";
import type { Issue } from "../jobs/lint";

export type Spot = { /** Trùng `data-spot` trên màn. */ id: string; key: string };

/** Chỗ trên màn mà một lỗi thuộc về, hoặc null nếu lỗi là của cả thư hay cả CV (ví dụ độ dài). Kỹ năng gom một chỗ: vài dòng ngắn, đọc một lượt. */
export function spotOf(field: string): string | null {
  if (/^paragraphs\.\d+$/.test(field) || field === "headline") return field;
  if (/^skills\./.test(field)) return "skills";
  const entry = /^(?:experience|education)\.\d+/.exec(field)?.[0];
  if (!entry) return null;
  return /^\.items\.\d+/.test(field.slice(entry.length)) ? field.split(".").slice(0, 4).join(".") : entry;
}

/** `letter` và `cv` phải là bản ĐÃ KIỂM nguồn (checkedLetter, checkedCv): lời AI tự khai nguồn không được tính. Thứ tự như trên màn. */
export function reviewSpots(letter: Letter | null, cv: CvBody | null, issues: readonly Issue[]): Spot[] {
  const bad = new Set(issues.map((issue) => spotOf(issue.field)));
  const out: Spot[] = [];
  const add = (id: string, sources: Source[], ...text: string[]) => {
    if (bad.has(id) || sources.some((s) => s.from === "ai")) out.push({ id, key: JSON.stringify([id, ...text]) });
  };
  letter?.paragraphs.forEach((p, i) => add(`paragraphs.${i}`, [p.source], p.text));
  if (cv?.headline) add("headline", [cv.headline.source], cv.headline.text);
  for (const section of ["experience", "education"] as const) {
    cv?.[section].forEach((e, i) => {
      add(`${section}.${i}`, [e.source], e.title, e.org, e.place, e.from, e.to);
      e.items.forEach((item, j) => add(`${section}.${i}.items.${j}`, [item.source], item.text));
    });
  }
  if (cv && cv.skills.length > 0) add("skills", cv.skills.map((s) => s.source), ...cv.skills.map((s) => s.text));
  return out;
}

export const unseen = (spots: readonly Spot[], seen: ReadonlySet<string>): Spot[] => spots.filter((s) => !seen.has(s.key));
