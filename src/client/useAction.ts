import { useCallback, useState } from "react";
import { errorText } from "./errors";

/** Chạy một việc bất đồng bộ: khóa nút khi đang chạy, giữ lại câu báo lỗi và lỗi gốc. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cause, setCause] = useState<unknown>(null);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    setCause(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
      setCause(e);
    } finally {
      setBusy(false);
    }
  };
  const clear = useCallback(() => { setError(null); setCause(null); }, []);
  return { busy, error, cause, run, clear };
}
