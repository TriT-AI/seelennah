import { useState } from "react";
import { restoreItem, type Tracker } from "../jobs/tracker";
import { userError } from "./errors";
import type { Jobs } from "./useJobs";

type Last = { id: string; text: string; before: Tracker | undefined };

/**
 * Hoàn tác cho bảng theo dõi. Làm ngay rồi cho sửa lại, thay vì hỏi trước mỗi lần: bấm nhầm mất một chạm để sửa.
 * Chỉ nhớ việc gần nhất, ở bộ nhớ. Không hẹn giờ tự tắt: người đọc chậm vẫn kịp bấm.
 */
export function useUndo(jobs: Jobs, tracker: Tracker | undefined) {
  const [last, setLast] = useState<Last | null>(null);
  const undo = () => jobs.run(async () => {
    if (!last) return;
    const next = restoreItem(tracker, last.before, last.id);
    setLast(null);
    if (!next) throw userError("Bảng theo dõi đã đầy nên không hoàn tác được.");
    await jobs.save("tracker", next);
  });
  return {
    /** Gọi SAU khi đã lưu xong; `tracker` lúc này vẫn là bảng trước khi đổi. */
    offer: (id: string, text: string) => setLast({ id, text, before: tracker }),
    clear: () => setLast(null),
    bar: last && (
      <div className="jobs__undo" role="status">
        <span>{last.text}</span>
        <button type="button" className="plain" disabled={jobs.busy} onClick={() => void undo()}>Hoàn tác</button>
      </div>
    ),
  };
}
