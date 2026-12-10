// Chỉ lo thông báo. Không lưu đệm gì, để luôn chạy bản app mới nhất.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification("Seelennah", {
      body: "Bạn có tin nhắn mới",
      icon: "/icons/icon-192.png",
      tag: "message",
      renotify: true, // tin sau vẫn phải reo, không lặng lẽ thay tin trước
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow("/"))),
  );
});
