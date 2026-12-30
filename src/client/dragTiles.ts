import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef, useState } from "react";
import { EDGE_PX, swallowClick } from "./edgeBack";

const MOVE_PX = 8; // đi chưa tới chừng này thì vẫn là một cú chạm
const SLACK_PX = 12; // thả lệch khung một chút vẫn tính là vào câu
const UNDER_PX = 8; // hụt xuống dưới hàng cuối chừng này thì vẫn là hàng đó

export type Box = { left: number; right: number; top: number; bottom: number };

/**
 * Thả ở (x, y) thì chen vào vị trí nào của câu. `tiles`: các miếng đang nằm trong câu, trừ miếng đang kéo. null: ngoài khung.
 * Câu có thể xuống hàng, nên tìm hàng gần ngón tay nhất trước, rồi mới so theo chiều ngang.
 */
export function dropAt(line: Box, tiles: Box[], x: number, y: number): number | null {
  if (x < line.left - SLACK_PX || x > line.right + SLACK_PX || y < line.top - SLACK_PX || y > line.bottom + SLACK_PX) return null;
  // Khung luôn chừa sẵn hai hàng. Thả vào hàng còn trống là muốn thêm vào cuối, không phải chen lên đầu.
  if (tiles.length > 0 && y > Math.max(...tiles.map((tile) => tile.bottom)) + UNDER_PX) return tiles.length;
  const away = (tile: Box) => Math.abs((tile.top + tile.bottom) / 2 - y);
  const near = tiles.reduce<Box | null>((best, tile) => (!best || away(tile) < away(best) ? tile : best), null);
  if (!near) return 0;
  const sameRow = (tile: Box) => tile.top < near.bottom && tile.bottom > near.top;
  const from = tiles.findIndex(sameRow);
  return from + tiles.filter((tile) => sameRow(tile) && (tile.left + tile.right) / 2 < x).length;
}

/** Câu sau khi đặt miếng `tile` vào vị trí `at`, tính theo câu đã bỏ miếng đó ra. null: bỏ khỏi câu. */
export function put(placed: number[], tile: number, at: number | null): number[] {
  const rest = placed.filter((other) => other !== tile);
  return at === null ? rest : [...rest.slice(0, at), tile, ...rest.slice(at)];
}

type Options = { enabled: boolean; line: RefObject<HTMLElement | null>; onDrop: (tile: number, at: number | null) => void };
type Drag = { tile: number; at: number | null };

/**
 * Kéo miếng bằng ngón tay hay chuột. Miếng chạy theo ngón tay bằng `transform`, bố cục không đổi tới khi thả.
 * Chạm mà không kéo thì không làm gì: nút tự nhận cú bấm, nên bàn phím và VoiceOver vẫn dùng được.
 * Các miếng trong câu phải có `data-tile`.
 */
export function useTileDrag({ enabled, line, onDrop }: Options) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const latest = useRef(onDrop);
  latest.current = onDrop;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  // Ngón khác vừa bấm Kiểm tra: miếng đang giữ về chỗ, thả sau đó không đổi câu đã chấm nữa.
  useEffect(() => { if (!enabled) stop.current?.(); }, [enabled]);

  const onPointerDown = (tile: number) => (e: ReactPointerEvent<HTMLElement>) => {
    // Sát mép trái là cú vuốt quay lại (edgeBack), không phải nhấc miếng.
    if (!enabled || !e.isPrimary || e.button !== 0 || e.clientX <= EDGE_PX) return;
    stop.current?.(); // một ngón chính mới chạm xuống nghĩa là ngón trước đã nhả, dù máy không báo
    const el = e.currentTarget, id = e.pointerId, x = e.clientX, y = e.clientY;
    let moved = false;
    const where = (event: PointerEvent) => {
      const box = line.current;
      if (!box) return null;
      const others = [...box.querySelectorAll("[data-tile]")].filter((other) => other !== el);
      return dropAt(box.getBoundingClientRect(), others.map((other) => other.getBoundingClientRect()), event.clientX, event.clientY);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== id) return;
      const dx = event.clientX - x, dy = event.clientY - y;
      if (!moved && Math.hypot(dx, dy) < MOVE_PX) return;
      if (!moved) {
        moved = true;
        el.style.transition = "none"; // bám sát ngón tay
        try { el.setPointerCapture(id); } catch { /* ngón tay vừa nhả: cú nhả tới ngay sau đây */ }
      }
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      const at = where(event);
      setDrag((old) => (old?.tile === tile && old.at === at ? old : { tile, at }));
    };
    /** `landed`: đã có chỗ mới, nên về 0 ngay; còn trượt thì nó trượt từ một chỗ không liên quan. Bị ngắt thì trượt về chỗ cũ. */
    const end = (landed = false) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      stop.current = null;
      if (!landed) el.style.transition = "";
      el.style.transform = "";
      if (landed) {
        void el.offsetWidth; // buộc trình duyệt nhận transform mới trước khi bật lại chuyển động
        el.style.transition = "";
      }
      setDrag(null);
    };
    const up = (event: PointerEvent) => {
      if (event.pointerId !== id) return;
      const at = moved && event.type === "pointerup" ? where(event) : undefined;
      end(at !== undefined);
      if (at === undefined) return; // chỉ chạm, hoặc bị máy ngắt: miếng ở yên chỗ cũ
      swallowClick();
      latest.current(tile, at);
    };
    stop.current = () => end();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  return { onPointerDown, drag };
}
