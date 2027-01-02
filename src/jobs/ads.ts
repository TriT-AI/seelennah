// Tin tuyển dụng là dữ liệu bẩn: do người lạ viết, đi qua nguồn mà ta không kiểm soát. File này làm sạch chữ và kiểm khuôn
// từng tin. Thuần (không DOM, mạng hay D1): worker dùng trước khi đệm, máy dùng lại khi nhận trả lời.
//
// Lưu ý về vai trò: chữ của tin luôn được vẽ dạng văn bản trong JSX, nên làm sạch KHÔNG phải hàng rào chống XSS
// (React đã là hàng rào đó). Làm sạch là để (1) chữ đọc được, (2) AI không nhận thẻ HTML hay chỉ dẫn giấu trong thẻ,
// (3) người đọc không bị lừa mắt bởi ký tự đảo chiều hay ký tự rộng 0.

import { HIDDEN } from "./frame";

export type SourceName = "arbeitnow" | "adzuna" | "company";
export const SOURCE_NAMES: readonly SourceName[] = ["arbeitnow", "adzuna", "company"];

export type JobAd = {
  id: string;
  source: SourceName;
  title: string;
  company: string;
  location: string;
  remote: boolean | null;
  url: string;
  posted: string;
  tags: string[];
  text: string;
};

export const AD_LIMITS = { title: 150, company: 100, location: 100, tag: 40, tags: 5, text: 1000, url: 500, raw: 100_000 };

export const AD_HOSTS: Record<SourceName, readonly string[]> = {
  // Ba trang trong EU của cùng một chủ. Liệt kê từng host, không theo mẫu "arbeitnow.*": tên miền đuôi khác ai cũng mua được.
  // `.co.uk` và `.ch` có trong API nhưng ngoài EU, nên tin của chúng bị bỏ.
  arbeitnow: ["www.arbeitnow.com", "www.arbeitnow.fr", "www.arbeitnow.nl"],
  // TODO(owner): verify against a live response when a key exists (host of `redirect_url`).
  adzuna: ["www.adzuna.de", "adzuna.de"],
  // Trang tuyển dụng của công ty. Personio cho mỗi công ty một tên miền con, xem `PERSONIO`. Ở đây chỉ kiểm host, không kiểm tên công ty:
  // bỏ một công ty khỏi danh sách thì tin đã lưu trong bảng theo dõi vẫn phải đọc được.
  company: ["job-boards.greenhouse.io", "job-boards.eu.greenhouse.io", "jobs.ashbyhq.com", "jobs.lever.co", "jobs.eu.lever.co", "jobs.smartrecruiters.com"],
};
const PERSONIO = /^[a-z0-9][a-z0-9-]{0,62}\.jobs\.personio\.(?:de|com)$/;

export type Country = "de" | "fr" | "nl";

/** Nước của tin, theo host của link (chữ địa điểm thường chỉ có thành phố, hay để trống). Link lạ thì coi là Đức: `parseJobAd` đã loại nó rồi. */
export function countryOf(ad: Pick<JobAd, "url">): Country {
  const host = URL.canParse(ad.url) ? new URL(ad.url).hostname : "";
  return host === "www.arbeitnow.fr" ? "fr" : host === "www.arbeitnow.nl" ? "nl" : "de";
}

// ---------- Làm sạch chữ ----------

