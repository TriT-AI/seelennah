import { useCallback, useEffect, useRef, useState } from "react";
import { type JobData, type JobStore, isStale, loadJobs, saveJob, wipeJobs } from "./jobs";
import { errorText } from "./errors";
import { useAction } from "./useAction";

export type Jobs = {
  /** Null khi đang tải hoặc tải hỏng (xem `loadError`). */
  store: JobStore | null;
  loadError: string | null;
  busy: boolean;
  error: string | null;
  /** Chạy một việc (gọi AI, lưu...). Đang có việc khác chạy thì bỏ qua: không bấm đúp được. */
  run: (action: () => Promise<unknown>) => Promise<void>;
  save: <K extends keyof JobData>(name: K, value: JobData[K]) => Promise<void>;
  wipe: () => Promise<void>;
  reload: () => void;
};

/**
 * Dữ liệu Tìm việc trên máy này (đã giải mã), theo khuôn useStudy.
 * Gặp `stale` (máy khác vừa ghi): thay dữ liệu đang hiện bằng bản mới, rồi gọi loadJobs để mở lại đường ghi.
 * Không bao giờ tự ghi lại giá trị cũ.
 */
export function useJobs(userId: string): Jobs {
  const [store, setStore] = useState<JobStore | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const action = useAction();
  const inFlight = useRef(false);

  const reload = useCallback(() => {
    setLoadError(null);
    loadJobs(userId).then(setStore, (e: unknown) => setLoadError(errorText(e)));
  }, [userId]);
  useEffect(reload, [reload]);

  const run = async (job: () => Promise<unknown>) => {
    if (inFlight.current) return; // useAction.busy cập nhật chậm một nhịp: chặn bấm đúp bằng ref
    inFlight.current = true;
    try {
      await action.run(job);
    } finally {
      inFlight.current = false;
    }
  };

  const save = useCallback(
    async <K extends keyof JobData>(name: K, value: JobData[K]) => {
      try {
        await saveJob(userId, name, value);
      } catch (e) {
        if (isStale(e)) {
          setStore(e.store);
          // Mở lại đường ghi: tới khi loadJobs chạy xong, lớp dữ liệu từ chối mọi ô đã đổi. Hỏng thì giữ bản trong lỗi.
          await loadJobs(userId).then(setStore, () => undefined);
        }
        throw e;
      }
      setStore((current) => (current ? { ...current, data: { ...current.data, [name]: value } } : current));
    },
    [userId],
  );

  const wipe = useCallback(async () => {
    await wipeJobs();
    setStore({ data: {}, unreadable: [] });
  }, []);

  return { store, loadError, busy: action.busy, error: action.error, run, save, wipe, reload };
}
