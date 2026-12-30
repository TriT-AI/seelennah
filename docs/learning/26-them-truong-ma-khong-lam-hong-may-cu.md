# Bài 26: Thêm dữ liệu mà không làm hỏng máy chạy app cũ

## Vấn đề

CV và thư đã xong, nhưng nơi để nộp là tin gốc, và màn Xuất file không có đường tới đó. Mở lại bản soạn hôm sau thì app còn không nhớ bản đó viết cho tin nào.

Bài 22 đã cố ý không lưu link vào bản soạn: `parseDraft` từ chối trường lạ, nên máy còn chạy app cũ sẽ báo "không đọc được" và mời xóa bản soạn. Nghiêm với dữ liệu lạ là đúng, nhưng cái giá là khó thêm trường mới.

**Cách làm:** để link ở ô `settings`. App cũ đọc ô này dù bên trong có gì, và chưa bao giờ ghi vào nó. Ô này cũng được mã hóa bằng khóa Tìm việc, nên server vẫn không biết bạn soạn cho tin nào.

## Mối đe dọa

**Ai:** kẻ sửa được dữ liệu đã lưu (chiếm được một máy của bạn, hay một bản app lỗi). **Muốn gì:** CV đầy đủ, có địa chỉ và số điện thoại. **Cách nào:** đổi link để "Mở tin gốc để nộp" dẫn tới trang giả. Đây là lúc nguy hiểm nhất, vì bạn đang sắp tải CV lên.

- Link đọc từ ô phải qua đúng luật của tin vừa tìm: `https`, đúng host của nguồn, không cổng, không `user@`. Đã mở được hộp chỉ chứng minh hộp do khóa của bạn tạo ra, không chứng minh nội dung an toàn.
- Tin tự dán thì không có nút nào. App không nhặt link từ chữ của tin, vì chữ đó là của người lạ.
- Trang mở ra không biết bạn tới từ đâu (`noreferrer`) và không điều khiển lại được app (`noopener`).

**Mục hỏng thì bỏ riêng.** Ô `settings` không đọc được sẽ khóa cả Tìm việc. Một đường tắt không đáng giá đó, nên link hỏng chỉ mất nút, không mất app.

## Tự thử phá

- Bỏ bước kiểm link khi đọc: 7 test đỏ.
- Chỉ nhớ tin trong phiên đang mở: test mở lại bản soạn đỏ.
- Gỡ nút khỏi thanh dưới: test đỏ vì nút phải nằm trong màn hình, không phải cuộn đi tìm.

## Giới hạn

- Host đúng chưa chắc tin là thật: ai cũng có thể đăng tin giả lên trang việc làm. Vẫn phải tự nhìn trang trước khi tải CV lên.
- Bản soạn làm trước bản cập nhật này không có link, trừ khi mở lại nó từ chính tin đó.
