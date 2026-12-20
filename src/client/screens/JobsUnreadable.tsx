import { Header } from "./Welcome";

/** Một ô máy này không đọc được: chỉ có lối ra là xóa ô đó (đã hỏi lại), không bao giờ ghi đè lên nó. */
export function JobsUnreadable({ what, onDiscard, onBack }: { what: string; onDiscard: () => void; onBack: () => void }) {
  return (
    <main className="page jobs">
      <Header title="Không đọc được" onBack={onBack} />
      <div className="stack">
        <p className="warning" role="alert">Máy này không đọc được {what} đã lưu. Dữ liệu trên server vẫn nguyên.</p>
        <p className="hint">Nếu máy khác còn mở được, dùng máy đó. Hoặc xóa bản cũ rồi bắt đầu lại.</p>
        <button type="button" className="danger" onClick={onDiscard}>Xóa {what} cũ</button>
        <button type="button" className="secondary" onClick={onBack}>Quay lại</button>
      </div>
    </main>
  );
}
