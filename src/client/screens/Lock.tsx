import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { unlockWithCode } from "../account";
import { getLock, subscribe, verifyOwner } from "../lock";
import { Icon } from "../Icon";
import { Orbs } from "../Orbs";
import { useAction } from "../useAction";
import { CodeInput, Form } from "./Welcome";
import { push } from "../nav";

/** Phủ kín app. Là hộp thoại modal để nằm trên cả những bảng trượt đang mở. */
export function LockScreen() {
  const dialog = useRef<HTMLDialogElement>(null);
  const prompted = useRef(-1);
  const { visible, round } = useSyncExternalStore(subscribe, getLock);
  const [byCode, setByCode] = useState(false);
  const [code, setCode] = useState("");
  const { busy, error, run } = useAction();
  const problem = error && <p className="error" role="alert">{error}</p>;

  const show = () => { if (!dialog.current!.open) dialog.current!.showModal(); };
  useEffect(() => {
    const el = dialog.current!;
    show();
    return () => el.close();
  }, []);

  // Mỗi lần quay lại app thì tự hỏi Face ID một lần. Trình duyệt chặn cũng không sao, đã có nút.
  useEffect(() => {
    if (!visible || prompted.current === round) return;
    prompted.current = round;
    void run(() => verifyOwner().catch(() => undefined));
  }, [visible, round]);

  return (
    // Nhấn Escape nhiều lần thì trình duyệt vẫn đóng hộp thoại, nên phải mở lại.
    <dialog ref={dialog} className="lock" aria-label="Seelennah đang khóa" onCancel={(e) => e.preventDefault()} onClose={show}>
      {byCode ? (
        <Form title="Nhập mã khôi phục" onBack={() => setByCode(false)} onSubmit={() => run(() => unlockWithCode(code))}>
          <CodeInput value={code} onChange={setCode} />
          {problem}
          <button type="submit" disabled={busy || !code.trim()}>Mở khóa</button>
        </Form>
      ) : (
        <main className="page">
          <div className="intro">
            <Orbs big />
            <h1>Đang khóa</h1>
          </div>
          <div className="actions">
            {problem}
            <button type="button" disabled={busy} onClick={() => run(verifyOwner)}><Icon name="face" />Mở bằng Face ID</button>
            <button type="button" className="plain" disabled={busy} onClick={() => push(() => setByCode(true))}>Dùng mã khôi phục</button>
          </div>
        </main>
      )}
    </dialog>
  );
}
