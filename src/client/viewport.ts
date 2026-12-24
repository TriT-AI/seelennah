// iPhone không tự thu nhỏ trang khi bàn phím hiện, nên tự đo chiều cao còn lại.
// Không so với innerHeight: app trên màn hình chính có thể thu cả innerHeight theo bàn phím.

export type Viewport = { height: number; scale: number; innerHeight: number; innerWidth: number };
/** Nhớ giữa các lần đo: chiều cao lớn nhất từng thấy ở bề ngang này. */
export type Seen = { tallest: number; width: number };

const KEYBOARD_PX = 120; // thấp đi ít hơn thế là lời nhắc hay thanh công cụ, không phải bàn phím

/** Chiều cao cho app, và bàn phím có đang mở. Null: đang phóng to bằng hai ngón, đừng đụng vào. */
export function measure(view: Viewport, seen: Seen): { height: number; keyboard: boolean; next: Seen } | null {
  if (view.scale > 1.01) return null;
  const tallest = Math.max(view.innerWidth === seen.width ? seen.tallest : 0, view.height, view.innerHeight); // đổi bề ngang: vừa xoay máy
  return { height: view.height, keyboard: tallest - view.height > KEYBOARD_PX, next: { tallest, width: view.innerWidth } };
}

const typing = (el: Element | null): el is HTMLElement => el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/** Giữ app vừa đúng phần màn hình bàn phím chừa lại. */
export function watchViewport() {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  let seen: Seen = { tallest: 0, width: 0 };
  let frame = 0;
  let shown: Element | null = null; // ô đã được cuộn cho thấy trong lần mở bàn phím này
  let height = 0;

  const fit = () => {
    frame = 0;
    const found = measure({ height: view.height, scale: view.scale, innerHeight: window.innerHeight, innerWidth: window.innerWidth }, seen);
    if (!found) return;
    seen = found.next;
    const resized = found.height !== height;
    const shrunk = found.height < height;
    height = found.height;
    root.style.setProperty("--height", `${height}px`);
    root.classList.toggle("keyboard", found.keyboard);
    // iPhone đẩy cả trang lên để lộ ô đang gõ. Kéo về khi app đã thu lại cho vừa (cùng lúc thu, hoặc bàn phím đã mở hẳn mà trang vẫn trôi).
    // Kéo về sớm hơn, lúc bàn phím mới trượt lên mà app chưa thu, thì ô nhập bị che một nhịp.
    if ((resized || found.keyboard) && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);
    // Ô nhập nằm thấp trong một trang dài thì có thể vẫn bị bàn phím che: cuộn trong trang cho tới khi thấy.
    // Làm lại khi chuyển sang ô khác hoặc bàn phím cao thêm (mỗi loại ô một bàn phím). Không làm mỗi lần đo, để người dùng còn tự cuộn được.
    const focused = document.activeElement;
    if (found.keyboard && (focused !== shown || shrunk) && typing(focused) && !focused.closest(".composer")) {
      focused.scrollIntoView({ block: "nearest" });
      window.scrollTo(0, 0);
    }
    shown = found.keyboard ? focused : null;
  };
  // Gộp vào một khung hình: iPhone bắn resize và scroll liên tục trong lúc bàn phím trượt lên.
  const soon = () => { frame ||= requestAnimationFrame(fit); };
  view.addEventListener("resize", soon);
  view.addEventListener("scroll", soon);
  window.addEventListener("scroll", soon);
  document.addEventListener("focusin", soon);
  fit();
}
