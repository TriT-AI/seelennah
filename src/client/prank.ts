import { isPlainObject } from "../jobs/frame";

/** Cú quậy màn hình. Định dạng ở docs/protocol.md ("prank"). Thuần logic: không đụng React hay mạng. */
export type PrankKind = "meo" | "ca" | "hon" | "muoi";
export type Level = 1 | 2 | 3;
/** `back`: trả đũa, mạnh gấp đôi. `fire`: gửi từ màn Học, kèm lời rủ giữ lửa. */
export type Prank = { kind: PrankKind; level: Level; back: boolean; fire: boolean };

// ---------- Chữ: tiếng lóng mau cũ, đổi ở đây ----------
export const REVENGE = "Chan đê!";
export const LEVELS: Record<Level, string> = { 1: "Búng nhẹ", 2: "Quậy tưng", 3: "Đại náo" };
/** `counts`: số vết bẩn theo mức. Nằm ở máy nhận, không lấy từ tin, nên máy kia không đòi được một triệu con mèo. */
export const PRANKS: Record<PrankKind, { name: string; line: string; todo: string; counts: Record<Level, number> }> = {
  meo: { name: "Mèo", line: "Thả mèo 😼", todo: "Chùi sạch dấu chân mèo", counts: { 1: 5, 2: 9, 3: 13 } },
  ca: { name: "Cà chua", line: "Ném cà chua 🍅", todo: "Chùi sạch cà chua", counts: { 1: 2, 2: 5, 3: 8 } },
  hon: { name: "Nụ hôn", line: "Hôn dính son 💋", todo: "Chùi hết dấu son", counts: { 1: 3, 2: 7, 3: 12 } },
  muoi: { name: "Muỗi", line: "Thả muỗi 🦟", todo: "Chạm để đập hết muỗi", counts: { 1: 2, 2: 4, 3: 7 } },
};
const FIRE = "🔥 Giữ lửa với mình nha!";

export const stainCount = ({ kind, level, back }: Pick<Prank, "kind" | "level" | "back">): number => PRANKS[kind].counts[level] * (back ? 2 : 1);

export const prankText = (p: Prank): string =>
  [p.fire && FIRE, p.back && REVENGE, `${PRANKS[p.kind].line} ${LEVELS[p.level]}`].filter(Boolean).join(" ");

/** Dữ liệu từ máy người kia: đúng bốn khóa, đúng kiểu, không thì bỏ cả. */
export function parsePrank(value: unknown): Prank | null {
  if (!isPlainObject(value) || Object.keys(value).length !== 4) return null;
  const { kind, level, back, fire } = value;
  if (typeof kind !== "string" || !Object.hasOwn(PRANKS, kind)) return null;
  if (level !== 1 && level !== 2 && level !== 3) return null;
  if (typeof back !== "boolean" || typeof fire !== "boolean") return null;
  return { kind: kind as PrankKind, level, back, fire };
}

// ---------- Khi nào thì bày ra ----------
export const FRESH_MS = 24 * 3_600_000;

type Item = { seq?: number; from: string; at: number; prank?: Prank };

/** Chỉ cú mới nhất của người ấy, chưa bày, chưa quá một ngày. Dồn 50 cú lúc vắng mặt thì vẫn chỉ phải dọn một lần. */
export function nextPrank(messages: readonly Item[], partnerId: string, seen: number, now: number): { seq: number; prank: Prank } | null {
  const last = messages.findLast((m) => m.from === partnerId && m.prank && m.seq !== undefined);
  return last && last.seq! > seen && now - last.at <= FRESH_MS ? { seq: last.seq!, prank: last.prank! } : null;
}

const seenKey = (roomId: string) => `prank-seen:${roomId}`;
/** `null`: máy này chưa từng mở phòng (máy mới khôi phục), nên không biết cú nào đã bày ở máy cũ. */
export const seenPrank = (roomId: string): number | null => { const saved = localStorage.getItem(seenKey(roomId)); return saved === null ? null : Number(saved) || 0; };
export const savePrankSeen = (roomId: string, seq: number) => localStorage.setItem(seenKey(roomId), String(seq));

const OFF = "prank";
export const pranksOn = (): boolean => localStorage.getItem(OFF) !== "off";
export const setPranks = (on: boolean) => localStorage.setItem(OFF, on ? "on" : "off");
