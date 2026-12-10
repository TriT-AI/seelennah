import { isStandalone } from "./platform";

export function App() {
  return (
    <main className="welcome">
      <div className="welcome__intro">
        <img src="/icons/icon-192.png" alt="" width="88" height="88" />
        <h1>Seelennah</h1>
        <p>Gần nhau trong tâm hồn.</p>
      </div>
      <div className="welcome__actions">
        {!isStandalone(window) && (
          <p className="hint">Bấm Chia sẻ → Thêm vào MH chính để dùng như một ứng dụng.</p>
        )}
        <button type="button" disabled>Bắt đầu</button>
        <p className="hint">Sắp có</p>
      </div>
    </main>
  );
}
