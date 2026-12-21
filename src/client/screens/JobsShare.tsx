import { useRef, useState } from "react";
import { shareFailText } from "../companion";
import { Header } from "./Welcome";

type Props = {
  title: string;
  /** Lời giải thích đứng trên nội dung: người ấy sẽ thấy gì, và điều gì không được gửi. */
  warning: string;
  /** Nhãn của thứ sẽ gửi (ví dụ loại bản nháp và vị trí). Cũng là chữ sẽ đi. */
  label?: string;
  /** Nguyên chữ sẽ gửi, hiện bằng văn bản thuần. */
  preview: string;
  onSend: () => Promise<void>;
  onClose: () => void;
};

/**
 * Màn xác nhận trước khi gửi cho người ấy. Không có đường gửi nào khác: chỉ nút "Gửi" gọi `onSend`.
 * Chữ hiện ở đây là CHÍNH chuỗi sẽ đi (người gọi truyền đúng `body` hay `winText`), không phải bản tóm tắt.
 */
export function JobsShare({ title, warning, label, preview, onSend, onClose }: Props) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const once = useRef(false); // chặn bấm đúp: mỗi lần bấm là một tin
  const send = async () => {
    if (once.current) return;
    once.current = true;
    setState("sending");
    setError(null);
    try {
      await onSend();
      setState("sent");
    } catch (e) {
      once.current = false;
      setState("idle");
      setError(shareFailText(e));
    }
  };
  return (
    <main className="page jobs">
      <Header title={title} onBack={onClose} />
      <div className="stack">
        {state === "sent" ? (
          <>
            <p className="note" role="status">Đã gửi ✓</p>
            <button type="button" onClick={onClose}>Xong</button>
          </>
        ) : (
          <>
            <p className="warning">{warning}</p>
            <section className="card" aria-label="Nội dung sẽ gửi">
              {label && <p className="jobs__text"><strong data-testid="share-label">{label}</strong></p>}
              <p className="jobs__text jobs__share" data-testid="share-preview">{preview}</p>
            </section>
            {error && <p className="error" role="alert">{error}</p>}
            <button type="button" disabled={state === "sending"} onClick={() => void send()}>{state === "sending" ? "Đang gửi…" : "Gửi"}</button>
            <button type="button" className="plain" disabled={state === "sending"} onClick={onClose}>Không gửi</button>
          </>
        )}
      </div>
    </main>
  );
}
