import { useCallback, useState } from "react";

/**
 * Chữ đang gõ dở, để đổi tab rồi quay lại không mất. CHỈ ở bộ nhớ: trong này có token AI và CV,
 * nên không ghi localStorage hay IndexedDB. Đăng xuất hay xóa dữ liệu thì `forgetKept`.
 */
const kept = new Map<string, { from: string; value: unknown }>();

export const forgetKept = (...keys: string[]): void => (keys.length ? keys.forEach((key) => kept.delete(key)) : kept.clear());

/**
 * `from`: dữ liệu đã lưu mà bản nháp được sửa từ đó. Máy khác đổi dữ liệu ấy thì bỏ nháp,
 * không thì chữ cũ đè lên bản mới.
 */
export function useKept<T>(key: string, from: string, initial: () => T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const draft = kept.get(key);
    return draft && draft.from === from ? (draft.value as T) : initial();
  });
  const set = useCallback((next: T) => { kept.set(key, { from, value: next }); setValue(next); }, [key, from]);
  return [value, set];
}