// Thẻ mà nội dung bên trong không bao giờ là chữ cho người đọc: bỏ cả ruột.
const RAW_TEXT_TAGS = new Set(["script", "style", "template", "noscript", "iframe"]);
// Thẻ khối: thêm xuống dòng. `li` còn thêm gạch đầu dòng ở thẻ mở.
const BLOCK_TAGS = new Set(["p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "ul", "ol", "table", "section", "hr"]);

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
  euro: "€", ndash: "–", mdash: "—", bdquo: "„", ldquo: "“", rdquo: "”", hellip: "…",
};

// Mọi nhánh có độ dài giới hạn và kết thúc bằng `;`, nên mỗi vị trí `&` tốn tối đa vài chục bước: không backtracking.
const ENTITY = /&(?:#[xX]([0-9a-fA-F]{1,8})|#(\d{1,8})|([A-Za-z]{2,10}));/g;

export const decodeEntities = (text: string): string =>
  text.replace(ENTITY, (whole, hex: string | undefined, dec: string | undefined, name: string | undefined) => {
    if (name !== undefined) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name]! : whole; // tên lạ để nguyên
    const code = hex !== undefined ? parseInt(hex, 16) : parseInt(dec!, 10);
    // Điểm mã 0, nửa cặp thay thế (D800–DFFF) và vượt U+10FFFF không phải ký tự: bỏ.
    if (code === 0 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff) return "";
    return String.fromCodePoint(code);
  });

// Ký tự không bao giờ được có trong chữ hiển thị (trừ \n, xử lý riêng). Dùng THUỘC TÍNH Unicode thay cho danh sách tay,
// vì danh sách tay luôn sót (bộ chọn biến thể U+FE00 và U+E0100, Hangul filler U+3164, U+180E...) và đó là chỗ giấu chỉ dẫn cho AI:
//  - Cc điều khiển, Cs nửa cặp thay thế mồ côi, Zl/Zp dấu phân dòng/đoạn Unicode;
//  - Cf định dạng: ký tự đảo chiều (U+202E làm "photo.exe" thành "photo.fdp.exe"), rộng 0, nối mềm, khối "tag" U+E0000...;
//  - Co vùng riêng (không ai đọc được);
//  - Default_Ignorable_Code_Point: mọi ký tự mà bộ vẽ chữ được phép bỏ qua (bộ chọn biến thể, filler, U+034F...).
// Không dùng \p{Cn} (chưa gán): ký tự mới của Unicode sẽ thành "cấm" và chữ thật sẽ bị mất.
// Hệ quả đã chấp nhận: U+200D (nối emoji) là Cf nên chuỗi emoji ghép (gia đình, cờ) tách thành từng emoji.
// Định nghĩa nằm ở frame.ts (một nơi, gồm cả U+2800); import ở đây để cùng một biểu thức dùng ở worker và `parseJobAd`.
export { HIDDEN };

// Hơn 3 dấu kết hợp liên tiếp (chữ "Zalgo") chỉ để phá bố cục: tiếng Việt cần tối đa 2.
const MANY_MARKS = /(\p{M}{3})\p{M}+/gu;

/** Bỏ thẻ bằng một lượt quét trái sang phải với `indexOf`. Không dùng regex có thể backtracking. */
function stripTags(raw: string): string {
  // Chỉ hạ chữ ASCII: `toLowerCase()` thường có thể đổi độ dài chuỗi (ví dụ "İ"), làm lệch chỉ số.
  const lower = raw.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
  let out = "";
  let i = 0;
  const end = raw.length;
  while (i < end) {
    const lt = raw.indexOf("<", i);
    if (lt === -1) { out += raw.slice(i); break; }
    out += raw.slice(i, lt);
    const next = raw.charCodeAt(lt + 1);
    const isLetter = (next >= 65 && next <= 90) || (next >= 97 && next <= 122);
    const isClosing = next === 47 && /[A-Za-z]/.test(raw.charAt(lt + 2));
    if (raw.startsWith("<!--", lt)) {
      const close = raw.indexOf("-->", lt + 4);
      if (close === -1) break; // chú thích không đóng: bỏ hết phần sau
      i = close + 3;
      continue;
    }
    if (!isLetter && !isClosing && next !== 33 /* ! */ && next !== 63 /* ? */) {
      out += "<"; // "5 < 6", "<<<": không phải thẻ, giữ là chữ
      i = lt + 1;
      continue;
    }
    const gt = raw.indexOf(">", lt + 1);
    if (gt === -1) break; // thẻ không đóng: trình duyệt cũng nuốt tới hết, ta bỏ phần còn lại
    const nameStart = lt + (isClosing ? 2 : 1);
    let nameEnd = nameStart;
    while (nameEnd < gt && /[a-z0-9]/.test(lower.charAt(nameEnd))) nameEnd++;
    const name = lower.slice(nameStart, nameEnd);
    i = gt + 1;
    if (!isClosing && RAW_TEXT_TAGS.has(name)) {
      const close = lower.indexOf(`</${name}`, i);
      if (close === -1) break; // không thấy thẻ đóng: bỏ hết phần sau
      const closeGt = raw.indexOf(">", close);
      if (closeGt === -1) break;
      i = closeGt + 1;
    } else if (BLOCK_TAGS.has(name)) {
      // Thẻ đóng `li` không thêm gì: mục kế tiếp đã tự xuống dòng, để danh sách không bị cách dòng.
      if (name === "li") { if (!isClosing) out += "\n- "; } else out += "\n";
    }
  }
  return out;
}

/** HTML thành chữ nhiều dòng đã sạch, chưa cắt độ dài. */
function toText(html: string): string {
  if (typeof html !== "string") return "";
  const decoded = decodeEntities(stripTags(html.slice(0, AD_LIMITS.raw)));
  return decoded
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(/[\t\f\v]/g, " ")
    .replace(HIDDEN, (ch) => (ch === "\n" ? "\n" : ""))
    .normalize("NFC")
    .replace(MANY_MARKS, "$1")
    .replace(/[^\S\n]+/g, " ") // gồm cả nbsp
    .replace(/^ | $|(?<=\n) | (?=\n)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Cắt theo code point (không để nửa cặp thay thế); phần bị cắt thay bằng `…` và kết quả không vượt `max`. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text; // độ dài UTF-16 không bao giờ nhỏ hơn số code point
  const points = Array.from(text);
  if (points.length <= max) return text;
  return `${points.slice(0, Math.max(0, max - 1)).join("").trimEnd()}…`;
}

/** HTML thành chữ nhiều dòng. */
export function cleanText(html: string, max: number): string {
  return clip(toText(html), max);
}

/** Như `cleanText` nhưng một dòng: xuống dòng thành một khoảng trắng. */
export function cleanLine(html: string, max: number): string {
  return clip(toText(html).replace(/\s+/g, " ").trim(), max);
}

// ---------- Link ----------

/**
 * Link của tin chỉ được mở khi đúng https, đúng host của nguồn (không cổng, không user:pass) và ngắn.
 * Kiểm chuỗi THÔ trước: `new URL` tự sửa `\` thành `/`, xóa tab và xuống dòng, nên nếu chỉ nhìn kết quả thì không thấy
 * người gửi đã cố lách.
 */
export function isSafeAdUrl(source: SourceName, url: unknown): url is string {
  if (typeof url !== "string" || url.length > AD_LIMITS.url) return false;
  if (/[^\x21-\x7E]|\\/.test(url)) return false;
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.port !== "" || parsed.username !== "" || parsed.password !== "") return false;
  return (AD_HOSTS[source] ?? []).includes(parsed.hostname) || (source === "company" && PERSONIO.test(parsed.hostname));
}

// ---------- Kiểm khuôn ----------

const KEYS = ["id", "source", "title", "company", "location", "remote", "url", "posted", "tags", "text"];
const ID = /^(arbeitnow|adzuna|company):[A-Za-z0-9][\w.-]{0,119}$/; // không bắt đầu bằng dấu chấm ("..")
const POSTED = /^(\d{4})-(\d{2})-(\d{2})$/;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

export const HIDDEN_ONE = new RegExp(HIDDEN.source, "u");
export const MARKS_ONE = /\p{M}{4}/u;
const points = (text: string) => Array.from(text).length;

// Một chuỗi đã "sạch" là chuỗi mà `cleanLine`/`cleanText` có thể đã trả ra: không ký tự ẩn, ở dạng NFC, độ dài đúng.
// Không so sánh với kết quả làm sạch lần hai vì làm sạch không idempotent (`&amp;lt;` → `&lt;` → `<`).
const cleanLineOk = (value: unknown, min: number, max: number): value is string =>
  typeof value === "string" && value.length <= max * 2 && value === value.trim() && !HIDDEN_ONE.test(value) && !MARKS_ONE.test(value) &&
  value === value.normalize("NFC") && points(value) >= min && points(value) <= max;

const cleanTextOk = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length <= max * 2 && !HIDDEN_ONE.test(value.replace(/\n/g, "")) && !MARKS_ONE.test(value) &&
  value === value.normalize("NFC") && points(value) <= max;

const validDate = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  if (value === "") return true;
  const m = POSTED.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
};

