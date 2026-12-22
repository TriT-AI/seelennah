// Ba thứ người dùng chủ động gửi cho người ấy qua tin `msg`: bản nháp (`draft`), tin vui (`win`) và lời động viên (`cheer`).
// Định dạng nằm ở docs/protocol.md ("msg"). Máy nhận coi cả ba là dữ liệu KHÔNG đáng tin: mỗi hàm `parse*` kiểm khuôn nghiêm,
// sai một chỗ thì bỏ CẢ trường (không âm thầm lọc), và chữ chỉ được hiện bằng văn bản thuần.
// Thuần logic: không đụng DOM, mạng hay React.
import { type CvBody, type Draft } from "./draft";
import { cvDoc } from "./document";
import { cleanChars, HIDDEN, isPlainObject } from "./frame";
import { isDay, lengthOf, parseRun, runOf } from "../study/days";
import type { Tracker } from "./tracker";

export type DraftShare = { kind: "letter" | "cv"; role: string; body: string };
export type Win = { day: string; count: number; streak: number };
export type CheerKind = "tiepluc" | "tuhao" | "ancung" | "rieng";
export type Cheer = { kind: CheerKind; day: string };

/**
 * Trần độ dài một hộp (bản mã base64url) mà server nhận: `BOX = /^[\w-]{4,12000}$/` trong src/worker/RoomDO.ts. Đặt ở đây để
 * client không phải import code worker. HAI NƠI PHẢI KHỚP: đổi số này thì đổi cả `BOX` trong RoomDO.ts (test/unit/room.test.ts
 * đọc cả hai nơi và báo nếu lệch). Hộp vượt trần bị server từ chối, nên `sendText` (room.ts) đo hộp trước khi xếp hàng.
 */
export const MAX_BOX_LENGTH = 12_000;

/**
 * Trần của `body`, đo như JSON (`\n`, `"`, `\` tính hai byte), không đo UTF-8 thô. Đo thô thì 7.000 dấu xuống dòng thành
 * 14.000 byte trong bản mã và vượt `MAX_BOX_LENGTH`. Đo như JSON thì với `text` của `draftIntro` (tối đa khoảng 94 ký tự) và
 * `role` 80 emoji, hộp tối đa 10.635 ký tự (đo thật bằng `sealBox`).
 */
export const MAX_SHARE_BODY = 7_000;
export const MAX_SHARE_ROLE = 80;
export const MAX_WIN_COUNT = 99;
export const MAX_WIN_STREAK = 999;
/** Ngày của `win` và `cheer` không được cũ hơn số ngày này so với hôm nay của máy nhận (và không quá ngày mai). */
export const MAX_DAY_AGE = 7;

/** Câu chọn sẵn. Máy nhận dựng chữ từ `kind`, không tin `text` của máy kia. Xưng hô trung tính. */
export const CHEERS: Record<Exclude<CheerKind, "rieng">, string> = {
  tiepluc: "Cứ tiếp tục nhé, mình tin bạn 💪",
  tuhao: "Mình tự hào về bạn lắm 🌟",
  ancung: "Nghỉ một chút cũng được, có mình ở đây 🤗",
};

const CHEER_KINDS: readonly string[] = [...Object.keys(CHEERS), "rieng"];

const length = (text: string) => Array.from(text).length;
/** Cỡ như JSON, bỏ hai dấu nháy: cùng thước với `textBytes` của draft.ts (cỡ trong hộp). */
const jsonSize = (text: string) => new TextEncoder().encode(JSON.stringify(text)).length - 2;

/** Chuỗi không có ký tự vô hình nào (điều khiển, đảo chiều, rộng bằng không, FEFF...), trừ `\n` nếu cho phép. */
const visible = (text: string, newline: boolean): boolean =>
  text.replace(HIDDEN, (ch) => (newline && ch === "\n" ? "\n" : "")) === text;

const hasOnly = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

/** Ngày thật trong lịch, không quá ngày mai và không cũ hơn `MAX_DAY_AGE` ngày. `today` do máy mình dựng, nhưng vẫn kiểm để không ném lỗi. */
const validDay = (day: unknown, today: string): day is string =>
  isDay(day) && isDay(today) && parseRun({ from: day, to: day }, today) !== null
  && day >= new Date(Date.parse(today) - MAX_DAY_AGE * 86_400_000).toISOString().slice(0, 10);

const int = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

export function parseDraftShare(value: unknown): DraftShare | null {
  if (!isPlainObject(value) || !hasOnly(value, ["kind", "role", "body"])) return null;
  const { kind, role, body } = value;
  if (kind !== "letter" && kind !== "cv") return null;
  if (typeof role !== "string" || length(role) > MAX_SHARE_ROLE || !visible(role, false)) return null;
  if (typeof body !== "string" || body === "" || !visible(body, true) || jsonSize(body) > MAX_SHARE_BODY) return null;
  return { kind, role, body };
}

