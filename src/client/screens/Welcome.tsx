import { useEffect, useRef, useState } from "react";
import { useEdgeBack } from "../edgeBack";
import { recover, replacePasskey, signIn, signUp, suggestAccount } from "../account";
import { ApiError, signInError } from "../errors";
import { isIPhone, isStandalone, systemOf } from "../platform";
import { Icon } from "../Icon";
import { Orbs } from "../Orbs";
import { passkeyMissing } from "../passkey";
import { PasskeyHelp } from "../PasskeyHelp";
import type { Vault } from "../vault";
import { useAction } from "../useAction";

type Props = { hasVault: boolean; onSignedUp: (vault: Vault, code: string) => void; onSignedIn: () => Promise<void> };

export function WelcomeScreen({ hasVault, onSignedUp, onSignedIn }: Props) {
  const [step, setStep] = useState<"start" | "signup" | "recover" | "passkey">("start");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [recoveredName, setRecoveredName] = useState("");
  const [missing, setMissing] = useState(false);
  const suggestion = useRef<AbortController>(null);
  const { busy, error, cause, run } = useAction();
  const problem = error && <p className="error" role="alert">{error}</p>;

  useEffect(() => {
    if (step !== "signup") return;
    void passkeyMissing().then(setMissing);
    const stop = suggestion.current = new AbortController();
    void suggestAccount(stop.signal).then(async (found) => { if (found) await run(onSignedIn); }, (e) => run(() => Promise.reject(e)));
    return () => stop.abort();
  }, [step]);

  // Safari và app trên màn hình chính có kho khóa riêng, nên phải cài trước rồi mới tạo tài khoản.
  if (isIPhone() && !isStandalone(window)) {
    return (
      <main className="page">
        <Intro />
        <div className="actions">
          <h2>Cài app trước nhé</h2>
          <ol className="steps">
            <li><Icon name="share" /><span>Bấm <b>Chia sẻ</b> trong Safari</span></li>
            <li><Icon name="add" /><b>Thêm vào MH chính</b></li>
            <li><Icon name="heart" />Mở từ màn hình chính</li>
          </ol>
          <p className="hint">Đang xem trong Zalo hay Messenger? Mở bằng Safari.</p>
          <p className="hint">Đã có tài khoản? Cài xong là đăng nhập được.</p>
        </div>
      </main>
    );
  }

  if (step === "signup") {
    return (
      <Form title="Tạo tài khoản" onBack={() => setStep("start")} onSubmit={() => run(async () => {
        suggestion.current?.abort();
        const result = await signUp(name.trim());
        onSignedUp(result.vault, result.code);
      })}>
        <label>Tên gọi
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="nickname webauthn" />
        </label>
        {hasVault && <p className="warning">Máy này đang giữ khóa của một tài khoản. Tạo tài khoản mới sẽ xóa khóa đó, muốn dùng lại thì cần mã khôi phục.</p>}
        <p className="hint">Không cần email hay mật khẩu. {systemOf(navigator) === "ios" ? "iPhone gọi passkey là mã khóa, xác nhận bằng Face ID." : "Xác nhận bằng khuôn mặt, vân tay hoặc mã PIN của máy."}</p>
        {problem}
        <PasskeyHelp error={cause} missing={missing} />
        <button type="submit" disabled={busy || !name.trim()}><Icon name="face" />Tạo bằng passkey</button>
        <p className="hint">Đã có tài khoản? Quay lại để đăng nhập.</p>
      </Form>
    );
  }

  if (step === "recover") {
    return (
      <Form title="Khôi phục tài khoản" onBack={() => setStep("start")} onSubmit={() => run(async () => {
        const vault = await recover(code);
        setRecoveredName(vault.name);
        setStep("passkey");
      })}>
        <CodeInput value={code} onChange={setCode} />
        {problem}
        <button type="submit" disabled={busy || !code.trim()}>Khôi phục</button>
      </Form>
    );
  }

  if (step === "passkey") {
    return (
      <Form title="Tạo passkey cho máy này" onSubmit={() => run(async () => {
        await replacePasskey(recoveredName).catch((e) => {
          if (e instanceof ApiError && e.code === "reauth") setStep("recover"); // để quá lâu: nhập lại mã
          throw e;
        });
        await onSignedIn();
      })}>
        <p>Các máy cũ sẽ không đăng nhập được nữa.</p>
        {problem}
        <PasskeyHelp error={cause} />
        <button type="submit" disabled={busy}>Tạo passkey</button>
        <button type="button" className="plain" onClick={() => void onSignedIn()}>Để sau</button>
      </Form>
    );
  }

  return (
    <main className="page">
      <Intro />
      <div className="actions">
        {/* Còn khóa mà hết phiên nghĩa là không phải người dùng tự đăng xuất. */}
        {hasVault && !error && (
          <div className="warning" role="status">
            <p><b>Bạn đã bị đăng xuất.</b> Có thể vì đã quá 30 ngày, hoặc tài khoản vừa đăng nhập ở máy khác.</p>
            <p>Nếu máy khác đó không phải của bạn: vào lại ngay, rồi tạo mã khôi phục mới và đặt lại passkey trong Cài đặt.</p>
          </div>
        )}
        {problem}
        <PasskeyHelp error={cause} />
        <button type="button" disabled={busy} onClick={() => run(async () => {
          await signIn().catch((e) => { throw signInError(e); });
          await onSignedIn();
        })}><Icon name="face" />Đăng nhập bằng passkey</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setStep("signup")}><Icon name="user" />Tạo tài khoản mới</button>
        <button type="button" className="plain" disabled={busy} onClick={() => setStep("recover")}><Icon name="key" />Dùng mã khôi phục</button>
      </div>
    </main>
  );
}

function Intro() {
  return (
    <div className="intro">
      <Orbs big />
      <h1>Seelennah</h1>
      <p>Gần nhau trong tâm hồn.</p>
      <p className="hint note"><Icon name="lock" />Chỉ hai bạn đọc được.</p>
    </div>
  );
}

export function Form(props: { title: string; onBack?: () => void; onSubmit: () => void; children: React.ReactNode }) {
  return (
    <form className="page" onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }}>
      <Header title={props.title} onBack={props.onBack} />
      <div className="stack">{props.children}</div>
    </form>
  );
}

/** Đầu màn hình. Có nút quay lại thì vuốt từ mép trái cũng quay lại được. */
export function Header({ title, onBack, children }: { title: string; onBack?: () => void; children?: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEdgeBack(ref, onBack);
  return (
    <header className="header" ref={ref}>
      {onBack && <button type="button" className="icon" aria-label="Quay lại" onClick={onBack}><Icon name="back" /></button>}
      <h1>{title}</h1>
      {children}
    </header>
  );
}

export function CodeInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label>Mã khôi phục
      <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={80} placeholder="XXXX-XXXX-…"
        autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} className="mono" />
    </label>
  );
}
