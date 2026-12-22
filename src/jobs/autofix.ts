// Sửa bằng CODE những lỗi hình thức trong chữ AI viết (đậm, nghiêng, đề mục, gạch đầu dòng, emoji, gạch ngang giữa hai từ),
// trước khi bộ kiểm chạy: không tốn thêm một lượt gọi AI (tiền của người dùng) cho việc code làm được.
// Mối đe dọa: bản "sửa giúp" đổi mất con số hay khoảng thời gian, thành một dữ kiện khác. Nên KHÔNG đụng chữ số, không đụng
// gạch ngang cạnh số hay cạnh tên tháng (khoảng thời gian), và không đụng nguồn/câu trích. Chỗ nào không chắc thì để yên,
// bộ kiểm vẫn báo như cũ. Chỉ dùng cho chữ của AI, không bao giờ cho chữ người dùng tự gõ.
import { type CvBody, type Letter, parseCvShape, parseLetterShape } from "./draft";

/** Từ đứng cạnh gạch ngang mà là tên tháng hay "nay": đó là khoảng thời gian ("März – Juni", "Mai – heute"). */
const TIME_WORD =
  /^(januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember|january|february|march|may|june|july|october|december|jan|feb|mär|mar|apr|jun|jul|aug|sep|sept|okt|oct|nov|dez|dec|heute|jetzt|now|present|today|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|frühling|frühjahr|sommer|herbst|winter|spring|summer|autumn|fall|ws|ss)$/i;
/** Chỉ khi HAI BÊN đều là chữ cái. Nhóm 1 là dấu gạch (kèm khoảng trắng). */
const DASH = /(?<=\p{L})([ \t]+[‒-―−-][ \t]+|[‒-―−])(?=(\p{L}+))/gu;
const WORD_BEFORE = /\p{L}+$/u;

const unmark = (match: string, inner: string) => (/^[a-z][a-z0-9]*$/.test(inner) ? match : inner);

export function plainText(text: string): string {
  let out = text
    .replace(/[‐‑]/g, "-") // gạch nối Unicode AI hay dùng: về "-" để máy lọc hồ sơ tìm ra từ
    .replace(/^#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*[-*•·▪][ \t]+/gm, "")
    .replace(/(?<!\d)\*\*([^*\n]+)\*\*(?!\d)/g, "$1")
    // Gạch dưới quanh một từ viết thường (`__init__`, `_privat_`) là tên kỹ thuật, một dữ kiện: để yên. Còn lại là đậm hay nghiêng.
    .replace(/(?<![\w_])__([^_\n]+)__(?![\w_])/g, unmark)
    .replace(/(?<![\w*])\*([^*\s\n][^*\n]*)\*(?![\w*])/gu, "$1")
    .replace(/(?<![\w_])_([^_\s\n][^_\n]*)_(?![\w_])/gu, unmark);
  if (/\p{Extended_Pictographic}/u.test(out)) {
    // Thay bằng khoảng trắng để hai con số hai bên không dính vào nhau.
    out = out.replace(/\p{Extended_Pictographic}+/gu, " ").replace(/[ \t]{2,}/g, " ").replace(/ (?=[.,;:!?])/g, "").trim();
  }
  out = out.replace(DASH, (match: string, dash: string, after: string, at: number, whole: string) => {
    if (TIME_WORD.test(WORD_BEFORE.exec(whole.slice(Math.max(0, at - 20), at))?.[0] ?? "") || TIME_WORD.test(after)) return match;
    // "Berlin–Hamburg" là từ ghép (thành gạch nối); gạch có khoảng trắng hay gạch dài là ngắt ý (thành dấu phẩy).
    return /[—―\s]/.test(dash) ? ", " : "-";
  });
  return out === "" ? text : out;
}

// Bản sửa phải vẫn đúng khuôn (", " dài hơn "—" nên có thể vượt trần): không thì giữ bản cũ.
export const tidyLetter = (letter: Letter): Letter =>
  parseLetterShape({ ...letter, paragraphs: letter.paragraphs.map((p) => ({ ...p, text: plainText(p.text) })) }, false) ?? letter;

export const tidyCv = (cv: CvBody): CvBody => {
  const item = <T extends { text: string }>(x: T): T => ({ ...x, text: plainText(x.text) });
  const entry = (e: CvBody["experience"][number]) => ({ ...e, items: e.items.map(item) });
  const next = { headline: cv.headline && item(cv.headline), experience: cv.experience.map(entry), education: cv.education.map(entry), skills: cv.skills.map(item) };
  return parseCvShape(next, false) ?? cv;
};
