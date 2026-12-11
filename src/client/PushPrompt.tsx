import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { enablePush, pushSupported, pushTurnedOff, syncPush } from "./push";
import { useAction } from "./useAction";

const SKIPPED = "push-skipped";

/** Nhắc bật thông báo ngay trong chat. Bỏ qua một lần thì thôi; sau đó bật trong Cài đặt. */
export function PushPrompt({ roomId, otherwise }: { roomId: string; otherwise: React.ReactNode }) {
  const [show, setShow] = useState<boolean | null>(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    let gone = false;
    if (!pushSupported()) setShow(false);
    else void syncPush().then((on) => { if (!gone) setShow(!on && !pushTurnedOff() && localStorage.getItem(SKIPPED) !== roomId); });
    return () => { gone = true; };
  }, [roomId]);

  if (show === null) return null;
  if (!show) return otherwise; // mỗi lúc chỉ nhắc một việc
  return (
    <div className="banner banner--ask">
      <Icon name="bell" />
      <p role={error ? "alert" : undefined}>{error ?? "Bật thông báo để biết khi người ấy nhắn."}</p>
      <button type="button" disabled={busy} onClick={() => run(async () => { await enablePush(); setShow(false); })}>Bật</button>
      <button type="button" className="icon" aria-label="Bỏ qua" onClick={() => { localStorage.setItem(SKIPPED, roomId); setShow(false); }}><Icon name="close" /></button>
    </div>
  );
}
