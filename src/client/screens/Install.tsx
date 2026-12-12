import { Icon } from "../Icon";
import { Orbs } from "../Orbs";

// Safari và app trên màn hình chính có kho khóa riêng, nên phải cài trước rồi mới tạo tài khoản.
export function InstallScreen() {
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
