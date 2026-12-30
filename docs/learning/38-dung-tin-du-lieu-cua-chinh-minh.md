# Bài 38: Dữ liệu của chính mình cũng là dữ liệu lạ

## Vấn đề

Ngữ pháp thêm một ô mới vào bản sao tiến độ: mỗi điểm đang ở bậc nào, lịch ôn ra sao. Ô này do app của mình ghi, khóa bằng khóa của mình, server không sửa được một bit nào. Vậy đọc về có cần kiểm nữa không?

Có. Mã hóa chứng minh **ai** ghi, không chứng minh **bản nào** ghi, và cũng không nói nội dung còn hợp với bản đang chạy.

## Ba đường làm hỏng, không cần kẻ tấn công

| Đường | Chuyện gì xảy ra nếu tin luôn |
|---|---|
| Tiến độ lưu từ trước khi có ngữ pháp | Thiếu mục `grammar`, mở app là lỗi |
| Máy kia cập nhật trước, đã học điểm mà máy này chưa có | Tới lượt ôn điểm đó thì không có câu nào để hỏi, màn trắng giữa bài |
| Một hàng sai khuôn vì lỗi ở bản cũ | Cả ô không đọc được, mất luôn 18 điểm kia |

Đường thứ hai dễ quên nhất, vì trên máy của người viết code thì mọi thứ luôn cùng một bản.

## Cách chặn

1. **Thiếu thì coi như chưa học**, không coi là hỏng.
2. **Kiểm từng hàng.** Hàng nào sai thì bỏ riêng hàng đó.
3. **Giữ cái mình không hiểu, nhưng đừng dùng nó.** Điểm lạ vẫn nằm yên trong bản sao để máy kia dùng tiếp, chỉ là không được đem ra hỏi (`skillsOf`). Xóa đi thì máy cũ âm thầm phá tiến độ của máy mới.

Luật thứ ba hay gặp trong giao thức mạng: trường lạ thì chuyển tiếp nguyên vẹn. Hợp với dữ liệu; còn với **lệnh** thì ngược lại, lệnh lạ phải từ chối.

## Hoàn tác mà không cần nhớ thêm gì

Câu tiếp theo của một điểm được tính từ số lần đã trả lời, không bốc ngẫu nhiên. Nhờ vậy hoàn tác chỉ cần trả lại tiến độ cũ, và đúng câu cũ tự hiện ra. Trạng thái nào tính lại được thì đừng lưu: lưu hai nơi là có ngày hai nơi nói khác nhau.

Cái bẫy đi kèm: tiến độ được lưu **ngay lúc trả lời**, nên nếu màn hình tính câu theo tiến độ mới nhất thì vừa bấm xong, câu dưới tay đã đổi thành câu khác. Màn hình phải giữ tiến độ lúc thẻ hiện ra cho tới khi sang thẻ.

## Test nói gì với mình

- Test đếm lượt mạng của phần nghe đỏ trên GitHub mà xanh trên máy: nó đếm ngay lúc mở màn, đúng lúc bản sao đang đồng bộ. Máy nhanh thì xong trước nên không thấy. Test phải chờ **sự kiện** ("Đã lưu bản sao" hiện ra), không được chờ may rủi.
- Hai câu gợi ý từng để lộ luôn đáp án. Đọc lại bằng mắt thì không thấy, test nội dung thì bắt được.

## Giới hạn

- Bậc và lịch ôn là do máy tự khai. Ai cầm máy đã mở khóa thì sửa được, và như vậy cũng chỉ lừa chính mình.
- Câu gõ được chấm theo danh sách cách xếp viết sẵn. Một câu đúng mà chưa có trong danh sách sẽ bị báo sai.
