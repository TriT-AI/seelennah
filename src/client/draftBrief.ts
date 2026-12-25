// Thứ người dùng cần để NHẬN RA một bản soạn thay vì phải nhớ: đang ở bước nào, và thư, CV được viết từ đâu. Thuần logic.
import type { CvBody, Draft, Letter, Source, SourceKind } from "../jobs/draft";
import type { Qa } from "../jobs/prompts";
import { draftForAd } from "../jobs/written";
import { draftStep, storyValid } from "./draftFlow";

/** `ready`: xuất được. Câu nói việc CẦN LÀM kế tiếp, cùng bước mà nút "Mở" sẽ đưa tới. */
export function draftStatus(d: Draft, qa: Qa[]): { text: string; ready: boolean } {
  const step = draftStep(d, qa);
  if (step === "export") return { text: "Đã xem lại, xuất được file", ready: true };
  if (step === "review") return { text: "Đã viết, chờ bạn xem lại", ready: false };
  if (step === "write") return { text: d.letter ? "Có thư, chưa có CV" : d.cv ? "Có CV, chưa có thư" : "Chưa viết thư và CV", ready: false };
  if (step === "story") return { text: "Cần chọn chuyện để kể", ready: false };
  return { text: "Cần xác nhận điều họ cần", ready: false };
}

/** Có bản soạn khác cho đúng tin này không. */
export const hasTwin = (d: Draft, drafts: Record<string, Draft>): boolean =>
  draftForAd(Object.fromEntries(Object.entries(drafts).filter(([id]) => id !== d.id)), d.ad) !== null;

const ORDER: [SourceKind, string][] = [["cv", "từ CV"], ["answer", "từ câu trả lời"], ["ad", "từ tin tuyển dụng"], ["user", "bạn viết"], ["ai", "AI viết thêm, không có nguồn"]];

/**
 * "3 chỗ từ CV, 1 chỗ AI viết thêm, không có nguồn". `sources` phải lấy từ bản ĐÃ KIỂM (checkedLetter, checkedCv):
 * AI tự khai "từ CV" mà câu trích không có thật thì bộ kiểm đã đổi thành `ai`.
 */
export function sourceSummary(sources: Source[]): string {
  const parts = ORDER.map(([from, text]) => [sources.filter((s) => s.from === from).length, text] as const).filter(([n]) => n > 0);
  return parts.map(([n, text]) => `${n} chỗ ${text}`).join("; ");
}

export const letterSources = (l: Letter): Source[] => l.paragraphs.map((p) => p.source);
export const cvSources = (c: CvBody): Source[] => [
  ...(c.headline ? [c.headline.source] : []),
  ...[...c.experience, ...c.education].flatMap((e) => (e.items.length > 0 ? e.items.map((i) => i.source) : [e.source])),
  ...c.skills.map((s) => s.source),
];

export const chosenStory = (d: Draft, qa: Qa[]): Qa | null => (storyValid(d, qa) ? qa[d.story!]! : null);
