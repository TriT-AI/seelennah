import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEdgeBack } from "../edgeBack";
import { pop, push } from "../nav";
import { recover, replacePasskey, signIn, signUp, suggestAccount } from "../account";
import { ApiError, rescueOf } from "../errors";
import { isIPhone, isStandalone, systemOf } from "../platform";
import { Icon } from "../Icon";
import { InstallScreen } from "./Install";
import { Orbs } from "../Orbs";
import { passkeyMissing } from "../passkey";
import { PasskeyHelp } from "../PasskeyHelp";
import { Sheet } from "../Sheet";
import { Steps } from "../Steps";
import type { Vault } from "../vault";
import { useAction } from "../useAction";

type Props = { hasVault: boolean; onSignedUp: (vault: Vault, code: string) => void; onSignedIn: () => Promise<void> };

export function WelcomeScreen({ hasVault, onSignedUp, onSignedIn }: Props) {
  const [step, setStep] = useState<"start" | "signup" | "recover" | "passkey">("start");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [recoveredName, setRecoveredName] = useState("");
  const [missing, setMissing] = useState(false);
  // Chỉ một bảng mở cùng lúc: bảng cứu thay chỗ bảng "Đã có tài khoản", không chồng lên.
  const [sheet, setSheet] = useState<null | "account" | { rescue: "missing" | "gone"; cause: unknown }>(null);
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

  if (isIPhone() && !isStandalone(window)) return <InstallScreen />;

  /** Đăng nhập hỏng vì chưa có passkey (hoặc tài khoản đã mất) thì mở bảng cứu; lỗi khác để `run` hiện như cũ. */
  const signInWithPasskey = () => run(async () => {
    try {
      await signIn();
    } catch (e) {
      const rescue = rescueOf(e);
      if (!rescue) throw e;
      setSheet({ rescue, cause: e });
      return;
    }
    await onSignedIn();
  });

  if (step === "signup") {
    return (
      <Form title="Bạn tên gì?" onBack={() => setStep("start")} top={<Steps at={1} />} onSubmit={() => run(async () => {
        suggestion.current?.abort();
        const result = await signUp(name.trim());
        onSignedUp(result.vault, result.code);
      })}>
        <p className="hint">Người ấy sẽ thấy tên này.</p>
        <label>Tên gọi
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="nickname webauthn" />
        </label>
        {hasVault && <p className="warning">Máy này đang giữ khóa của một tài khoản. Tạo tài khoản mới sẽ xóa khóa đó, muốn dùng lại thì cần mã khôi phục.</p>}
        {problem}
        {!missing && <PasskeyHelp error={cause} />}
        <button type="submit" disabled={busy || !name.trim()}><Icon name="face" />Tạo bằng passkey</button>
        <p className="hint">Không cần mật khẩu. {systemOf(navigator) === "ios" ? "Xác nhận bằng Face ID." : "Xác nhận bằng khuôn mặt, vân tay hoặc mã PIN."}</p>
        {/* Mở sẵn thì thẻ rất cao: để dưới nút, kẻo đẩy nút xuống dưới bàn phím. */}
        {missing && <PasskeyHelp missing />}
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
            <p><b>Bạn đã bị đăng xuất.</b></p>
            <details>
              <summary>Không phải bạn?</summary>
              <p>Có thể vì đã quá 30 ngày, hoặc tài khoản vừa đăng nhập ở máy khác.</p>
              <p>Nếu máy khác đó không phải của bạn: vào lại ngay, rồi tạo mã khôi phục mới và đặt lại passkey trong Cài đặt.</p>
            </details>
          </div>
        )}
        {problem}
        <PasskeyHelp error={cause} />
        {/* Máy còn khóa: người cũ bị đăng xuất, "Bắt đầu" sẽ ghi đè khóa của họ nên chỉ là nút phụ. */}
        {hasVault ? (
          <>
            <button type="button" disabled={busy} onClick={() => setSheet("account")}>Tôi đã có tài khoản</button>
            <button type="button" className="plain" disabled={busy} onClick={() => push(() => setStep("signup"))}>Bắt đầu</button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => push(() => setStep("signup"))}>Bắt đầu</button>
            <button type="button" className="plain" disabled={busy} onClick={() => setSheet("account")}>Tôi đã có tài khoản</button>
          </>
        )}
      </div>
      {sheet === "account" && (
        <Sheet title="Đã có tài khoản" onClose={() => setSheet(null)}>
          <button type="button" className="way" onClick={() => { setSheet(null); void signInWithPasskey(); }}>
            <b>Passkey</b>
            <span className="hint">Máy dùng chung iCloud với máy cũ</span>
          </button>
          <button type="button" className="way" onClick={() => { setSheet(null); push(() => setStep("recover")); }}>
            <b>Mã khôi phục</b>
            <span className="hint">Mất máy cũ, hoặc khác iCloud</span>
          </button>
        </Sheet>
      )}
      {sheet && typeof sheet === "object" && (
        <Sheet title={sheet.rescue === "gone" ? "Passkey này không còn tài khoản" : "Máy này chưa có passkey"} onClose={() => setSheet(null)}>
          {sheet.rescue === "missing" && <p className="hint">Thấy mã QR thì đừng nhờ ai quét.</p>}
          <PasskeyHelp error={sheet.cause} />
          <div className="actions">
            <button type="button" onClick={() => { setSheet(null); push(() => setStep("signup")); }}>Tạo tài khoản mới</button>
            <button type="button" className="secondary" onClick={() => { setSheet(null); push(() => setStep("recover")); }}>Dùng mã khôi phục</button>
            <button type="button" className="plain" onClick={() => { setSheet(null); void signInWithPasskey(); }}>Thử lại</button>
          </div>
        </Sheet>
      )}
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