/**
 * Kiểm khuôn nghiêm: trường lạ hay thiếu, kiểu sai, ký tự ẩn, quá cỡ, link xấu đều trả `null`. Trả một bản sao mới,
 * không bao giờ trả chính đối tượng nhận vào. Dùng ở worker (trước khi đệm) và ở máy (khi nhận trả lời), vì máy không
 * được tin worker làm sạch đúng.
 */
export function parseJobAd(value: unknown): JobAd | null {
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== KEYS.length || keys.some((key) => !KEYS.includes(key))) return null;
  const { id, source, title, company, location, remote, url, posted, tags, text } = value;
  if (!SOURCE_NAMES.includes(source as SourceName)) return null;
  if (typeof id !== "string" || !ID.test(id) || !id.startsWith(`${source}:`)) return null;
  if (!cleanLineOk(title, 1, AD_LIMITS.title) || !cleanLineOk(company, 0, AD_LIMITS.company) || !cleanLineOk(location, 0, AD_LIMITS.location)) return null;
  if (remote !== null && typeof remote !== "boolean") return null;
  if (!isSafeAdUrl(source as SourceName, url) || !validDate(posted)) return null;
  const href = new URL(url).href; // dạng chuẩn: host hạ chữ thường, bỏ "./" trong đường dẫn
  if (href.length > AD_LIMITS.url) return null;
  if (!Array.isArray(tags) || tags.length > AD_LIMITS.tags) return null;
  if (!tags.every((tag) => cleanLineOk(tag, 1, AD_LIMITS.tag))) return null;
  if (!cleanTextOk(text, AD_LIMITS.text)) return null;
  return { id, source: source as SourceName, title, company, location, remote, url: href, posted, tags: [...tags] as string[], text };
}

