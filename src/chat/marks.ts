// Thả tim, trả lời và thu hồi (docs/protocol.md, "Thả tim, trả lời, thu hồi"). Ba trường nằm trong bản mã của `msg`. Máy nhận coi
// chúng là dữ liệu KHÔNG đáng tin: sai khuôn một chỗ thì bỏ cả trường. Thuần logic, không đụng mạng hay giao diện.
import { isPlainObject } from "../jobs/frame";

export const REACTIONS: readonly string[] = ["❤️", "😂", "😮", "😢", "😡", "👍"];
/** Chỉ thu hồi được trong 24 giờ: không ai xóa được cả lịch sử chung. */
export const UNDO_MS = 86_400_000;

/** Trỏ tới một tin. Cần `from`, vì mã tin chỉ là duy nhất trong tin của từng người. Không mang chữ của tin gốc: chữ thì bịa được. */
export type Ref = { from: string; id: string };
/** `e` rỗng là bỏ biểu tượng. */
export type React = Ref & { e: string };
/** `n` là số thứ tự của tin bị thu hồi: bản mã mất rồi thì không còn chỗ nào khác để biết. */
export type Undo = { id: string; n: number };

const ID = /^[\w-]{8,64}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const shaped = (v: unknown, keys: number): v is Record<string, unknown> => isPlainObject(v) && Object.keys(v).length === keys;

export function parseRef(value: unknown, people: readonly string[]): Ref | null {
  if (!shaped(value, 2)) return null;
  const { from, id } = value;
  return people.includes(from as string) && isId(id) ? { from: from as string, id } : null;
}

export function parseReact(value: unknown, people: readonly string[]): React | null {
  if (!shaped(value, 3)) return null;
  const { e, ...rest } = value;
  const ref = parseRef(rest, people);
  return ref && (e === "" || REACTIONS.includes(e as string)) ? { ...ref, e: e as string } : null;
}

export function parseUndo(value: unknown): Undo | null {
  if (!shaped(value, 2)) return null;
  const { id, n } = value;
  return isId(id) && Number.isSafeInteger(n) && (n as number) > 0 ? { id, n: n as number } : null;
}

/** Chữ hiện trên máy cũ chưa biết `react`. */
export const reactText = (e: string): string => (e ? `Đã thả ${e}` : "Đã bỏ biểu tượng");

type Placed = { from: string; id: string; seq?: number; at: number };

/**
 * Lệnh thu hồi có hiệu lực với `target`, nếu có. Máy tự xét chứ không tin là server đã xét. Hai máy cùng dùng `seq` và `at` do
 * server ghi, nên luôn ra cùng kết quả. Lệnh chưa tới server thì chưa có hiệu lực: lúc đó người kia vẫn đọc được tin.
 */
export function undone(target: Placed, orders: readonly (Placed & { undo?: Undo })[]): Undo | null {
  if (target.seq === undefined) return null;
  const order = orders.find((o) => o.undo?.id === target.id && o.from === target.from && o.seq !== undefined && o.seq > target.seq! && o.at - target.at <= UNDO_MS);
  return order?.undo ?? null;
}

export type Reaction = { from: string; e: string; failed: boolean };

/** Biểu tượng đang có của từng tin, khóa là `from:id` của tin đó. Mỗi người tính lượt có số thứ tự lớn nhất. */
export function reactionsOf(list: readonly { from: string; n: number; state: string; react?: React }[]): Map<string, Reaction[]> {
  const latest = new Map<string, Map<string, { n: number; e: string; failed: boolean }>>();
  for (const { from, n, state, react } of list) {
    if (!react) continue;
    const key = `${react.from}:${react.id}`;
    const mine = latest.get(key) ?? new Map();
    if (n > (mine.get(from)?.n ?? 0)) mine.set(from, { n, e: react.e, failed: state === "failed" });
    latest.set(key, mine);
  }
  return new Map([...latest].map(([key, by]) => [key, [...by].map(([from, { e, failed }]) => ({ from, e, failed }))]));
}
