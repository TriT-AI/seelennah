import { isPasskeyError } from "./errors";
import { Icon } from "./Icon";
import { type System, systemOf } from "./platform";

const GUIDES: Record<System, { name: string; steps: React.ReactNode[] }> = {
  ios: {
    name: "iOS",
    steps: [
      <>Mở <b>Cài đặt</b>, đặt mật mã và Face ID (hoặc Touch ID).</>,
      <>Vào <b>Cài đặt → tên bạn → iCloud → Mật khẩu</b>, bật <b>Đồng bộ hóa iPhone này</b>. iOS 17 trở xuống ghi là <b>Mật khẩu và Chuỗi khóa</b>.</>,
      <>Nếu được hỏi, bật <b>xác thực hai yếu tố</b>.</>,
    ],
  },
  android: {
    name: "Android",
    steps: [<>Trong <b>Cài đặt</b>, đặt khóa màn hình bằng mã PIN hoặc vân tay.</>, <>Đăng nhập tài khoản Google trên máy.</>],
  },
  mac: {
    name: "máy Mac",
    steps: [<>Vào <b>Cài đặt hệ thống → tên bạn → iCloud → Mật khẩu</b>, bật đồng bộ hóa máy Mac này.</>, <>Nếu được hỏi, bật <b>xác thực hai yếu tố</b>.</>],
  },
  windows: {
    name: "Windows",
    steps: [<>Vào <b>Cài đặt → Tài khoản → Tùy chọn đăng nhập</b>, bật <b>Windows Hello</b> (mã PIN, vân tay hoặc khuôn mặt).</>],
  },
  other: { name: "máy này", steps: [<>Bật khóa màn hình và trình quản lý mật khẩu của máy.</>] },
};

/** Web không bật passkey hộ được, cũng không mở thẳng Cài đặt được, nên chỉ đường. `missing`: mở sẵn. */
export function PasskeyHelp({ error, missing = false }: { error?: unknown; missing?: boolean }) {
  if (!missing && !isPasskeyError(error)) return null;
  const { name, steps } = GUIDES[systemOf(navigator)];
  return (
    <details className="card" open={missing}>
      <summary><Icon name="key" />Cách bật passkey trên {name}</summary>
      {missing && <p>Máy này có vẻ chưa bật passkey.</p>}
      <ol className="howto">
        {steps.map((step, i) => <li key={i}>{step}</li>)}
        <li>Quay lại đây, thử lại.</li>
      </ol>
    </details>
  );
}
