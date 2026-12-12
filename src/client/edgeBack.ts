import { type RefObject, useEffect, useRef } from "react";
import { flushSync } from "react-dom";

/**
 * Vuốt từ mép trái để quay lại, như app iPhone. App đổi màn bằng state chứ không bằng lịch sử trình duyệt,
 * nên iPhone không có trang nào để lùi về: phải tự làm.
 */

export const EDGE_PX = 24; // cú chạm bắt đầu trong khoảng này mới tính là từ mép
const DECIDE_PX = 10; // đi được bấy nhiêu thì biết là vuốt ngang hay đang cuộn
const SETTLE_MS = 180;
const CLICK_MS = 100;

type At = { x: number; y: number };

/** Ngón tay đi tới (x, y): chờ thêm, bám theo, hay bỏ (đang cuộn dọc, hoặc vuốt về phía mép). */
export function follow(from: At, x: number, y: number): "wait" | "track" | "drop" {
  const dx = x - from.x, dy = Math.abs(y - from.y);
  if (dx < -DECIDE_PX || (dy > DECIDE_PX && dy >= dx)) return "drop";
  if (dx > DECIDE_PX && dx > dy * 2) return "track";
  return "wait";
}

/** Thả tay ra thì có quay lại không: kéo quá một phần ba màn hình, hoặc hất nhanh. */
export function goesBack(dx: number, ms: number, width: number): boolean {
  return dx > width / 3 || (dx > 40 && dx / Math.max(ms, 1) > 0.5);
}

type Drag = At & { t: number; id: number; tracking: boolean; page: HTMLElement };

/** Gắn vào phần đầu màn hình có nút quay lại. Cả màn (`.page` chứa nó) trượt theo ngón tay. */
export function useEdgeBack(anchor: RefObject<Element | null>, onBack: (() => void) | undefined) {
  const latest = useRef(onBack);
  latest.current = onBack;
  const enabled = onBack !== undefined;

  useEffect(() => {
    if (!enabled) return;
    let drag: Drag | null = null;

    const place = (page: HTMLElement, dx: number, animate: boolean) => {
      page.style.transition = animate ? `transform ${SETTLE_MS}ms ease-out` : "none";
      page.style.transform = dx > 0 ? `translateX(${dx}px)` : "";
    };
    // Ngón tay nhả ra trên một nút thì đừng bấm luôn nút đó.
    const swallowClick = () => {
      const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", stop, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", stop, { capture: true }), CLICK_MS);
    };

    const down = (e: PointerEvent) => {
      const page = anchor.current?.closest<HTMLElement>(".page");
      // Chuột kéo là để bôi đen chữ. Đang mở bảng trượt thì cử chỉ thuộc về bảng.
      if (!page || e.pointerType === "mouse" || !e.isPrimary || e.clientX > EDGE_PX) return;
      if (!page.contains(e.target as Node) || document.querySelector("dialog[open]")) return;
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, tracking: false, page };
    };
    const move = (e: PointerEvent) => {
      const at = drag;
      if (!at || e.pointerId !== at.id) return;
      if (!at.tracking) {
        const next = follow(at, e.clientX, e.clientY);
        if (next === "drop") drag = null;
        if (next !== "track") return;
        at.tracking = true;
      }
      place(at.page, e.clientX - at.x, false);
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { page, tracking, x, t } = drag;
      drag = null;
      if (!tracking) return;
      swallowClick();
      if (e.type === "pointerup" && goesBack(e.clientX - x, e.timeStamp - t, window.innerWidth)) {
        place(page, window.innerWidth, true);
        // Không chờ transitionend: người tắt hiệu ứng chuyển động thì sự kiện đó không bao giờ tới.
        window.setTimeout(() => {
          flushSync(() => latest.current?.()); // vẽ xong màn trước rồi mới trả chỗ, để không lóe lại màn vừa rời
          place(page, 0, false);
        }, SETTLE_MS);
      } else {
        place(page, 0, true);
      }
    };

    const options = { capture: true, passive: true };
    window.addEventListener("pointerdown", down, options);
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", up, options);
    window.addEventListener("pointercancel", up, options);
    return () => {
      window.removeEventListener("pointerdown", down, options);
      window.removeEventListener("pointermove", move, options);
      window.removeEventListener("pointerup", up, options);
      window.removeEventListener("pointercancel", up, options);
      if (drag) place(drag.page, 0, false);
    };
  }, [anchor, enabled]);
}
