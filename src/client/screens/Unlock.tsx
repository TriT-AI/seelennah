import { useState } from "react";
import { newRecoveryCode, unlock } from "../account";
import { api } from "../api";
import { useAction } from "../useAction";
import type { Vault } from "../vault";
import { CodeInput, Form } from "./Welcome";

type Props = { userId: string; hasRoom: boolean; onDone: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void };

/** Đã đăng nhập nhưng máy này chưa có khóa giải mã. */
export function UnlockScreen({ userId, hasRoom, onDone, onNewCode }: Props) {
  const [code, setCode] = useState("");
  const [lost, setLost] = useState(false);
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  const problem = error && <p className="error" role="alert">{error}</p>;

  if (lost) {
    return (
      <Form title="Không còn mã" onBack={() => setLost(false)} onSubmit={() => run(async () => {
        const fresh: Vault = { userId, name: name.trim(), backupKey: "", rooms: {}, seen: {}, codeConfirmed: false };
        const result = await newRecoveryCode(fresh);
        if (hasRoom) await api("POST", "/pair/unpair");
        onNewCode(result.vault, result.code);
      })}>
        <p className="warning">Bạn sẽ không đọc lại được tin nhắn cũ{hasRoom && ", và phải ghép cặp lại"}. Không ai khôi phục giúp được.</p>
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
      <p>Máy này chưa có khóa. Nhập mã khôi phục để đọc tin nhắn.</p>
      <CodeInput value={code} onChange={setCode} />
      {problem}
      <button type="submit" disabled={busy || !code.trim()}>Mở khóa</button>
      <button type="button" className="plain" onClick={() => setLost(true)}>Tôi không còn mã</button>
    </Form>
  );
}
