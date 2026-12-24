# Không gian trên màn nhỏ, và một cổng “chỉ nghe ở máy này”

## Đo ở cỡ nhỏ nhất, không đoán

Chụp mọi màn ở 375×667 (cách làm: gắn tạm bộ chụp vào máy giả của e2e, chạy các hành trình sẵn có) thấy ngay:

- Màn tổng quan Tìm việc: phải cuộn qua hai thẻ hồ sơ mới tới nút đầu tiên. Đưa việc làm được lên trên, hồ sơ để đọc xuống dưới.
- Các lựa chọn ngang hàng (Đúng/Sửa/Bỏ, giọng thư, PDF/Word) xếp chồng, mỗi nút một hàng. Cho chung hàng, vẫn cao 44 px.
- Đang gõ, bàn phím lấy nửa màn hình mà lời nhắc “Bật thông báo” vẫn đứng đó. Ẩn khi có lớp `keyboard`.

Test đo vị trí thật của nút (`sameRow` trong `e2e/layout.ts`), không soi tên lớp CSS.

## 127.0.0.1 không có nghĩa là chỉ mình bạn gọi được

`ios/partner.mjs` chỉ nghe ở 127.0.0.1, nên máy khác không tới được. Nhưng **trình duyệt trên chính máy đó** thì tới được: một trang web lạ có thể POST tới `http://127.0.0.1:4175` mà không cần CORS cho phép. Nó không đọc được câu trả lời, nhưng lệnh vẫn chạy (kiểu tấn công CSRF vào dịch vụ cục bộ).

Cách chặn ở đây: trình duyệt luôn gắn header `Origin` vào POST và trang web không bỏ được nó, còn `URLSession` trong test thì không gửi. Có `Origin` thì trả 403. Ở đây thiệt hại nhỏ (dữ liệu giả), nhưng cùng lỗi này ở một công cụ dev chạy lệnh shell thì là chiếm máy.
