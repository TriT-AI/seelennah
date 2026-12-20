import { useCallback, useEffect, useRef, useState } from "react";
import type { Draft } from "../jobs/draft";
import { deleteDraft, discardUnreadable, forgetDraft, type JobData, type JobStore, loadJobs, saveDraft, saveJob, sweepOrphans, wipeJobs } from "./jobs";
import { STALE_NOTE } from "./jobsFlow";
import { freshAfterStale } from "./jobsStale";
import { errorText } from "./errors";
import { useAction } from "./useAction";

/** Ô phụ không đọc được mà người dùng được phép xóa (xem discardUnreadable). */
export type DiscardName = Parameters<typeof discardUnreadable>[1];

export type Jobs = {
  /** Null khi đang tải hoặc tải hỏng (xem `loadError`). */
  store: JobStore | null;
  loadError: string | null;
  busy: boolean;
  error: string | null;
  /** Máy khác vừa đổi phần đang sửa và màn hình đã đổi sang bản của máy đó. */
  notice: string | null;
  /** Tăng mỗi khi có stale. Màn sửa dùng làm `key` để dựng lại ô nhập từ dữ liệu mới, không giữ chữ sửa trên nền cũ. */
  revision: number;
  /** Chạy một việc (gọi AI, lưu...). Đang có việc khác chạy thì bỏ qua: không bấm đúp được. */
  run: (action: () => Promise<unknown>) => Promise<void>;
  save: <K extends keyof JobData>(name: K, value: Exclude<JobData[K], undefined>) => Promise<void>;
  /** Lưu một bản soạn (ô bản soạn rồi mục lục). Xử lý `stale` như `save`. */
  saveDraft: (draft: Draft) => Promise<void>;
  deleteDraft: (id: string) => Promise<void>;
  /** Bỏ khỏi mục lục một bản mà server không còn ô. */
  forgetDraft: (id: string) => Promise<void>;
  /** Xóa ô `contact` hay mục lục đang không đọc được (đã được người dùng xác nhận). */
  discard: (name: DiscardName) => Promise<void>;
  /** Dọn các ô bản soạn mà mục lục không biết tới (đã được người dùng xác nhận). */
  sweep: () => Promise<void>;
  wipe: () => Promise<void>;
  reload: () => void;
};

/**
 * Dữ liệu Tìm việc trên máy này (đã giải mã), theo khuôn useStudy.
 * Gặp `stale` (máy khác vừa ghi): thay dữ liệu đang hiện bằng bản mới và tăng `revision` để các màn sửa dựng lại từ
 * bản đó (loadJobs, trong freshAfterStale, mở lại đường ghi nên ô nhập cũ không được sống tiếp). Không bao giờ tự ghi lại giá trị cũ.
 */
export function useJobs(userId: string): Jobs {
  const [store, setStore] = useState<JobStore | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const action = useAction();
  const inFlight = useRef(false);
  const [revision, setRevision] = useState(0);
  const [stale, setStale] = useState(false); // tới khi một lần lưu thành công (người dùng đã xem bản mới và sửa trên đó)
  const staleError = useRef<unknown>(null);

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

  // Gặp `stale` thì thay bản đang hiện bằng bản của máy kia; lỗi khác chỉ ném tiếp.
  const onStale = useCallback(
    async (e: unknown) => {
      const fresh = await freshAfterStale(userId, e);
      if (fresh) {
        setStore(fresh);
        setRevision((r) => r + 1);
        staleError.current = e;
        setStale(true);
      }
    },
    [userId],
  );

  const save = useCallback(
    async <K extends keyof JobData>(name: K, value: Exclude<JobData[K], undefined>) => {
      try {
        await saveJob(userId, name, value);
      } catch (e) {
        await onStale(e);
        throw e;
      }
      setStale(false);
      setStore((current) => (current ? { ...current, data: { ...current.data, [name]: value } } : current));
    },
    [userId, onStale],
  );

  /** Thao tác bản soạn trả về bản dữ liệu mới; cùng cách xử lý `stale` như `save`. */
  const mutate = useCallback(
    async (op: () => Promise<JobStore>) => {
      try {
        const next = await op();
        setStale(false);
        setStore(next);
      } catch (e) {
        await onStale(e);
        throw e;
      }
    },
    [onStale],
  );
  const saveDraftBound = useCallback((draft: Draft) => mutate(() => saveDraft(userId, draft)), [userId, mutate]);
  const deleteDraftBound = useCallback((id: string) => mutate(() => deleteDraft(userId, id)), [userId, mutate]);
  const forgetDraftBound = useCallback((id: string) => mutate(() => forgetDraft(userId, id)), [userId, mutate]);

  const discard = useCallback((name: DiscardName) => mutate(() => discardUnreadable(userId, name)), [userId, mutate]);

  const sweep = useCallback(() => mutate(() => sweepOrphans(userId)), [userId, mutate]);

  const wipe = useCallback(async () => {
    await wipeJobs();
    setLoadError(null); // xóa được gọi cả từ màn lỗi "khóa ở máy khác": không còn ô nào thì lần sau tạo khóa mới là đúng
    setStore({ data: {}, unreadable: [], dropped: {}, orphans: 0, drafts: {}, unreadableDrafts: [], missingDrafts: [] });
  }, []);

  return { store, loadError, busy: action.busy, error: action.cause !== null && action.cause === staleError.current ? null : action.error, notice: stale ? STALE_NOTE : null, revision, run, save, saveDraft: saveDraftBound, deleteDraft: deleteDraftBound, forgetDraft: forgetDraftBound, discard, sweep, wipe, reload };
}
