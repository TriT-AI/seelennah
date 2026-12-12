import { isPasskeyError } from "./errors";
import { Icon } from "./Icon";
import { type System, systemOf } from "./platform";

/** `path`: các mục bấm lần lượt trong Cài đặt, vẽ thành chuỗi nút. `toggle`: công tắc cuối đường. */
const GUIDES: Record<System, { path: string[]; toggle?: string; note?: string }> = {
  ios: { path: ["Cài đặt", "Tên bạn", "iCloud", "Mật khẩu"], toggle: "Đồng bộ hóa iPhone này", note: "iOS 17: Mật khẩu và Chuỗi khóa." },
  mac: { path: ["Cài đặt hệ thống", "Tên bạn", "iCloud", "Mật khẩu"], toggle: "Đồng bộ hóa máy Mac này" },
  android: { path: ["Cài đặt", "Bảo mật", "Khóa màn hình"], note: "Đăng nhập tài khoản Google trên máy." },
  windows: { path: ["Cài đặt", "Tài khoản", "Tùy chọn đăng nhập"], toggle: "Windows Hello" },
  other: { path: [], note: "Bật khóa màn hình và trình quản lý mật khẩu." },
};

/** Web không bật passkey hộ được, cũng không mở thẳng Cài đặt được, nên vẽ đường đi bằng chuỗi nút giống hệt trong Cài đặt. `missing`: mở sẵn. */
export function PasskeyHelp({ error, missing = false }: { error?: unknown; missing?: boolean }) {
  if (!missing && !isPasskeyError(error)) return null;
  const { path, toggle, note } = GUIDES[systemOf(navigator)];
  return (
    <details className="card guide" open={missing}>
      <summary><Icon name="key" />Bật passkey trước đã</summary>
      {(path.length > 0 || toggle) && (
        <ol className="crumbs">
          {path.map((step) => <li key={step} className="crumb">{step}</li>)}
          {toggle && <li className="crumb crumb--toggle">{toggle}<span className="crumb__switch" aria-hidden="true" /></li>}
        </ol>
      )}
      {note && <p className="hint">{note}</p>}
      <p>Xong thì quay lại đây.</p>
    </details>
  );
}
