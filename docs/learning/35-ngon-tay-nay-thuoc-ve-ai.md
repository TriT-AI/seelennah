# Bài 35: Ngón tay này thuộc về ai

## Vấn đề

Cuối bài học có phần xếp câu: kéo từng miếng chữ vào khung. Nghe thì chỉ là "miếng chạy theo ngón tay". Nhưng một ngón tay đặt xuống màn hình có ba người cùng muốn nhận:

- **Trình duyệt** muốn cuộn trang.
- **App** muốn hiểu là vuốt từ mép trái để quay lại.
- **Miếng chữ** muốn được kéo.

Không nói rõ ai thắng thì lúc được lúc không, và người dùng mất bài đang làm dở vì một cú kéo hơi lệch.

## Ai thắng, lúc nào

| Ngón tay đặt ở đâu | Ai thắng | Bằng cách nào |
|---|---|---|
| Trong 24 px mép trái | Vuốt quay lại | Miếng chữ tự bỏ qua, kể cả khi nó nằm ngay đó |
| Trên miếng chữ | Miếng chữ | `touch-action: none` trên riêng miếng: trình duyệt không cuộn |
| Chỗ khác | Trình duyệt | Không ai đụng vào |

Hai điều dễ quên:

- **Đi chưa tới 8 px thì chưa phải kéo.** Ngón tay người luôn rung. Không có ngưỡng này thì chạm cũng thành kéo.
- **Kéo xong thì nuốt cú chạm theo sau.** Trình duyệt có thể gửi thêm một cú bấm khi nhả tay. Không nuốt thì miếng vừa vào câu lại bị bấm ra.

**Bài học:** chia quyền theo **chỗ bắt đầu**, quyết một lần lúc ngón tay chạm xuống. Đổi chủ giữa chừng là nguồn của các lỗi "thỉnh thoảng mới bị".

## Bị ngắt không phải là thả

Đang kéo thì có cuộc gọi tới. Trình duyệt gửi `pointercancel`, không phải `pointerup`. Coi hai cái như nhau thì miếng rơi vào một chỗ người dùng chưa chọn. Ở đây `pointercancel` đưa miếng về chỗ cũ.

Đây là thói quen tốt cả ngoài giao diện: **"bị ngắt" và "đã xong" là hai kết quả khác nhau**. Thanh toán, gửi tin, xóa khóa đều vậy. Không chắc đã xong thì đừng làm như đã xong.

## Câu xếp nằm chung file với bộ thẻ

242 câu đã cắt miếng không nhỏ. Cách tự nhiên là tới bài luyện mới tải, hoặc mỗi chủ đề một file.

Nhưng lượt tải đó đi qua server. File `cau-gia-dinh.js` lúc 21:14 nói rằng máy này đang học chủ đề gia đình và vừa xong mười từ. Tiến độ học được mã hóa, còn nhật ký tải thì kể lại gần hết.

Nên câu nằm chung file với bộ thẻ, tải một lần khi mở phần Học. Đây là bài 28 và bài 34 thêm một lần nữa: **tên file và lúc tải cũng là dữ liệu**.

Kết quả xếp câu cũng không lưu và không gửi. Hiện chưa có gì dùng tới nó, mà thứ không giữ thì không lộ được.

## Test khóa lại

- Vuốt từ mép trái, bắt đầu ngay trên một miếng: quay lại, miếng không nhúc nhích.
- Kéo rồi gửi `pointercancel`: miếng về chỗ cũ, câu không đổi.
- Chạm và kéo cho cùng một câu.
- Làm bài luyện: không có lượt nào ra mạng.
- Đặt ngón tay đúng vạch 24 px: chỉ một bên được nhận. Bản đầu viết `<` ở một nơi và `<=` ở nơi kia, nên đúng vạch thì cả trang lẫn miếng cùng chạy.
- Trên iPhone giả lập: kéo thật bằng ngón tay, tiêu đề phải đứng yên. Trang mà cuộn theo thì nó xê dịch.

Mỗi lớp chặn được phá thử một lần, để chắc rằng đúng test của nó đỏ. Test chưa từng đỏ thì chưa biết nó canh cái gì.
