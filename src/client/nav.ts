import { flushSync } from "react-dom";

/**
 * Đổi màn có chuyển động như app iPhone. Vào màn mới (push): màn mới trượt vào từ phải, màn cũ lùi nhẹ sang trái.
 * Quay lại (pop): ngược lại. Trình duyệt chụp màn cũ, React vẽ màn mới, rồi CSS (`::view-transition-*` trong styles.css)
 * trượt hai ảnh chụp. Không cần thư viện, và màn mới đã vẽ xong thật nên bấm được ngay khi chuyển động kết thúc.
 *
 * Trình duyệt chưa có View Transitions, hoặc người dùng bật Giảm chuyển động, thì đổi ngay.
 * Vuốt từ mép trái (edgeBack.ts) không đi qua đây: ngón tay đã kéo màn ra rồi, trượt thêm lần nữa là thừa.
 */
type Way = "push" | "pop";

function go(way: Way, update: () => void) {
  const root = document.documentElement;
  if (typeof document.startViewTransition !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }
  root.dataset.nav = way;
  const transition = document.startViewTransition(() => flushSync(update));
  const clear = () => { if (root.dataset.nav === way) delete root.dataset.nav; };
  transition.finished.then(clear, clear);
}

/** Mở một màn sâu hơn (Cài đặt, Học, một bước tiếp theo). */
export const push = (update: () => void) => go("push", update);
/** Quay về màn trước. */
export const pop = (update: () => void) => go("pop", update);
