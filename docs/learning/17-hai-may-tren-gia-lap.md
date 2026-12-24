# Thử chat trên iPhone giả lập cần một “người ấy” thật

Khóa phòng chat do hai máy tự thỏa thuận, server không biết. Nên không giả được người kia ở server: `ios/partner.mjs` mở một Chromium chạy đúng app, test trên iPhone sai nó nhập mã mời, nhắn tin, và xác nhận đã đọc được tin.

## Bỏ qua lỗi chứng chỉ cho đúng một khóa

Server test dùng chứng chỉ tự ký. `ignoreHTTPSErrors` bỏ qua **mọi** lỗi chứng chỉ, và Chromium từ chối passkey trên trang như vậy. `--ignore-certificate-errors-spki-list` chỉ tin đúng khóa công khai của lượt này. Đó cũng là ý tưởng của certificate pinning: tin một khóa cụ thể, không tin “gì cũng được”.

## Video

`npm run iphone` quay cả lượt vào `test-results/iphone/hanh-trinh.mp4` (vài trăm MB). Thu nhỏ: `avconvert -p PresetMediumQuality -s hanh-trinh.mp4 -o nho.mp4`. Chỉ dùng dữ liệu giả: video lộ mọi thứ trên màn, kể cả mã khôi phục.
