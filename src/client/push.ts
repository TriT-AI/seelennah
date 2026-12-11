import { fromBase64Url } from "../crypto/encoding";
import { api } from "./api";
import { ApiError, userError } from "./errors";
import { isIPhone, isStandalone } from "./platform";

// Người dùng tự tắt trong app. Quyền của iPhone vẫn còn, nên phải nhớ để lần mở sau không tự bật lại.
const OFF = "push-off";
export const pushTurnedOff = () => localStorage.getItem(OFF) === "yes";

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window;

export async function registerWorker(): Promise<void> {
  if ("serviceWorker" in navigator) await navigator.serviceWorker.register("/sw.js").catch(() => undefined);
}

/** Cho phép thông báo mới là bước một. Bước hai: lấy địa chỉ nhận của máy này rồi báo cho server. */
async function subscribe(): Promise<void> {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  let sub = await pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await api<{ publicKey: string | null }>("GET", "/push/key");
    if (!publicKey) throw userError("Server chưa bật thông báo.");
    sub = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) });
  }
  await api("PUT", "/push", { endpoint: sub.endpoint });
}

// Brave nhận thông báo qua máy chủ Google, nhưng mặc định tắt đường đó. Trang web không tự bật hay mở giúp được.
const BRAVE_BLOCKS = "Brave đang tắt dịch vụ thông báo. Mở brave://settings/privacy, bật “Use Google services for push messaging”, mở lại Brave rồi thử nhé.";

/** Phải gọi ngay trong lúc bấm nút thì iPhone mới hỏi quyền. */
export async function enablePush(): Promise<void> {
  if (isIPhone() && !isStandalone(window)) throw userError("Hãy thêm app vào màn hình chính rồi mở lại từ đó.");
  if (!pushSupported()) throw userError("Máy này không hỗ trợ thông báo.");
  if ((await Notification.requestPermission()) !== "granted") {
    throw userError("Bạn chưa cho phép thông báo. Mở Cài đặt → Thông báo → Seelennah.");
  }
  await subscribe().catch((e) => {
    if (e instanceof ApiError || e?.name === "UserError") throw e;
    if (e?.name === "AbortError" && "brave" in navigator) throw userError(BRAVE_BLOCKS);
    throw userError(`Chưa bật được thông báo (${e?.name ?? "lỗi lạ"}). Tắt hẳn app, mở lại rồi thử nhé.`);
  });
  localStorage.removeItem(OFF);
}

/** Server quên máy này trước đã; server chưa nghe thì chưa được nói là đã tắt. */
export async function turnOffPush(): Promise<void> {
  await api("DELETE", "/push");
  localStorage.setItem(OFF, "yes");
  await disablePush().catch(() => undefined);
}

/** Đăng ký lại mỗi lần mở app. Trả về true chỉ khi server thật sự đã biết máy này. */
export async function syncPush(): Promise<boolean> {
  if (!pushSupported() || pushTurnedOff() || Notification.permission !== "granted") return false;
  return subscribe().then(() => true, () => false);
}

export async function disablePush(): Promise<void> {
  const worker = await navigator.serviceWorker?.getRegistration();
  await (await worker?.pushManager?.getSubscription())?.unsubscribe();
}
