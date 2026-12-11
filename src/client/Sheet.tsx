import { type ReactNode, useEffect, useRef } from "react";

/** Bảng trượt lên từ cạnh dưới. Chạm ra ngoài hoặc bấm Đóng để tắt. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="stack">
        <h2>{title}</h2>
        {children}
        <button type="button" className="plain" onClick={onClose}>Đóng</button>
      </div>
    </dialog>
  );
}
