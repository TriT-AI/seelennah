# Bài 28: Tải file nào cũng là một lời kể

## Vấn đề

Gõ "buồn" thì hiện sticker buồn. Tin đã mã hóa, vậy server có biết bạn buồn không?

Có, nếu làm theo cách tự nhiên nhất: mỗi hình một file, cần hình nào tải hình đó. Nhật ký của server sẽ có dòng "19:42, máy của An tải `buon.webp`". Lúc đó còn chưa bấm gửi. Mã hóa giấu **nội dung tin**, không giấu **việc máy đi lấy gì**.

## Các cách đã cân nhắc

| Cách | Server hoặc bên ngoài thấy gì |
|---|---|
| Tìm GIF qua Giphy hay Tenor | Bên thứ ba đọc từng chữ bạn gõ để tìm |
| Mỗi hình một file trên server mình | Tên file là tâm trạng |
| Mỗi hình một file, tên ngẫu nhiên | Vẫn lộ: cỡ file khác nhau, và server biết bảng tên |
| **Một gói cho cả bộ, ai mở chat cũng tải** | Chỉ biết "máy này đã mở chat", điều server vốn biết |

App chọn cách cuối. Giá phải trả là khoảng 2 MB một lần, sau đó nằm trong bộ nhớ đệm.

**Bài học:** muốn giấu một lựa chọn thì mọi người phải làm việc giống hệt nhau, dù chọn gì. Tải "khi cần" chính là chỗ lộ.

## Những chỗ dễ làm hỏng lời hứa đó

- **Tải lại khi lỗi.** Nếu mạng rớt rồi đợi tới lúc người dùng gõ từ khóa mới tải lại, thời điểm tải lại lộ ra điều vừa giấu. Nên việc tải lại chạy theo đồng hồ, 30 giây một lần, không theo thao tác.
- **Danh sách "vừa dùng".** Tiện, nhưng là nhật ký cảm xúc nằm trên máy, ai cầm máy đang mở cũng xem được. App không lưu.
- **Loại tin riêng cho sticker.** Trường `sticker` nằm trong bản mã nên không lộ ngay, nhưng nếu hộp dài hơn tin thường thì server đếm được. Sticker ở đây chỉ là tin chữ có đúng một emoji: hộp dài bằng tin "ừ".

## Dữ liệu từ máy kia vẫn là dữ liệu lạ

- Chữ trong tin chỉ dùng để **tra bảng**, không bao giờ ghép thành đường dẫn. Dùng `Object.hasOwn`, vì tra thẳng `STICKERS[text]` thì tin có chữ `constructor` sẽ trúng một thứ có sẵn trong mọi đối tượng JavaScript.
- Gửi 200 sticker liền nhau thì chỉ 5 hình mới nhất chuyển động.

## Test khóa lại

Phá thử từng lớp, mỗi lần một lớp:

- Tải từng hình khi cần: test ghi lại mọi yêu cầu mạng đỏ.
- Bỏ trần 5 hình: test dồn sticker đỏ.
- Bỏ 250 ms chờ: test "gõ ngang qua từ khóa thì dải không nháy" đỏ.

## iPhone giả lập bắt được điều Chromium bỏ sót

Gửi sticker xong thì bàn phím phải còn mở. Chặn `pointerdown` là đủ trên Chromium, nhưng trên iPhone bàn phím vẫn đóng. App phải tự gọi `focus()` sau khi gửi, như nút Gửi vẫn làm.

Script làm hình cũng từng giữ hai khung trống của 🎂, nên có lúc dải gợi ý hiện một nút không có gì. Test giờ kiểm khung đầu của mọi hình.

## Giới hạn

- Server vẫn biết giờ gửi và số tin.
- Từ khóa so theo bảng, không hiểu câu. "Không vui" thì không gợi ý, còn câu mỉa thì app không biết.
- Hình là Noto Animated Emoji của Google, giấy phép CC BY 4.0, chép sẵn vào repo nên lúc chạy không gọi Google.
