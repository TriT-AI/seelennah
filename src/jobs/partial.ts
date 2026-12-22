// Lấy chữ để XEM TRƯỚC từ JSON đang viết dở. Chỉ để hiện làm chữ thường; kết quả dùng thật vẫn qua bộ kiểm nghiêm.
// Một lượt quét, O(độ dài), không bao giờ ném lỗi. Thuần logic.
import { cleanChars } from "./frame";

const KEYS = ["text", "summary", "question", "reason", "must", "culture", "hypotheses", "need"] as const;
type Key = (typeof KEYS)[number];
export type Preview = Record<Key, string[]> & {
  /** Các mục của `scores` đã đóng ngoặc. CHƯA kiểm: đưa qua parseScores trước khi dùng. */
  scores: unknown[];
};

const MAX_DEPTH = 32; // khuôn của ta sâu nhất vài tầng
const ESCAPES: Record<string, string> = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };

/** Chuỗi JSON bắt đầu sau dấu nháy ở `from`. Escape dở hay nửa cặp thay thế ở cuối thì bỏ. */
function readString(json: string, from: number): { value: string; next: number; closed: boolean } {
  const special = /["\\]/g;
  let value = "";
  let at = from;
  for (;;) {
    special.lastIndex = at;
    const hit = special.exec(json);
    if (!hit) {
      value += json.slice(at);
      break;
    }
    value += json.slice(at, hit.index);
    if (hit[0] === '"') return { value, next: hit.index + 1, closed: true };
    const code = json[hit.index + 1];
    if (code === undefined) break;
    if (code === "u") {
      const hex = json.slice(hit.index + 2, hit.index + 6);
      if (hex.length < 4) break;
      if (/^[0-9a-fA-F]{4}$/.test(hex)) value += String.fromCharCode(parseInt(hex, 16));
      at = hit.index + 6;
    } else {
      value += ESCAPES[code] ?? code;
      at = hit.index + 2;
    }
  }
  return { value: value.replace(/[\ud800-\udbff]$/, ""), next: json.length, closed: false };
}

/** `key`: khóa mà khối này nằm dưới (mảng dùng nó cho phần tử). `next`: khóa vừa đọc trong đối tượng, đang chờ giá trị. */
type Block = { array: boolean; key: string; next: string | null; wantKey: boolean; start: number };

export function partialPreview(json: string): Preview {
  const out: Preview = { text: [], summary: [], question: [], reason: [], must: [], culture: [], hypotheses: [], need: [], scores: [] };
  const stack: Block[] = [];
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    const top = stack.at(-1);
    if (ch === "{" || ch === "[") {
      if (stack.length >= MAX_DEPTH) break;
      const key = top ? (top.array ? top.key : (top.next ?? "")) : "";
      stack.push({ array: ch === "[", key, next: null, wantKey: ch === "{", start: i });
    } else if (!top) {
      continue; // chữ dẫn, hàng rào ```json: ngoài mọi khối thì không đọc gì
    } else if (ch === "}" || ch === "]") {
      stack.pop();
      const parent = stack.at(-1);
      if (ch === "}" && parent?.array && parent.key === "scores") {
        try {
          out.scores.push(JSON.parse(json.slice(top.start, i + 1)));
        } catch {
          // mục hỏng: không hiện
        }
      }
    } else if (ch === ",") {
      top.wantKey = !top.array;
    } else if (ch === '"') {
      const { value, next, closed } = readString(json, i + 1);
      i = next - 1;
      if (top.wantKey) {
        top.wantKey = false;
        top.next = closed ? value : null;
        continue;
      }
      const key = (top.array ? top.key : top.next) as Key;
      if (KEYS.includes(key) && value !== "") out[key].push(cleanChars(value));
    }
  }
  return out;
}