export function Form(props: { title: string; onBack?: () => void; top?: React.ReactNode; onSubmit: () => void; children: React.ReactNode }) {
  return (
    <form className="page" onSubmit={(e) => { e.preventDefault(); props.onSubmit(); }}>
      <Header title={props.title} onBack={props.onBack} />
      {props.top}
      <div className="stack">{props.children}</div>
    </form>
  );
}

/**
 * Đầu màn hình theo kiểu thanh điều hướng của app iPhone: một thanh nhỏ dính mép trên (nút quay lại bên trái,
 * nút phụ bên phải), và tiêu đề lớn nằm trong nội dung ngay dưới thanh. Cuộn lên thì tiêu đề lớn trôi dưới thanh;
 * khuất hẳn thì tiêu đề nhỏ hiện ở giữa thanh. Có nút quay lại thì vuốt từ mép trái cũng quay lại được.
 *
 * Trạng thái của thanh ghi vào `data-state` (top, scrolled, collapsed) thẳng trên DOM, không qua state của React,
 * để cuộn không làm vẽ lại cả màn.
 */
export function Header({ title, onBack, children }: { title: string; onBack?: () => void; children?: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const big = useRef<HTMLHeadingElement>(null);
  useEdgeBack(ref, onBack);
  useLayoutEffect(() => {
    const bar = ref.current, heading = big.current, page = bar?.closest<HTMLElement>(".page");
    if (!bar || !heading || !page) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const hidden = heading.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom;
      bar.dataset.state = hidden ? "collapsed" : page.scrollTop > 0 ? "scrolled" : "top";
    };
    const onScroll = () => { frame ||= requestAnimationFrame(update); };
    update();
    page.addEventListener("scroll", onScroll, { passive: true });
    return () => { page.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, []);
  return (
    <>
      <header className="nav" ref={ref}>
        <div className="nav__side">
          {onBack && <button type="button" className="icon" aria-label="Quay lại" onClick={() => pop(onBack)}><Icon name="back" /></button>}
        </div>
        <span className="nav__title" aria-hidden="true">{title}</span>
        <div className="nav__side nav__side--end">{children}</div>
      </header>
      <h1 className="large-title" ref={big}>{title}</h1>
    </>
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
