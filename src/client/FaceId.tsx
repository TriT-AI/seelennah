import { useState } from "react";
import { enableFaceId } from "./account";
import type { Me } from "./api";
import { Form } from "./screens/Welcome";
import { useAction } from "./useAction";

const SKIPPED = "face-id-skipped";

export const faceIdOn = (me: Me) => me.passkeys.some((p) => p.hasKey);

/** Nói rõ đánh đổi rồi mới cho bật. */
export function FaceIdScreen({ userId, onDone }: { userId: string; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction();
  return (
    <Form title="Bật Face ID cho máy mới" onSubmit={() => run(async () => { await enableFaceId(); await onDone(); })}>
      <p>Khi đổi máy, bạn chỉ cần Face ID để đọc lại tin nhắn. Mã khôi phục vẫn dùng được.</p>
      <p className="warning">Ai chiếm được tài khoản iCloud hoặc Google đang giữ passkey của bạn cũng sẽ đọc được hết. Hãy bật xác thực hai lớp cho tài khoản đó.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy}>Bật Face ID</button>
      <button type="button" className="plain" disabled={busy} onClick={() => run(async () => {
        localStorage.setItem(SKIPPED, userId);
        await onDone();
      })}>Để sau</button>
    </Form>
  );
}

/** Nhắc người dùng cũ. Bỏ qua một lần thì thôi; sau đó bật trong Cài đặt. */
export function FaceIdPrompt({ me, onOpen }: { me: Me; onOpen: () => void }) {
  const [skipped, setSkipped] = useState(() => localStorage.getItem(SKIPPED) === me.userId);
  if (skipped || faceIdOn(me)) return null;
  return (
    <div className="banner banner--ask">
      <p>Đổi máy mà chỉ cần Face ID là đọc lại được tin nhắn?</p>
      <div>
        <button type="button" onClick={onOpen}>Xem cách bật</button>
        <button type="button" className="secondary" onClick={() => { localStorage.setItem(SKIPPED, me.userId); setSkipped(true); }}>Để sau</button>
      </div>
    </div>
  );
}
