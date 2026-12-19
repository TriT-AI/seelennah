import { Icon } from "./Icon";
import { Sheet } from "./Sheet";

export type App = "study" | "jobs";

/**
 * Bảng chọn dùng chung ở Chat và Home: Học tiếng Đức hay Tìm việc.
 * `onPick` chạy ngay khi chạm; nơi gọi đổi sang màn kia, nên bảng tự gỡ theo.
 */
export function AppsSheet({ streak, onPick, onClose }: { streak?: number; onPick: (app: App) => void; onClose: () => void }) {
  return (
    <Sheet title="Ứng dụng" onClose={onClose}>
      <button type="button" className="app-choice" onClick={() => onPick("study")}>
        <span className="app-choice__icon app-choice__icon--warm"><Icon name="study" /></span>
        <span className="app-choice__text">
          <b>Học tiếng Đức</b>
          {streak ? <span>Chuỗi {streak} ngày</span> : <span>Mỗi ngày vài từ mới</span>}
        </span>
      </button>
      <button type="button" className="app-choice" onClick={() => onPick("jobs")}>
        <span className="app-choice__icon app-choice__icon--cool"><Icon name="briefcase" /></span>
        <span className="app-choice__text">
          <b>Tìm việc</b>
          <span>CV, hồ sơ và lời nhắn AI</span>
        </span>
      </button>
    </Sheet>
  );
}
