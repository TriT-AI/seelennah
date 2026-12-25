// Chạy TRƯỚC pdf.js, trong worker đọc PDF. Tước của worker mọi thứ nó không cần để đọc một file.
//
// Kẻ tấn công: người đưa cho bạn một PDF độc ("mẫu CV đẹp"). pdf.js từng cho PDF chạy mã (CVE-2024-4367).
// Worker cùng nguồn với app KHÔNG phải hộp cát: mặc định nó mở được IndexedDB (nơi có khóa chat) và gọi được API bằng phiên của bạn.
//  - Lớp 1, trình duyệt ép: CSP riêng của file worker này (`public/_headers`) đặt `connect-src 'none'`, nên không gửi gì đi đâu được.
//  - Lớp 2, ở đây: gỡ kho dữ liệu, mạng và kênh nói chuyện với tab khác khỏi mọi tầng của đối tượng toàn cục.
// Vẫn không phải hộp cát thật: lỗ hổng trong chính trình duyệt thì vượt qua được cả hai.
const TAKEN = [
  "indexedDB", "caches", "cookieStore", "localStorage", "sessionStorage", "webkitRequestFileSystem", "webkitRequestFileSystemSync",
  "fetch", "fetchLater", "XMLHttpRequest", "WebSocket", "WebSocketStream", "WebTransport", "EventSource", "RTCPeerConnection", "importScripts",
  "BroadcastChannel", "Worker", "SharedWorker", "ServiceWorkerContainer", "Notification",
];
const TAKEN_NAVIGATOR = ["storage", "serviceWorker", "sendBeacon", "locks", "credentials", "storageBuckets"];

function take(target: object, names: string[]) {
  for (const name of names) {
    // Gỡ ở mọi tầng: chỉ che tầng trên thì `Object.getPrototypeOf(self).indexedDB` vẫn còn.
    for (let at: object | null = target; at; at = Object.getPrototypeOf(at)) Reflect.deleteProperty(at, name);
    Object.defineProperty(target, name, { value: undefined, writable: false, configurable: false });
  }
}

if (typeof document !== "undefined") throw new Error("lockdown_outside_worker"); // nạp nhầm vào trang là hỏng cả app
take(globalThis, TAKEN);
take(navigator, TAKEN_NAVIGATOR);
