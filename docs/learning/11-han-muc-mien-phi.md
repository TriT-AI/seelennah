# Bài 11: Hạn mức miễn phí cũng là thứ bị tấn công

## Mối đe dọa

Seelennah chạy trên gói Cloudflare miễn phí. Hạn mức ở đó tính cho **cả tài khoản**: 100.000 hàng ghi một ngày, 5 triệu hàng đọc, 5 GB. Ai làm hết hạn mức thì mọi cặp đôi cùng không gửi được tin, dù mã hóa đầu cuối vẫn hoàn hảo. Đây là tấn công vào **tính sẵn sàng** (availability), chữ A trong bộ ba CIA.

Kẻ tấn công ở đây không phải người lạ: là người trong phòng, hay ai đó cầm được máy của họ.

## Vì sao chặn tốc độ là chưa đủ

`RoomDO` đã có giới hạn 60 lệnh mỗi 10 giây. Nghe chặt, nhưng nhân lên là khoảng 518.000 lệnh một ngày, gấp năm lần hạn mức ghi. Giới hạn tốc độ chống **đợt dồn**, hạn mức theo ngày chống **chảy rỉ đều**. Cần cả hai.

Còn một lỗ nữa: giới hạn tốc độ nằm trong bộ nhớ. Durable Object ngủ sau vài giây im lặng và quên sạch. Số đếm theo ngày vì thế phải nằm trong SQLite.

## Đặt hạn mức ở đâu

- **Theo từng người**, không theo phòng: nếu chung một rổ, kẻ phá làm hết rổ thì chính người kia bị khóa miệng.
- **Đếm cả thứ không phải tin nhắn**: vị trí và tên ghi đè lên một hàng, dung lượng không tăng, nhưng mỗi lần vẫn là một lần ghi. Lệnh tải tin không lưu gì mới, nhưng mỗi lần đọc hơn 50 hàng và ghi một hàng đếm.
- **Đếm cả lệnh không chạm vào dữ liệu.** `got` và `locoff` không ghi gì, nên lúc đầu nằm ngoài mọi giới hạn. Nhưng Cloudflare tính tiền theo tin nhận vào, không theo việc mình làm với nó: duyệt bảo mật chỉ ra một máy dội `got` là đủ làm hết lượt gọi. Cách chặn duy nhất với tin đã tới là đóng kết nối.
- **Đừng đếm việc gửi lại**: mạng yếu làm máy gửi lại tin server đã có. Tính tiền việc đó là phạt người dùng thật.
- **Từ chối thì không ghi**, nếu không chính lời từ chối lại đốt hạn mức.
- Máy khách **không tự thử lại theo vòng** khi bị từ chối vì hết hạn mức.

## Cái giá và chỗ còn hở

Bộ đếm tốn thêm một lần ghi cho mỗi tin, mỗi lần cập nhật vị trí và mỗi lần tải tin. Đó là giá để có một số đếm không bị quên.

Trần này không chặn kẻ tạo nhiều cặp, cũng không chặn việc đốt hạn mức lượt gọi bằng các lệnh bị từ chối. Xem "Giới hạn đã biết" trong `docs/protocol.md`.

Test tấn công: `test/worker/room-quota.test.ts`.
