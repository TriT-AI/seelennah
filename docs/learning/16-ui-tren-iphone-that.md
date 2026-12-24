# Giao diện: xem trên iPhone giả lập mới thấy

Test Chromium đều xanh, nhưng ảnh từ iPhone giả lập iOS 27.3 cho thấy những lỗi sau.

## Hướng dẫn cài chỉ vào nút không tồn tại

iOS 27 không còn nút ⋯ ở thanh dưới, và “Thêm vào MH chính” nấp sau “Xem thêm”. Hành trình giả lập vẫn đạt vì test tự tìm nút theo nhiều tên, còn người dùng thì chỉ có dòng chữ. **Test đi được đến đích không có nghĩa là người đi được: phải xem ảnh.**

Phần này mới thấy trên máy giả lập, chưa thử trên iPhone thật.

## Đừng để hiệu ứng gánh việc che chữ

Thanh tiêu đề đục 82% và trông đợi `backdrop-filter` làm nhòe phần còn lại. Lớp mờ không chạy thì chữ phía sau đọc được ngay dưới tên màn. Giờ nền đặc: hiệu ứng chỉ để trang trí, không để giữ cho đọc được.

Với security cũng vậy: che dữ liệu nhạy cảm bằng làm mờ là không che. Muốn không ai đọc được thì đừng vẽ nó ra, hoặc phủ kín.
