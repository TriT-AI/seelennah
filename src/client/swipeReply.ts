import { type RefObject, useEffect, useRef } from "react";
import { EDGE_PX, follow, swallowClick } from "./edgeBack";

/**
 * Kéo ngang một tin để trả lời, như WhatsApp (sang phải) và Telegram (sang trái): nhận cả hai chiều, quen app nào cũng dùng được.
 * Sát mép trái thì nhường cho cử chỉ quay lại của Safari.
 */
export const ARM_PX = 56; // kéo tới đây thì thả tay ra là trả lời
export const MAX_PULL = 72;
const SETTLE_MS = 180;

type At = { x: number; y: number };

export const startsReply = (from: At, x: number, y: number) => follow({ x: 0, y: from.y }, Math.abs(x - from.x), y);

/** Kéo đủ xa, hoặc hất nhanh. `travel` tính theo chiều đã kéo lúc đầu: đổi ý kéo ngược về thì nhỏ lại. */
export const replies = (travel: number, ms: number): boolean => travel >= ARM_PX || (travel > 30 && travel / Math.max(ms, 1) > 0.5);

/** Tin đi bao xa khi ngón tay đi `travel`: lúc đầu bám sát, rồi nặng dần. */
export const pulled = (travel: number): number => MAX_PULL * (1 - Math.exp(-travel / MAX_PULL));

type Drag = At & { t: number; id: number; row: HTMLElement; side: 1 | -1 | 0 };

/**
 * `list`: khung chứa các hàng `[data-key]`. `arrow`: mũi tên hiện ở chỗ tin vừa rời. Vị trí ghi thẳng vào DOM, không qua React:
 * mỗi cú nhích mà vẽ lại cả danh sách thì tin không theo kịp ngón tay.
 */
export function useSwipeReply(list: RefObject<HTMLElement | null>, arrow: RefObject<HTMLElement | null>, onReply: (key: string) => void, can: (key: string) => boolean) {
  const latest = useRef({ onReply, can });
  latest.current = { onReply, can };

  useEffect(() => {
    const box = list.current!, mark = arrow.current!;
    let drag: Drag | null = null;

    const place = ({ row, side }: Drag, travel: number) => {
      row.style.setProperty("--pull", `${side * pulled(travel)}px`);
      mark.style.setProperty("--shown", String(Math.min(1, travel / ARM_PX)));
      mark.toggleAttribute("data-armed", travel >= ARM_PX);
    };
    const begin = (at: Drag) => {
      at.row.dataset.pull = "";
      const bubble = at.row.querySelector(".bubble")!.getBoundingClientRect(), frame = box.getBoundingClientRect();
      const middle = (Math.max(bubble.top, frame.top) + Math.min(bubble.bottom, frame.bottom)) / 2; // tin dài thì lấy giữa phần đang thấy
      mark.style.setProperty("--at", `${middle - frame.top}px`);
      mark.dataset.side = at.side > 0 ? "left" : "right";
    };
    const release = (at: Drag) => {
      place(at, 0);
      at.row.dataset.pull = "back";
      // Không chờ transitionend: người tắt hiệu ứng chuyển động thì sự kiện đó không bao giờ tới.
      window.setTimeout(() => { if (drag?.row !== at.row) delete at.row.dataset.pull; }, SETTLE_MS);
    };

    const down = (e: PointerEvent) => {
      if (drag) { // ngón thứ hai đặt xuống là đang phóng to
        if (drag.side) release(drag);
        drag = null;
        return;
      }
      const row = e.target instanceof Element ? e.target.closest(".bubble")?.closest<HTMLElement>("[data-key]") : null;
      // Chuột kéo là để bôi đen chữ.
      if (!row || e.pointerType === "mouse" || !e.isPrimary || e.clientX <= EDGE_PX || !latest.current.can(row.dataset.key!)) return;
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId, row, side: 0 };
    };
    const move = (e: PointerEvent) => {
      const at = drag;
      if (!at || e.pointerId !== at.id) return;
      if (!at.side) {
        const next = startsReply(at, e.clientX, e.clientY);
        // Nhấn giữ đã mở bảng, hay đang bôi đen trong bản nháp: cử chỉ này không phải để trả lời.
        if (next === "drop" || document.querySelector("dialog[open]") || !document.getSelection()?.isCollapsed) drag = null;
        if (next !== "track" || !drag) return;
        at.side = e.clientX > at.x ? 1 : -1;
        begin(at);
      }
      place(at, Math.max(0, (e.clientX - at.x) * at.side));
    };
    const up = (e: PointerEvent) => {
      const at = drag;
      if (!at || e.pointerId !== at.id) return;
      drag = null;
      // Chỉ chạm (không kéo) vào tin vừa thả: hàm hẹn giờ của `release` đã nhường cho cú chạm này nên cờ còn lại.
      if (!at.side) return void delete at.row.dataset.pull;
      swallowClick(); // nhả tay trên ảnh hay link thì đừng mở nó
      release(at);
      // Gọi ngay trong sự kiện này: iPhone chỉ mở bàn phím khi ô soạn được chọn trong lúc người dùng chạm.
      if (e.type === "pointerup" && replies((e.clientX - at.x) * at.side, e.timeStamp - at.t)) latest.current.onReply(at.row.dataset.key!);
    };

    box.addEventListener("pointerdown", down, { passive: true });
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      box.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [list, arrow]);
}
