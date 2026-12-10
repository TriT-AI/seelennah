import { useEffect, useState } from "react";
import { enablePush, pushSupported, syncPush } from "./push";
import { useAction } from "./useAction";

const LATER = "push-later";

/** Nhắc bật thông báo ngay ở màn hình chính, vì nút trong Cài đặt rất dễ bị bỏ sót. */
export function PushPrompt() {
  const [show, setShow] = useState(false);
  const { busy, error, run } = useAction();

  useEffect(() => {
    let gone = false;
    if (pushSupported()) void syncPush().then((on) => { if (!gone) setShow(!on && localStorage.getItem(LATER) === null); });
    return () => { gone = true; };
  }, []);

  if (!show) return null;
  return (
    <div className="banner">
      {error ? <span role="alert">{error}</span> : "Bật thông báo để biết khi có tin mới."}{" "}
      <button type="button" className="link" disabled={busy} onClick={() => run(async () => { await enablePush(); setShow(false); })}>{error ? "Thử lại" : "Bật thông báo"}</button>
      <button type="button" className="link" onClick={() => { localStorage.setItem(LATER, "1"); setShow(false); }}>Để sau</button>
    </div>
  );
}
