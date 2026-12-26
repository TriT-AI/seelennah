# Bài 29: Server được xóa, nhưng không được nói thay

## Vấn đề

Mỗi tin mang số thứ tự nằm trong bản mã. Server giấu tin số 5 thì máy thấy 4 rồi 6, và báo động. Giờ người dùng muốn thu hồi tin số 5, tức là muốn nó biến mất thật. Làm sao để máy phân biệt "người gửi thu hồi" với "server giấu"?

## Câu hỏi đúng: ai được nói câu đó?

| Ai nói "tin 5 đã thu hồi" | Chuyện gì xảy ra |
|---|---|
| Server | Nó giấu được bất kỳ tin nào rồi nói là người ấy thu hồi. Phép kiểm số thứ tự thành vô dụng |
| Người gửi, trong một tin mã hóa | Server không có khóa nên không bịa được câu đó |

Nên server chỉ được **xóa** bản mã. Lời giải thích phải do người gửi viết. Tin trống mà không có lời giải thích thì máy báo động như cũ.

**Bài học:** tách *quyền làm* khỏi *quyền nói*. Bên không đáng tin vẫn có thể làm việc nặng, miễn là lời chứng đến từ bên đáng tin.

PR này mới dạy máy **đọc** lời thu hồi. Nút thu hồi và việc xóa trên server nằm ở PR sau, vì máy nào còn mở bản cũ sẽ thấy tin trống và báo động oan.

## Khung trích không mang chữ của tin gốc

Cách tiện nhất là gửi kèm đoạn trích trong tin trả lời. Nhưng khi đó máy kia viết gì vào đoạn trích thì màn hình bạn hiện đúng thế, dưới tên bạn. Vì vậy tin trả lời chỉ mang mã tin gốc, còn chữ lấy từ bản đang có trong máy bạn. Tin gốc chưa tải thì app nói thẳng "Tin cũ hơn".

## Thả tim im lặng thì lộ

Thả tim mà vẫn reo "Bạn có tin nhắn mới" thì hơi phiền. Nhưng muốn im lặng, máy phải nói với server "đây chỉ là thả tim", và server sẽ biết ai hay thả tim ai, lúc nào. App chọn để nó giống hệt mọi tin: cùng loại khung, cùng độ dài hộp.

## Tin không hiện ra vẫn phải được đếm

Thả tim không thành bong bóng, nhưng nó vẫn chiếm một số thứ tự. Bỏ nó ngay lúc nhận thì phép kiểm thấy thiếu số và báo động giả. Nên `Room` giữ đủ mọi tin để đếm, rồi mới lọc cái nào được hiện.

## Tự thử phá

- Tin server xóa trắng mà không có lệnh vẫn được coi là đã thu hồi: test đỏ.
- Nhận lệnh thu hồi của người khác: test đỏ.
- Bỏ hạn 24 giờ: test đỏ.
- Thêm một cờ vào khung khi thả tim: test đỏ.

## Lỗi do chính tính năng mới đẻ ra

Nhấn giữ trúng link thì phải bỏ qua cú nhả tay, để link không mở. Cờ "bỏ qua" đó từng treo lại và nuốt luôn phím Enter kế tiếp của người dùng bàn phím. Test chạy các ca nối tiếp nhau trên cùng một trang mới thấy.

## Giới hạn

- Người ấy vẫn nhận thông báo khi bạn thả tim, và mỗi lượt thả tính là một tin trong hạn mức ngày.
- Nhấn giữ không còn bôi đen được một phần chữ trong bong bóng. Thân bản nháp CV và thư thì vẫn bôi đen được.
