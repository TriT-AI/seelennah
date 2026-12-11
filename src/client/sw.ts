import { type LastMessage, noticeFor } from "./notice";
import { loadVault } from "./vault";

// Chỉ lo thông báo. Không lưu đệm gì, để luôn chạy bản app mới nhất.
type Extendable = Event & { waitUntil(work: Promise<unknown>): void };
type Page = { focus(): Promise<unknown> };
const sw = self as unknown as {
  addEventListener(type: string, listener: (event: any) => void): void;
  skipWaiting(): Promise<void>;
  registration: ServiceWorkerRegistration;
  clients: { claim(): Promise<void>; matchAll(o: object): Promise<Page[]>; openWindow(url: string): Promise<unknown> };
};

/** iPhone thu hồi quyền nếu nhận push mà không hiện gì, nên chậm quá thì hiện câu chung chung. */
const LIMIT_MS = 5_000;

async function lastMessage(): Promise<LastMessage | null> {
  const res = await fetch("/api/room/last");
  return res.ok ? (await res.json()).last : null;
}

async function show() {
  const slow = new Promise<null>((resolve) => setTimeout(resolve, LIMIT_MS, null));
  const detail = Promise.all([lastMessage(), loadVault()]).then(([last, vault]) => noticeFor(last, vault)).catch(() => null);
  const { title, body } = (await Promise.race([detail, slow])) ?? (await noticeFor(null, null));
  // renotify: tin sau vẫn phải reo, không lặng lẽ thay tin trước.
  await sw.registration.showNotification(title, { body, icon: "/icons/icon-192.png", tag: "message", renotify: true } as NotificationOptions);
}

sw.addEventListener("install", () => void sw.skipWaiting());
sw.addEventListener("activate", (event: Extendable) => event.waitUntil(sw.clients.claim()));
sw.addEventListener("push", (event: Extendable) => event.waitUntil(show()));
sw.addEventListener("notificationclick", (event: Extendable & { notification: Notification }) => {
  event.notification.close();
  event.waitUntil(sw.clients.matchAll({ type: "window" }).then((list) => (list[0] ? list[0].focus() : sw.clients.openWindow("/"))));
});
