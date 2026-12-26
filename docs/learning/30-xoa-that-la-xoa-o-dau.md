# Bài 30: "Đã thu hồi" là xóa ở đâu?

Bài 29 dạy máy đọc lời thu hồi. Bài này làm nút Thu hồi. Phần khó không phải là xóa, mà là **không nói quá những gì đã xóa**.

## Tin của bạn đang nằm ở những đâu

| Nơi | Thu hồi có xóa không |
|---|---|
| Màn hình và bộ nhớ hai máy | Có |
| Kho của phòng trên server (bản mã) | Có, trong cùng lượt ghi với lệnh |
| Bản khôi phục của Cloudflare | Chưa. Kho SQLite của Durable Object quay lại được bất kỳ lúc nào trong 30 ngày gần nhất |
| Đầu người ấy, ảnh chụp màn hình, màn hình khóa | Không bao giờ |

Vì vậy bảng hỏi lại nói "Người ấy có thể đã đọc", và `docs/protocol.md` ghi rõ con số 30 ngày. Bản mã còn đó vẫn cần khóa mới đọc được, nhưng "đã xóa" thì phải đúng nghĩa đã xóa.

**Bài học:** trước khi viết chữ "đã xóa", liệt kê mọi nơi còn bản sao.

## Ai được xóa cái gì

Lệnh thu hồi mang `drop`, mã của tin cần xóa. Nếu server cứ thấy `drop` là xóa, máy người kia bị chiếm sẽ xóa được tin của bạn, hoặc xóa sạch lịch sử cũ. Nên server kiểm ngay trong câu lệnh ghi: đúng người gửi, đứng trước lệnh, chưa quá 24 giờ. Kiểm riêng rồi mới ghi cũng được, nhưng gộp lại thì không thể quên một bước.

## Từ chối cũng có thể gây hại

Lệnh sai thì phản xạ là trả lỗi. Nhưng lệnh thu hồi cũng là một tin có số thứ tự. Từ chối nó thì các tin xếp sau thiếu mất một số, và máy kia báo động "có thể thiếu tin nhắn" oan. Nên server **nhận tin mà không làm theo**.

Chỉ khung sai khuôn mới bị từ chối, vì app thật không bao giờ gửi khung như thế.

## Đừng báo xong trước khi xong

Cách dễ nhất là bấm Thu hồi thì ẩn tin ngay. Nhưng nếu đang mất mạng, bạn tưởng đã xóa trong khi người ấy vẫn đọc được. Vì vậy tin giữ nguyên kèm "Đang thu hồi…" tới khi server nhận lệnh. Lệnh kẹt quá 24 giờ thì app nói thẳng là không thu hồi được.

**Bài học:** với tính năng riêng tư, báo sai là "đã an toàn" tệ hơn là báo hỏng.

## Cái giá: server biết thêm một chuyện

Server phải biết xóa hàng nào, nên nó biết tin nào bị thu hồi và lúc nào. Nó vẫn không biết nội dung. Thả tim thì chọn ngược lại (bài 29): không cần server làm gì, nên không nói gì cho nó.

## Tự thử phá

Mỗi dòng dưới đây được sửa hỏng thật trong một bản chép, và test đỏ:

- Server không xem ai là người gửi tin bị xóa.
- Bỏ hạn 24 giờ ở server.
- Trả lỗi khi lệnh không đủ điều kiện.
- Vẫn đẩy thông báo cho tin đã thu hồi.
- Xóa ảnh cả khi tin không đủ điều kiện.
- Hàng đợi quên `drop` khi cất xuống máy.
- Ẩn tin ngay khi bấm, không chờ server.
