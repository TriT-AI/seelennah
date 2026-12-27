import { useState } from "react";
import { enableFaceId, forgetFreshPrf } from "./account";
import type { Me } from "./api";
import { Icon } from "./Icon";
import { Orbs } from "./Orbs";
import { PasskeyHelp } from "./PasskeyHelp";
import { systemOf } from "./platform";
import { Form } from "./screens/Welcome";
import { Steps } from "./Steps";
import { useAction } from "./useAction";

const SKIPPED = "face-id-skipped";

export const faceIdOn = (me: Me) => me.passkeys.some((p) => p.hasKey);

/** Nói rõ đánh đổi rồi mới cho bật. `fresh`: đang tạo tài khoản, hiện thanh bước. */
export function FaceIdScreen({ userId, onDone, fresh = false }: { userId: string; onDone: () => Promise<void>; fresh?: boolean }) {
  const { busy, error, cause, run } = useAction();
  const apple = systemOf(navigator) === "ios";
  return (
    <Form title="Đổi máy, vẫn đọc được tin" top={fresh ? <Steps at={3} /> : undefined} onSubmit={() => run(async () => { await enableFaceId(); await onDone(); })}>
      <Orbs big gap={0} />
      <p className="hint">{apple ? "Passkey iCloud mở được tin ở máy mới." : "Passkey sẽ mở được tin nhắn ở máy mới."}</p>
      <p className="warning">{apple ? "Nhớ bật xác thực hai yếu tố cho iCloud." : "Nên bật xác thực hai yếu tố cho tài khoản đó."}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <PasskeyHelp error={cause} />
      <button type="submit" disabled={busy}>Bật</button>
      <button type="button" className="plain" disabled={busy} onClick={() => run(async () => {
        forgetFreshPrf(); // từ chối là từ chối: bí mật lấy lúc tạo passkey mất ngay
        localStorage.setItem(SKIPPED, userId);
        await onDone();
      })}>Để sau</button>
    </Form>
  );
}

/** Nhắc người dùng cũ. Bỏ qua một lần thì thôi; sau đó bật trong Cài đặt. */
export function FaceIdPrompt({ me, onOpen, otherwise = null }: { me: Me; onOpen: () => void; otherwise?: React.ReactNode }) {
  const [skipped, setSkipped] = useState(() => localStorage.getItem(SKIPPED) === me.userId);
  if (skipped || faceIdOn(me)) return otherwise; // mỗi lúc chỉ nhắc một việc
  return (
    <div className="banner banner--ask">
      <Icon name="face" />
      <p>Đổi máy, chỉ cần passkey</p>
      <button type="button" aria-label="Xem cách bật" onClick={onOpen}>Bật</button>
      <button type="button" className="icon" aria-label="Để sau" onClick={() => { localStorage.setItem(SKIPPED, me.userId); setSkipped(true); }}><Icon name="close" /></button>
    </div>
  );
}
