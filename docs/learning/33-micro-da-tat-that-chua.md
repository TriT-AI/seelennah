# Bài 33: Micro đã tắt thật chưa?

## Vấn đề

Với tin nhắn, thứ cần giữ là nội dung sau khi gửi. Với tin thoại, có một thứ nhạy cảm hơn nằm **trước** lúc gửi: micro. Bản ghi bị lộ là lộ một câu, còn micro mở quên là lộ cả căn phòng.

## Chỗ hổng nằm giữa hai lần chạm

Đường dễ thấy thì ai cũng nhớ: bấm dừng là tắt. Đường dễ sót:

1. Bạn chạm 🎤. iPhone hiện bảng hỏi quyền.
2. Bạn đổi ý, bấm ✕. Màn hình trở về ô soạn.
3. Quyền được cấp **sau đó**. `getUserMedia` trả về một luồng micro đang chạy, cho một màn hình không còn ai chờ nó.

Không dòng code nào sai, nhưng micro đang mở mà không có nút nào để tắt. `Recorder` đánh số từng lượt: kết quả về mà số lượt đã đổi thì chỉ được làm một việc, là tắt micro.

**Bài học:** sau mỗi `await`, hãy hỏi "người dùng còn muốn việc này không?". Thứ vừa nhận được mà là một tài nguyên (micro, camera, vị trí) thì bỏ qua là chưa đủ, phải trả lại.

## Tắt ngay, đừng chờ

Bộ ghi báo "đã dừng" hơi muộn, vì nó còn đóng gói tệp. Nếu chờ câu báo đó rồi mới tắt micro, thì lúc bạn cất máy, iOS cho app ngủ trước khi câu báo tới. Nên app tắt micro ngay trong cú chạm, hoặc ngay trong sự kiện ẩn app, rồi mới đợi tệp.

## Bộ nhớ đệm đi vòng qua mã hóa

Bản mã của tin thoại gắn với người gửi (AAD), nên tráo người gửi thì không mở được. Nhưng bản ghi đã mở thì app giữ lại để khỏi tải lần nữa. Nếu giữ theo mã tệp thôi, một máy bị sửa có thể gửi tin "của họ" trỏ vào mã bản ghi **của bạn**: app thấy có sẵn, phát luôn, và giọng bạn hiện ra như họ nói. Phép kiểm vẫn đúng, chỉ là không ai chạy nó.

Ảnh có cùng lỗi này từ trước, và được sửa cùng lúc: khóa của bộ nhớ đệm giờ gồm loại, người gửi và mã.

**Bài học:** khóa của bộ nhớ đệm phải chứa mọi thứ mà phép kiểm phía sau nó dựa vào.

## Tệp âm thanh cũng biết gọi ra ngoài

Safari đoán loại tệp từ nội dung. Một "tin thoại" thật ra là danh sách phát HLS sẽ khiến máy đi tải các địa chỉ ghi bên trong, tức là để lộ IP và lúc bạn bấm nghe. App chỉ đưa cho trình phát thứ bắt đầu bằng khuôn MP4, và CSP `media-src 'self' blob:` chặn thêm một lớp nữa.

## Thứ không giấu được

Server vẫn thấy cỡ bản mã, làm tròn 16 KB, nên đoán được bạn nói khoảng bao lâu (sai số chừng 4 giây). Che nốt thì tin nào cũng phải nặng như tin 2 phút.
