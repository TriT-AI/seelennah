import { useState } from "react";
import { enableFaceId } from "./account";
import type { Me } from "./api";
import { Icon } from "./Icon";
import { Orbs } from "./Orbs";
import { PasskeyHelp } from "./PasskeyHelp";
import { Form } from "./screens/Welcome";
import { useAction } from "./useAction";

const SKIPPED = "face-id-skipped";

export const faceIdOn = (me: Me) => me.passkeys.some((p) => p.hasKey);

/** Nói rõ đánh đổi rồi mới cho bật. */
export function FaceIdScreen({ userId, onDone }: { userId: string; onDone: () => Promise<void> }) {
  const { busy, error, cause, run } = useAction();
  return (
    <Form title="Đọc tin ở máy mới" onSubmit={() => run(async () => { await enableFaceId(); await onDone(); })}>
      <Orbs big gap={0} />
      <p className="note"><Icon name="face" />Đổi máy, chỉ cần passkey là đọc lại được tin nhắn.</p>
      <p className="warning">Ai chiếm được iCloud hoặc Google giữ passkey của bạn cũng đọc được hết. Nhớ bật xác thực hai lớp ở đó.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <PasskeyHelp error={cause} />
      <button type="submit" disabled={busy}>Bật bằng passkey</button>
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
      <Icon name="face" />
      <p>Đổi máy, chỉ cần passkey</p>
      <button type="button" aria-label="Xem cách bật" onClick={onOpen}>Bật</button>
      <button type="button" className="icon" aria-label="Để sau" onClick={() => { localStorage.setItem(SKIPPED, me.userId); setSkipped(true); }}><Icon name="close" /></button>
    </div>
  );
}
