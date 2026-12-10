import { useState } from "react";
import { recover, replacePasskey, signIn, signUp } from "../account";
import { ApiError } from "../errors";
import { isIPhone, isStandalone } from "../platform";
import type { Vault } from "../vault";
import { useAction } from "../useAction";

type Props = { hasVault: boolean; onSignedUp: (vault: Vault, code: string) => void; onSignedIn: () => Promise<void> };

export function WelcomeScreen({ hasVault, onSignedUp, onSignedIn }: Props) {
  const [step, setStep] = useState<"start" | "signup" | "signin" | "recover" | "passkey">("start");
  const [name, setName] = useState("");
  const [signupCode, setSignupCode] = useState("");
  const [code, setCode] = useState("");
  const [recoveredName, setRecoveredName] = useState("");
  const { busy, error, run } = useAction();
  const problem = error && <p className="error" role="alert">{error}</p>;

  // Safari và app trên màn hình chính có kho khóa riêng, nên phải cài trước rồi mới tạo tài khoản.
  if (isIPhone() && !isStandalone(window)) {
    return (
      <main className="page">
        <Intro />
        <div className="actions">
          <h2>Cài app trước nhé</h2>
          <ol className="steps">
            <li>Bấm nút <b>Chia sẻ</b> trong Safari</li>
            <li>Chọn <b>Thêm vào MH chính</b></li>
            <li>Mở Seelennah từ màn hình chính</li>
          </ol>
        </div>
      </main>
    );
  }

  if (step === "signup") {
    return (
      <Form title="Tạo tài khoản" onBack={() => setStep("start")} onSubmit={() => run(async () => {
        const result = await signUp(name.trim(), signupCode.trim());
        onSignedUp(result.vault, result.code);
      })}>
        <label>Tên gọi
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="nickname" />
        </label>
        <label>Mã đăng ký (nếu có)
          <input value={signupCode} onChange={(e) => setSignupCode(e.target.value)} maxLength={100} autoCapitalize="none" autoCorrect="off" />
        </label>
        {hasVault && <p className="warning">Máy này đang giữ khóa của một tài khoản. Tạo tài khoản mới sẽ xóa khóa đó, muốn dùng lại thì cần mã khôi phục.</p>}
        <p className="hint">Không cần email hay mật khẩu. Bạn đăng nhập bằng Face ID.</p>
        {problem}
        <button type="submit" disabled={busy || !name.trim()}>Tạo bằng Face ID</button>
      </Form>
    );
  }

  if (step === "signin") {
    return (
      <Form title="Đăng nhập" onBack={() => setStep("start")} onSubmit={() => run(async () => {
        await signIn();
        await onSignedIn();
      })}>
        {problem}
        <button type="submit" disabled={busy}>Đăng nhập bằng Face ID</button>
        <button type="button" className="plain" onClick={() => setStep("recover")}>Dùng mã khôi phục</button>
      </Form>
    );
  }

  if (step === "recover") {
    return (
      <Form title="Khôi phục tài khoản" onBack={() => setStep("signin")} onSubmit={() => run(async () => {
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
      <Form title="Bật Face ID cho máy này" onSubmit={() => run(async () => {
        await replacePasskey(recoveredName).catch((e) => {
          if (e instanceof ApiError && e.code === "reauth") setStep("recover"); // để quá lâu: nhập lại mã
          throw e;
        });
        await onSignedIn();
      })}>
        <p>Các máy cũ sẽ không đăng nhập được nữa.</p>
        {problem}
        <button type="submit" disabled={busy}>Bật Face ID</button>
        <button type="button" className="plain" onClick={() => void onSignedIn()}>Để sau</button>
      </Form>
    );
  }

  return (
    <main className="page">
      <Intro />
      <div className="actions">
        {hasVault ? (
          <>
            <button type="button" onClick={() => setStep("signin")}>Đăng nhập lại</button>
            <button type="button" className="plain" onClick={() => setStep("signup")}>Tạo tài khoản khác</button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setStep("signup")}>Bắt đầu</button>
            <button type="button" className="plain" onClick={() => setStep("signin")}>Tôi đã có tài khoản</button>
          </>
        )}
      </div>
    </main>
  );
}

function Intro() {
  return (
    <div className="intro">
      <img src="/icons/icon-192.png" alt="" width="88" height="88" />
      <h1>Seelennah</h1>
      <p>Gần nhau trong tâm hồn.</p>
      <p className="hint">Chỉ hai bạn đọc được. Cả chúng tôi cũng không.</p>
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

export function Header({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <header className="header">
      {onBack && <button type="button" className="icon" aria-label="Quay lại" onClick={onBack}>‹</button>}
      <h1>{title}</h1>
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
