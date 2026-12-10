import { useEffect, useState } from "react";
import { enablePush, pushSupported, syncPush } from "./push";
import { useAction } from "./useAction";

const SKIPPED = "push-skipped";

/** Nhắc bật thông báo ngay trong chat. Bỏ qua một lần thì thôi; sau đó bật trong Cài đặt. */
export function PushPrompt({ roomId }: { roomId: string }) {
  const [show, setShow] = useState(false);
  const { busy, error, run } = useAction();

  useEffect(() => {
    let gone = false;
    if (pushSupported()) void syncPush().then((on) => { if (!gone) setShow(!on && localStorage.getItem(SKIPPED) !== roomId); });
    return () => { gone = true; };
  }, [roomId]);

  if (!show) return null;
  return (
    <div className="banner banner--ask">
      <p role={error ? "alert" : undefined}>{error ?? "Bạn chưa bật thông báo cho hội thoại này."}</p>
      <div>
        <button type="button" disabled={busy} onClick={() => run(async () => { await enablePush(); setShow(false); })}>Đồng ý</button>
        <button type="button" className="secondary" onClick={() => { localStorage.setItem(SKIPPED, roomId); setShow(false); }}>Bỏ qua</button>
      </div>
    </div>
  );
}
