import { forgetFreshPrf } from "./account";
import { api } from "./api";
import { ApiError, userError } from "./errors";
import { forgetKept } from "./kept";
import { disablePush } from "./push";
import { clearVault } from "./vault";

/** Chờ có hạn: quá `ms` thì theo `late`. Việc treo không phải là lỗi, nên `catch` không bắt được nó. */
function within<T>(ms: number, work: Promise<T>, late: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => { try { resolve(late()); } catch (e) { reject(e as Error); } }, ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
const fail = (message: string) => () => { throw userError(message); };

/** Đóng phiên trên server. 401 nghĩa là phiên đã đóng từ trước (vừa đăng nhập ở máy khác): cũng là xong. */
export const endSession = (): Promise<unknown> =>
  within(15_000, api<unknown>("POST", "/auth/logout"), fail("Máy chủ chưa trả lời. Thử lại."))
    .catch((e: unknown) => { if (!(e instanceof ApiError && e.status === 401)) throw e; });

/**
 * Rời máy này. Khóa phải mất TRƯỚC mọi việc phụ: người đăng xuất để đưa máy cho người khác tin rằng khóa không còn.
 * Tắt thông báo từng treo mãi trên iPhone giả lập, và khi nó đứng trước thì khóa không bao giờ được xóa.
 */
export async function leave(end: () => Promise<unknown>): Promise<void> {
  await end();
  forgetFreshPrf();
  await within(5_000, clearVault(), fail("Chưa xóa được khóa trên máy này. Thử lại, hoặc đóng hẳn app rồi mở lại."));
  forgetKept();
  await within<unknown>(2_000, disablePush().catch(() => undefined), () => undefined);
}
