import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "../Icon";
import { Orbs } from "../Orbs";
import { inAppOf, safariLink, safariMajor } from "../platform";

// Safari và app trên màn hình chính có kho khóa riêng, nên phải cài trước rồi mới tạo tài khoản.
export function InstallScreen() {
  const ua = navigator.userAgent;
  const app = inAppOf(ua);
  return app ? <OpenInSafari app={app} /> : <AddToHome ua={ua} />;
}

function OpenInSafari({ app }: { app: { name: string; browser: boolean } }) {
  const [fallback, setFallback] = useState(false);
  const [copied, setCopied] = useState<boolean | "failed">(false);
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Mở được Safari thì trang này bị ẩn đi. Sau 2 giây còn thấy nghĩa là app này chặn link, nên chỉ cách làm tay.
  const opening = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { if (document.visibilityState === "visible") setFallback(true); }, 2000);
  };
  // Chỉ chép địa chỉ app, không chép cả URL đang mở: query hay hash lạ không theo sang Safari.
  const copy = async () => {
    // Webview có thể từ chối clipboard. Lúc đó hiện thẳng địa chỉ để người dùng nhấn giữ và tự chép.
    try {
      await navigator.clipboard.writeText(location.origin);
      setCopied(true);
    } catch {
      setCopied("failed");
    }
  };

  return (
    <main className="page install">
      <div className="intro">
        <Orbs big />
        <h1>Mở bằng Safari</h1>
        <p>{app.browser ? "Cài Seelennah bằng Safari nhé." : `${app.name} không cài app được.`}</p>
      </div>
      {/* Chrome, Edge, Firefox: menu mỗi nơi một kiểu, nên chỉ chỉ cách ⋯ cho webview (Zalo...). */}
      {fallback && !app.browser && (
        <div className="install__pointer install__pointer--top" aria-hidden="true">
          <span className="install__ring" />
          <Icon name="more" />
          <Arrow up />
        </div>
      )}
      <div className="actions">
        {fallback && (
          <>
            {!app.browser && (
              <ol className="steps">
                <Step n={1}>Bấm ⋯ ở góc trên</Step>
                <Step n={2}>Chọn mở bằng trình duyệt</Step>
              </ol>
            )}
            <button className="secondary" onClick={() => void copy()}><Icon name="copy" />{copied === true ? "Đã chép" : "Chép link"}</button>
            {copied === "failed" && <p className="mono install__address">{location.origin}</p>}
          </>
        )}
        <a className="button" href={safariLink(location.host)} onClick={opening}>Mở Safari<Icon name="open" /></a>
        {!fallback && <button className="plain" onClick={() => setFallback(true)}>Không mở được?</button>}
      </div>
    </main>
  );
}

function AddToHome({ ua }: { ua: string }) {
  const major = safariMajor(ua);
  // Mỗi bản Safari xếp nút một khác. Không đọc được bản thì coi là iOS 26.
  // iOS 27 (thấy trên iPhone giả lập 27.3): menu nằm bên trái ô địa chỉ, và “Thêm vào MH chính” nấp sau “Xem thêm”.
  const [pointer, steps]: [string, [IconName, string][]] = major !== null && major >= 27
    ? ["left", [["page", "Bấm nút bên trái địa chỉ"], ["share", "Chia sẻ"], ["down", "Xem thêm"], ["add", "Thêm vào MH chính"], ["check", "Thêm"]]]
    : major === null || major === 26
      ? ["right", [["more", "Bấm ⋯ bên dưới"], ["share", "Chia sẻ"], ["add", "Thêm vào MH chính"], ["check", "Thêm"]]]
      : ["center", [["share", "Bấm Chia sẻ bên dưới"], ["add", "Thêm vào MH chính"], ["check", "Thêm"]]];

  return (
    <main className="page install">
      <div className="intro">
        <Orbs big />
        <h1>Cài Seelennah</h1>
        <p>{steps.length} chạm, chưa tới một phút</p>
      </div>
      <ol className="steps">
        {steps.map(([icon, text], i) => <Step key={text} n={i + 1} icon={icon}>{text}</Step>)}
      </ol>
      {major === null && <p className="hint">Không thấy nút ⋯? Mở bằng Safari.</p>}
      <div className={`install__pointer install__pointer--${pointer}`} aria-hidden="true"><Arrow /></div>
    </main>
  );
}

function Step({ n, icon, children }: { n: number; icon?: IconName; children: React.ReactNode }) {
  return <li><span className="install__num">{n}</span>{icon && <Icon name={icon} />}<span>{children}</span></li>;
}

function Arrow({ up = false }: { up?: boolean }) {
  return (
    <svg className={`install__arrow ${up ? "install__arrow--up" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4v15M6 13l6 6 6-6" />
    </svg>
  );
}
