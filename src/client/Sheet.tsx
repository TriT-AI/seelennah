import { type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

const CLOSE_MS = 200; // bằng hiệu ứng .sheet--closing

/** Bảng trượt lên từ cạnh dưới. Chạm ra ngoài hoặc bấm Đóng để tắt: bảng trượt xuống rồi mới gỡ. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Bảng mở lúc đang nhấn giữ: ngón tay nhả ra không được tính là chạm ra ngoài.
  const pressedOutside = useRef(false);
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  latest.current = onClose;
  const timer = useRef(0);

  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    // showModal tự focus nút Đóng và iOS viền nó như đang được chọn. Đưa focus về bảng: VoiceOver vẫn đọc tên bảng, Tab vẫn tới nút.
    dialog.focus();
    return () => {
      clearTimeout(timer.current);
      dialog.close();
    };
  }, []);

  // Hẹn giờ thay vì chờ animationend: người tắt hiệu ứng chuyển động thì sự kiện đó không tới.
  const close = () => {
    if (closing) return;
    setClosing(true);
    timer.current = window.setTimeout(() => latest.current(), CLOSE_MS);
  };
  return (
    <dialog ref={ref} tabIndex={-1} className={closing ? "sheet sheet--closing" : "sheet"} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }}
      onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && pressedOutside.current) close(); }}>
      <div className="stack">
        <div className="sheet__head">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Đóng" onClick={close}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
