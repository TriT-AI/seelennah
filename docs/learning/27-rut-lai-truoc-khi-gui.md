# Bài 27: Rút lại trước khi gửi, không phải xóa sau khi gửi

## Vấn đề

Nút 💗 nằm ở chỗ quen của nút "+", và chạm một cái là gửi. Chạy thử trên iPhone giả lập: chỉ mò xem nút làm gì mà gửi ra hai lời nhớ. Dời nút đi thì bớt nhầm, nhưng vẫn cần một đường lùi.

## Hai kiểu "hoàn tác"

| | Gửi rồi xóa | Giữ lại rồi mới gửi |
|---|---|---|
| Server | Đã có bản mã, biết giờ gửi | Không biết gì |
| Người ấy | Có thể đã thấy trên màn hình khóa | Không thấy gì |
| Lời hứa với người dùng | "Mong là họ chưa xem" | "Chưa từng gửi" |

App chọn kiểu thứ hai: lời nhớ nằm trong bộ nhớ máy 4 giây. Mã hóa không giúp gì ở đây. Nó giấu tin khỏi server, chứ không giấu khỏi người nhận, mà người nhận mới là người ta lỡ tay gửi tới.

## Cái bẫy: cất máy ngay sau khi bấm

App ẩn là ngắt kết nối ngay, để server biết mà gửi thông báo. Cộng thêm 4 giây chờ thì thói quen "bấm rồi khóa máy" sẽ làm tin kẹt tới lần mở app sau, trong khi người gửi tưởng đã gửi.

Nên khi app ẩn, `Room` gửi luôn tin đang giữ, chờ server trả lời tối đa 2 giây, rồi mới ngắt.

Việc nán lại đó đẻ ra câu hỏi khác: trong 2 giây ấy có tin tới thì sao? Nếu máy trả lời "đã nhận", server sẽ không gửi thông báo, và người dùng lỡ tin. Vì vậy lúc app ẩn, máy vẫn nhận nhưng **không xác nhận**.

**Bài học:** sửa một chỗ về thời điểm thì phải hỏi lại mọi chỗ khác dựa vào thời điểm đó.

## Emoji to cũng là dữ liệu lạ

Tin chỉ có 1 đến 3 emoji thì hiện to. Tin đến từ máy người kia, nên máy đó có thể gửi một emoji kèm 1.000 dấu chồng lên nhau để làm vỡ màn hình. `emojiOnly` khớp **cả tin** với một khuôn có trần ở mọi phần lặp. Không khớp thì hiện như chữ thường.

## Test khóa lại

- Bỏ bước giữ 4 giây: test "rút lại thì không khung nào rời máy" đỏ.
- Ngắt ngay khi app ẩn: test "gửi xong rồi mới ngắt" đỏ.
- Ở 375 px, lúc mất mạng, nhãn khoảng cách từng tràn 7 px sang nút Cài đặt. Test đo hình học bắt được, mắt thường thì không.

## Giới hạn

- Chỉ lời nhớ có hoàn tác. Tin chữ, ảnh và cú quậy vẫn gửi ngay.
- iOS tắt hẳn app trong lúc đang gửi nốt thì tin nằm trong hàng đợi, mở lại app mới đi.
- Seelennah được mở ở nơi khác đúng trong 4 giây đó thì lời nhớ bị bỏ: gửi từ hai nơi sẽ trùng số thứ tự và báo động giả "tin bị sửa".
