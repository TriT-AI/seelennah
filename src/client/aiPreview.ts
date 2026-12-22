// Chữ XEM TRƯỚC cho màn chờ AI. Chữ dở, chưa qua bộ kiểm nghiêm: chỉ để vẽ làm chữ, không bao giờ lưu. Thuần logic.
import { partialPreview, type Preview } from "../jobs/partial";
import { parseScores, type Score } from "../jobs/scoring";

export type PreviewKey = Exclude<keyof Preview, "scores">;

/** Chỉ các chuỗi nằm dưới khóa đã nêu: ngoặc, tên khóa và phần khác của JSON không bao giờ ra màn hình. */
export function previewLines(text: string, keys: readonly PreviewKey[]): string[] {
  const found = partialPreview(text);
  return keys.flatMap((key) => found[key]);
}

/** Điểm của những mục đã viết xong, theo `id` tin (`ids` theo đúng thứ tự đã gửi). Lenient: mục hỏng bị bỏ riêng. */
export function liveScores(text: string, ids: readonly string[]): Map<string, Score> {
  const scores = partialPreview(text).scores;
  const parsed = scores.length > 0 ? parseScores(JSON.stringify({ scores }), ids.length, { lenient: true }) : null;
  return new Map([...(parsed ?? [])].map(([position, score]) => [ids[position]!, score] as const));
}