// ---------- Mô tả đầy đủ (để soạn hồ sơ) ----------

/** Bằng trần tin của một bản soạn (`MAX_AD_BYTES`), tính theo byte UTF-8. */
export const MAX_FULL_BYTES = 9_000;
const utf8Length = (text: string) => new TextEncoder().encode(text).length;

/** Cắt theo byte, không xẻ đôi ký tự; phần bị cắt thay bằng `…`. */
function clipBytes(text: string, max: number): string {
  if (utf8Length(text) <= max) return text;
  const out = new TextDecoder().decode(new TextEncoder().encode(text).subarray(0, max - 3), { stream: true });
  return `${out.trimEnd()}…`;
}

/** HTML thành mô tả đầy đủ đã sạch. */
export const cleanFull = (html: string): string => clipBytes(toText(html), MAX_FULL_BYTES);

/** Máy và worker kiểm lại mô tả đọc từ nơi không tin được. */
export function parseFullText(value: unknown): string | null {
  if (!cleanTextOk(value, MAX_FULL_BYTES) || value === "" || utf8Length(value) > MAX_FULL_BYTES) return null;
  return value;
}

/** Chữ điền sẵn vào màn dán tin. Không có mô tả đầy đủ thì dùng đoạn trích (nếu có). */
export function draftSeed(ad: { title: string; company: string; location: string; text: string }, full?: string): string {
  const head = [ad.title, [ad.company, ad.location].filter(Boolean).join(" · ")].filter(Boolean).join("\n");
  return clipBytes([head, full ?? ad.text].filter(Boolean).join("\n\n"), MAX_FULL_BYTES);
}
