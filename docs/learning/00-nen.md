# Bài học giai đoạn 0: Nền

## CSP (Content-Security-Policy)

- **Chặn ai:** kẻ chèn được script vào trang, ví dụ qua một tin nhắn chứa HTML (XSS). Script đó chạy được là đọc được tin nhắn đã giải mã, nên với app này XSS nguy hiểm hơn cả lộ database.
- **Chặn thế nào:** `public/_headers` bảo trình duyệt chỉ chạy script tải từ chính app (`script-src 'self'`). Script inline hay từ trang lạ bị từ chối.
- **Hỏng khi nào:** thêm `'unsafe-inline'`, cho phép tên miền ngoài, hoặc chính file script của app bị sửa (thư viện độc, người deploy xấu). CSP là lớp thứ hai; lớp đầu là không bao giờ chèn HTML từ người dùng.

**Tự thử phá:** trong `public/_headers`, đổi `script-src 'self'` thành `script-src 'self' 'unsafe-inline'`, chạy `npm run e2e`. Test nào đỏ? Vì sao? Nhớ trả lại như cũ.

## Origin và CSRF

- **Chặn ai:** trang web xấu mà bạn lỡ mở. Trình duyệt có thể tự gửi kèm cookie đăng nhập, nên trang đó thử ra lệnh thay bạn (CSRF).
- **Chặn thế nào:** trình duyệt luôn tự ghi nơi gửi vào header `Origin`, và JavaScript của trang xấu không sửa được. `requireSameOrigin` so khớp **chính xác** với địa chỉ app.
- **Hỏng khi nào:** kẻ tấn công không dùng trình duyệt (như `curl`) giả được `Origin`, nhưng họ không có cookie của bạn. Nếu so bằng `startsWith` thì `https://app.test.evil.test` sẽ lọt.

**Tự thử phá:** trong `src/worker/security.ts`, đổi phép so sánh thành `startsWith`, chạy `npm test` và xem địa chỉ nào lọt.
