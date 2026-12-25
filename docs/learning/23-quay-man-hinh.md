# Bài 23: Quậy màn hình, khi trò đùa điều khiển máy người khác

## Vấn đề

Nút chọc trước đây chỉ gửi một câu chữ cố định: đọc xong là hết. Giờ người gửi chọn đòn và giữ nút để nạp lực, người nhận dọn màn hình rồi được trả đũa. Nghĩa là **một tin nhắn làm máy người kia tự làm gì đó**, nên phải nghĩ như với mọi dữ liệu không đáng tin.

## Mối đe dọa

| Ai, muốn gì | Cách làm | Cách chặn |
|---|---|---|
| Máy người kia bị sửa, muốn treo máy này | Gửi "một triệu con mèo" | Tin chỉ mang tên đòn và mức 1 đến 3. Số vết bẩn tra bảng ở máy nhận (`PRANKS`), tối đa 26 |
| Như trên, muốn chèn chữ hay hình | Nhét vào `text`, hay thêm khóa lạ | `parsePrank` đòi đúng bốn khóa; chữ dựng từ trường |
| Người gửi quá tay | Gửi 50 cú lúc người kia vắng mặt | `nextPrank` chỉ lấy cú mới nhất, dưới 24 giờ, một lần |
| Người nhận không muốn chơi | | Nút Bỏ qua luôn có; công tắc tắt nằm ở máy, người gửi không được báo |
| Server tò mò | Đoán ai quậy ai | Trường nằm trong bản mã, cỡ hộp đệm 256 byte như mọi tin ngắn |

Bài học: **gửi ý định, đừng gửi mệnh lệnh.** "Mèo, mức 2" thì máy nhận còn quyền quyết định; "vẽ 9 hình ở các chỗ này" thì không.

## Thử phá

Trong `prank.ts`, đổi dòng kiểm `level` thành `typeof level !== "number"` rồi chạy `npx vitest run test/unit/room.test.ts`. Test "level khổng lồ" phải đỏ.
