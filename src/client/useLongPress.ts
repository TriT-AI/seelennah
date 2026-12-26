import { type MouseEvent, type PointerEvent, useEffect, useRef } from "react";

const HOLD_MS = 450;
const MOVE_PX = 10; // nhích quá mức này là đang cuộn

/** Thân bản nháp CV hay thư vẫn cần bôi đen từng đoạn, nên nhấn giữ ở đó là của iPhone. */
const bubbleAt = (target: EventTarget) => (target instanceof Element && !target.closest(".share__body") ? target.closest<HTMLElement>(".bubble") : null);

/** Nhấn giữ (hoặc bấm chuột phải) một bong bóng. Gắn vào khung chứa cả danh sách, khỏi phải gắn vào từng tin. */
export function useLongPress(onHold: (bubble: HTMLElement) => void) {
  const press = useRef({ timer: 0, x: 0, y: 0, fired: false });
  const cancel = () => clearTimeout(press.current.timer);
  useEffect(() => cancel, []);
  const fire = (bubble: HTMLElement) => {
    cancel();
    press.current.fired = true;
    onHold(bubble);
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      cancel(); // ngón thứ hai đặt xuống là đang phóng to
      press.current.fired = false;
      const bubble = e.isPrimary && e.button === 0 ? bubbleAt(e.target) : null;
      if (bubble) press.current = { x: e.clientX, y: e.clientY, fired: false, timer: window.setTimeout(() => fire(bubble), HOLD_MS) };
    },
    onPointerMove: (e: PointerEvent) => {
      if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > MOVE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel, // trình duyệt bắt đầu cuộn
    onContextMenu: (e: MouseEvent) => {
      const bubble = bubbleAt(e.target);
      if (!bubble) return;
      e.preventDefault();
      if (!press.current.fired) fire(bubble); // Android báo cả hai cách
    },
    // Nhấn giữ trúng link hay ảnh: nhả tay ra không được mở nó.
    onClickCapture: (e: MouseEvent) => {
      if (!press.current.fired || e.detail === 0) return; // detail 0 là phím Enter, không phải ngón tay
      press.current.fired = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
