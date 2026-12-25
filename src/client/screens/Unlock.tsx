import { useState } from "react";
import { forgetKept } from "../kept";
import { endSession } from "../leave";
import { faceIdOn } from "../FaceId";
import { PasskeyHelp } from "../PasskeyHelp";
import { freshVault, newRecoveryCode, unlock, unlockWithFaceId } from "../account";
import { type Me, api } from "../api";
import { useAction } from "../useAction";
import type { Vault } from "../vault";
import { CodeInput, Form } from "./Welcome";
import { push } from "../nav";

type Props = { me: Me; saved: Vault | null; onDone: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void };

/** Đã đăng nhập nhưng máy này chưa có khóa giải mã. */
export function UnlockScreen({ me, saved, onDone, onNewCode }: Props) {
  const { userId } = me;
  const roomId = me.room?.id ?? null;
  const [code, setCode] = useState("");
  const [lost, setLost] = useState(false);
  const [name, setName] = useState("");
  const { busy, error, cause, run } = useAction();
  // Máy này từng mở tài khoản này thì vẫn giữ khóa cũ, đừng vứt đi.
  const kept = saved?.userId === userId ? saved.rooms : {};
  const losesRoom = roomId !== null && !kept[roomId];
  const replaces = saved !== null && saved.userId !== userId;
  const problem = error && <p className="error" role="alert">{error}</p>;

  if (lost) {
    return (
      <Form title="Không còn mã" onBack={() => setLost(false)} onSubmit={() => run(async () => {
        const result = await newRecoveryCode(freshVault(saved, userId, name.trim()));
        if (losesRoom) await api("POST", "/pair/unpair");
        onNewCode(result.vault, result.code);
      })}>
        <p className="warning">{roomId !== null && !losesRoom ? "Máy còn khóa cặp hiện tại nên không mất tin." : `Bạn sẽ không đọc lại được tin nhắn cũ${losesRoom ? ", và phải ghép cặp lại" : ""}. Không ai khôi phục được.`}</p>
        <label>Tên gọi
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </label>
        {problem}
        <button type="submit" className="danger" disabled={busy || !name.trim()}>Bắt đầu lại</button>
      </Form>
    );
  }

  return (
    <Form title="Mở khóa tin nhắn" onSubmit={() => run(async () => {
      await unlock(code);
      await onDone();
    })}>
      <p>Máy này chưa có khóa để đọc tin nhắn.</p>
      {replaces && <p className="warning">Mở khóa ở đây sẽ xóa khóa tài khoản khác trên máy. Dùng lại cần mã khôi phục của nó.</p>}
      <CodeInput value={code} onChange={setCode} />
      {problem}
      <PasskeyHelp error={cause} />
      <button type="submit" disabled={busy || !code.trim()}>Mở khóa</button>
      {faceIdOn(me) && <button type="button" className="secondary" disabled={busy} onClick={() => run(async () => { await unlockWithFaceId(); await onDone(); })}>Mở bằng passkey</button>}
      <button type="button" className="plain" onClick={() => push(() => setLost(true))}>Tôi không còn mã</button>
      <button type="button" className="plain" disabled={busy} onClick={() => run(async () => { await endSession(); forgetKept(); await onDone(); })}>Đăng xuất</button>
    </Form>
  );
}
