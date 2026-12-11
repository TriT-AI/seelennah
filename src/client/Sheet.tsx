import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "./Icon";

/** Bảng trượt lên từ cạnh dưới. Chạm ra ngoài hoặc bấm Đóng để tắt. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Bảng mở lúc đang nhấn giữ: ngón tay nhả ra không được tính là chạm ra ngoài.
  const pressedOutside = useRef(false);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (e.target === e.currentTarget && pressedOutside.current) onClose(); }}>
      <div className="stack">
        <div className="sheet__head">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Đóng" onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