export function parseWin(value: unknown, today: string): Win | null {
  if (!isPlainObject(value) || !hasOnly(value, ["day", "count", "streak"])) return null;
  const { day, count, streak } = value;
  if (!validDay(day, today) || !int(count, 1, MAX_WIN_COUNT) || !int(streak, 1, MAX_WIN_STREAK)) return null;
  return { day, count, streak };
}

export function parseCheer(value: unknown, today: string): Cheer | null {
  if (!isPlainObject(value) || !hasOnly(value, ["kind", "day"])) return null;
  const { kind, day } = value;
  if (typeof kind !== "string" || !CHEER_KINDS.includes(kind) || !validDay(day, today)) return null;
  return { kind: kind as CheerKind, day };
}

// ---------- Phía gửi ----------

const tidyRole = (draft: Draft): string => Array.from(cleanChars(draft.role || draft.reading?.role || "").replace(/\s+/g, " ").trim()).slice(0, MAX_SHARE_ROLE).join("");

/** Thư: các đoạn, cách nhau một dòng trống. Không lời chào, không địa chỉ, không tên người gửi. */
function letterBody(draft: Draft): string {
  return (draft.letter?.paragraphs ?? []).map((p) => cleanChars(p.text).trim()).filter((p) => p !== "").join("\n\n");
}

/**
 * CV: dựng bằng `cvDoc` (cùng thứ tự và cách làm sạch như file xuất) nhưng với liên hệ RỖNG, và bỏ `name` và `contact` của kết quả.
 * Hàm này không nhận `Contact` thật, nên thông tin liên hệ không có đường nào đi vào.
 */
function cvBody(draft: Draft): string {
  if (!draft.cv) return "";
  const doc = cvDoc({ ...draft, cv: draft.cv as CvBody }, { name: "", street: "", city: "", email: "", phone: "" });
  const blocks: string[] = [];
  if (doc.headline) blocks.push(doc.headline);
  for (const section of doc.sections) {
    const rows = section.rows.map((row) => [`${row.dates}  ${row.title}`, row.org, ...row.lines].filter((l) => l !== "").join("\n"));
    blocks.push([section.heading, ...rows].join("\n"));
  }
  const skills = doc.skills.filter((s) => s.label !== "" || s.text !== "").map((s) => `${s.label}: ${s.text}`);
  if (skills.length > 0) blocks.push([doc.skillsHeading, ...skills].join("\n"));
  return blocks.join("\n\n");
}

/** Dựng thứ sẽ gửi. Quá trần thì báo `too_long` (không cắt âm thầm); chưa có thư hay CV thì `empty`. */
export function buildDraftShare(draft: Draft, kind: "letter" | "cv"): DraftShare | { error: "too_long" | "empty" } {
  const body = (kind === "letter" ? letterBody(draft) : cvBody(draft)).trim();
  if (body === "") return { error: "empty" };
  if (jsonSize(body) > MAX_SHARE_BODY) return { error: "too_long" };
  // Đi qua đúng bộ kiểm của máy nhận: thứ ta gửi đi phải là thứ ta sẽ chấp nhận.
  return parseDraftShare({ kind, role: tidyRole(draft), body }) ?? { error: "empty" };
}

/** Tin vui: chỉ số. `null` nếu hôm nay chưa nộp đơn nào. Không đọc tên công ty hay vị trí của mục nào. */
export function buildWin(tracker: Tracker, today: string): Win | null {
  if (!isDay(today)) return null;
  const applied = tracker.items.filter((item) => item.status === "applied");
  const count = applied.filter((item) => item.at === today).length;
  if (count === 0) return null;
  const streak = lengthOf(runOf(applied.map((item) => item.at), today));
  return { day: today, count: Math.min(count, MAX_WIN_COUNT), streak: Math.min(Math.max(streak, 1), MAX_WIN_STREAK) };
}

// ---------- Chữ hiển thị ----------

/**
 * Dựng từ trường có cấu trúc, không dùng `text` của máy kia. "Hôm nay" chỉ khi `win.day` đúng là `today` (ngày lịch của máy hiện
 * chữ); ngày khác thì nói ngày dd/mm.
 */
export function winText(win: Win, today: string): string {
  const when = win.day === today ? "Hôm nay" : `Ngày ${win.day.slice(8, 10)}/${win.day.slice(5, 7)}`;
  const orders = `${when} mình đã nộp ${win.count} đơn`;
  return win.streak > 1 ? `${orders}, ${win.streak} ngày liền chăm chỉ 🌱` : `${orders} 🌱`;
}

/**
 * Câu chọn sẵn: dựng từ `kind`, bỏ qua `custom`. `rieng`: dùng `custom`, nên người gọi phải làm gọn trước
 * (`cleanPhrase` sau `cleanChars`, xem room.ts); rỗng thì dùng câu dự phòng.
 */
export function cheerText(cheer: Cheer, custom: string): string {
  if (cheer.kind !== "rieng") return CHEERS[cheer.kind];
  return custom === "" ? "Đang nghĩ tới bạn 💗" : custom;
}
