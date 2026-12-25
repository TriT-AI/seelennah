// Ảnh và thẻ xem trước link trong tin `msg` (docs/protocol.md, "Ảnh" và "Xem trước link"). Máy nhận coi cả hai là dữ liệu KHÔNG
// đáng tin: sai khuôn một chỗ thì bỏ cả trường, tin vẫn hiện bằng `text`. Thuần logic, client và worker cùng dùng.
import { cleanChars, HIDDEN, isPlainObject } from "../jobs/frame";
import { isPublicHost } from "../net/publicHost";

/** `id` trỏ tới bản mã trên server; ảnh mở bằng khóa phòng, và phải do chính người gửi tin này gửi (nằm trong AAD). */
export type Photo = { id: string; w: number; h: number };
/** Không có URL trong thẻ: máy nhận tự lấy link đầu tiên trong `text`, nên thẻ không thể nói một đằng mà mở một nẻo. */
export type LinkCard = { title: string; desc?: string; site?: string; photo?: Photo };

/** Chữ hiện trên máy cũ chưa biết `photo`. */
export const PHOTO_TEXT = "📷 Ảnh";
export const PHOTO_ID = /^[\w-]{22}$/; // 16 byte base64url
export const MAX_SIDE = 4096;
/** Trần bản mã một ảnh, server cũng dùng. */
export const MAX_PHOTO_BYTES = 700_000;
export const LINK_MAX = { title: 120, desc: 180, site: 40 } as const;
const MAX_URL = 2_048;

const side = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 1 && v <= MAX_SIDE;

export function parsePhoto(value: unknown): Photo | null {
  if (!isPlainObject(value) || Object.keys(value).length !== 3) return null;
  const { id, w, h } = value;
  return typeof id === "string" && PHOTO_ID.test(id) && side(w) && side(h) ? { id, w, h } : null;
}

const line = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim() !== "" && [...v].length <= max && v.replace(HIDDEN, "") === v;

export function parseLinkCard(value: unknown): LinkCard | null {
  if (!isPlainObject(value) || Object.keys(value).some((key) => !["title", "desc", "site", "photo"].includes(key))) return null;
  const { title, desc, site } = value;
  if (!line(title, LINK_MAX.title)) return null;
  if (desc !== undefined && !line(desc, LINK_MAX.desc)) return null;
  if (site !== undefined && !line(site, LINK_MAX.site)) return null;
  const photo = value.photo === undefined ? undefined : parsePhoto(value.photo);
  if (photo === null) return null;
  return { title, ...(desc !== undefined && { desc }), ...(site !== undefined && { site }), ...(photo && { photo }) };
}

/** Một dòng gọn từ chữ của trang lạ: bỏ ký tự vô hình (kể cả ký tự đảo chiều), gộp khoảng trắng, cắt theo ký tự. */
export function tidyLine(text: string, max: number): string {
  const chars = [...cleanChars(text.replace(/\s+/g, " ")).trim()];
  return chars.length <= max ? chars.join("") : `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

/** Server được phép mở URL này không. Client dùng cùng hàm để khỏi hỏi vô ích; server LUÔN kiểm lại, ở mọi lần chuyển hướng. */
export function isPreviewUrl(value: unknown, ownHost: string): value is string {
  if (typeof value !== "string" || value.length > MAX_URL || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.port === "" && url.username === "" && url.password === "" && isPublicHost(url.hostname, ownHost);
}

export type Piece = { text: string; href?: string };
const LINK = /https?:\/\/[^\s<>"'`“”‘’]+/giu;
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Bỏ dấu câu dính ở cuối: "(xem https://a.vn/x)." chỉ lấy "https://a.vn/x", nhưng "…/Ha_(phim)" giữ ngoặc. */
function trimTail(raw: string): string {
  const count = (ch: string) => raw.split(ch).length - 1;
  const extra: Record<string, number> = {};
  for (const [close, open] of Object.entries(PAIRS)) extra[close] = count(close) - count(open);
  let end = raw.length;
  for (; end > 0; end--) {
    const ch = raw[end - 1]!;
    if (".,!?;:…".includes(ch)) continue;
    if (!(extra[ch]! > 0)) break;
    extra[ch]!--;
  }
  return raw.slice(0, end);
}

/** Tách tin thành chữ thường và link bấm được. Chỉ http(s), nên `javascript:` hay `data:` không bao giờ thành link. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    const raw = trimTail(match[0]);
    if (!URL.canParse(raw)) continue;
    const url = new URL(raw);
    // "https://google.com@evil.vn" trông như Google mà mở evil.vn: để nguyên là chữ.
    if (url.username !== "" || url.password !== "") continue;
    if (match.index > at) out.push({ text: text.slice(at, match.index) });
    out.push({ text: raw, href: url.href });
    at = match.index + raw.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** Link đầu tiên trong tin mà xem trước được, bỏ phần sau `#` (có khi chứa bí mật, và server không cần). */
export function previewLink(text: string, ownHost: string): string | null {
  const first = pieces(text).find((piece) => piece.href !== undefined)?.href;
  if (!isPreviewUrl(first, ownHost)) return null;
  const url = new URL(first);
  url.hash = "";
  return url.href;
}

/** Tên miền thật để hiện trên thẻ. Tên miền có dấu hiện dạng `xn--…`, để "аpple.com" (chữ а Nga) không giả được. */
export const hostOf = (href: string) => new URL(href).hostname.replace(/^www\./, "");

const YOUTUBE_ID = /^[\w-]{11}$/;
/** Mã video của mọi dạng link YouTube, hoặc null. */
export function youtubeId(value: string): string | null {
  const url = new URL(value), host = url.hostname.replace(/^(www|m|music)\./, "");
  const [, first = "", second = ""] = url.pathname.split("/");
  const id = host === "youtu.be" ? first
    : host !== "youtube.com" ? ""
    : first === "watch" ? url.searchParams.get("v") ?? ""
    : ["shorts", "live", "embed"].includes(first) ? second : "";
  return YOUTUBE_ID.test(id) ? id : null;
}

/** Cỡ ảnh JPEG đọc từ đầu tệp, KHÔNG giải nén: chặn ảnh bé mà bung ra hàng tỉ điểm. Không phải JPEG thì null. */
export function jpegSize(b: Uint8Array): { w: number; h: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let at = 2; at + 9 < b.length;) {
    if (b[at] !== 0xff) return null;
    const marker = b[at + 1]!;
    if (marker === 0xff) { at++; continue; }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: (b[at + 5]! << 8) | b[at + 6]!, w: (b[at + 7]! << 8) | b[at + 8]! };
    }
    const length = (b[at + 2]! << 8) | b[at + 3]!;
    if (length < 2 || marker === 0xda || marker === 0xd9) return null;
    at += 2 + length;
  }
  return null;
}
