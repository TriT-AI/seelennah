import { fromBase64Url } from "../crypto/encoding";
import { api } from "./api";
import { userError } from "./errors";
import { isIPhone, isStandalone } from "./platform";

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window;

/** Máy này có đang thật sự nhận thông báo không? Có quyền thôi thì chưa đủ. */
export async function isPushOn(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false;
  const worker = await navigator.serviceWorker.getRegistration();
  return Boolean(await worker?.pushManager.getSubscription());
}

export async function registerWorker(): Promise<void> {
  if ("serviceWorker" in navigator) await navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}

/** Phải gọi ngay trong lúc bấm nút thì iPhone mới hỏi quyền. */
export async function enablePush(publicKey: string | null): Promise<void> {
  if (isIPhone() && !isStandalone(window)) throw userError("Hãy thêm app vào màn hình chính rồi mở lại từ đó.");
  if (!pushSupported()) throw userError("Máy này không hỗ trợ thông báo.");
  if (!publicKey) throw userError("Server chưa bật thông báo.");
  if ((await Notification.requestPermission()) !== "granted") {
    throw userError("Bạn chưa cho phép thông báo. Mở Cài đặt → Thông báo → Seelennah.");
  }
  const worker = await navigator.serviceWorker.ready;
  const sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) });
  await api("PUT", "/push", { endpoint: sub.endpoint });
}

/** Đăng nhập lại thì server quên máy này, nên gửi lại nếu trước đó đã bật. */
export async function refreshPush(): Promise<void> {
  if (!pushSupported() || Notification.permission !== "granted") return;
  const worker = await navigator.serviceWorker.getRegistration();
  const sub = await worker?.pushManager.getSubscription();
  if (sub) await api("PUT", "/push", { endpoint: sub.endpoint }).catch(() => undefined);
}

export async function disablePush(): Promise<void> {
  const worker = await navigator.serviceWorker?.getRegistration();
  await (await worker?.pushManager?.getSubscription())?.unsubscribe();
}
