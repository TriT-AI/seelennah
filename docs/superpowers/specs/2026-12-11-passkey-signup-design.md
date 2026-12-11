# Thiết kế: người mới tạo được tài khoản, và biết cách bật passkey

- Ngày: 2026-12-11
- Trạng thái: đã duyệt

**[Chủ dự án]** là điều chủ dự án đã quyết. Phần còn lại là đề xuất đã được duyệt.

## Mục đích

- Người mới tinh tạo được tài khoản ngay, không bị mời quét QR hay cắm khóa USB. [Chủ dự án]
- Máy chưa bật passkey thì app nhận ra hệ máy và chỉ cách bật. [Chủ dự án]
- Gọi đúng tên: "passkey", không phải "Face ID". [Chủ dự án]

**Không làm:** bật passkey hộ người dùng (web không được phép), tạo tài khoản không cần passkey.

**Coi là thất bại nếu:** người mới bị chặn vì app đoán sai, hoặc passkey của tài khoản nằm nhầm trên máy người khác.

## Nguyên nhân

"Tạo tài khoản mới" gọi `credentials.get()` để thử passkey cũ. Máy chưa có passkey nào thì hệ điều hành chỉ còn cách mời quét QR hoặc cắm khóa USB.

## Mối đe dọa

| Ai | Làm gì | Chặn |
|---|---|---|
| Người quét hộ mã QR lúc tạo tài khoản | Passkey nằm trên máy họ, họ vào được tài khoản mãi mãi | Lúc tạo chỉ nhận passkey của chính máy này |
| Người tốt bụng quét hộ QR lúc đăng nhập | Vô tình đưa tài khoản *của họ* sang máy kia | Không gọi bảng QR khi tạo mới; lúc đăng nhập thì nhắc đừng nhờ quét |
| Web lạ dò xem bạn từng dùng trang nào | Phân biệt "hủy" với "không có passkey" | Trình duyệt chặn sẵn. App chấp nhận không biết chắc |

## Các cách đã cân nhắc

| Việc | Các cách | Chọn |
|---|---|---|
| Tránh trùng tài khoản | Thử `get()` trước; hỏi "đã có tài khoản chưa?"; gợi ý trên bàn phím | **Gợi ý trên bàn phím**: không có passkey thì không hiện gì. Đổi lại, ai bỏ qua có thể lỡ tạo tài khoản thứ hai. Thay mục 4 của bản thiết kế đăng nhập [Chủ dự án] |
| Máy chưa bật passkey | Chặn; chỉ sửa câu báo lỗi; đoán rồi hướng dẫn | **Đoán rồi hướng dẫn, không chặn.** Trình duyệt có thể báo sai [Chủ dự án] |
| Tên gọi | Face ID; Apple passkey; mã khóa; passkey | **Passkey.** Face ID chỉ là cách mở passkey; Apple không có tên "Apple passkey"; "mã khóa" dễ lẫn với "mã khôi phục" |

## Người dùng thấy gì

- **Màn chào:** "Đăng nhập bằng passkey", "Tạo tài khoản mới", "Dùng mã khôi phục".
- **Tạo tài khoản mới:** vào thẳng ô nhập tên. Nút "Tạo bằng passkey", kèm dòng "iPhone gọi là mã khóa, xác nhận bằng Face ID."
- **Cách bật passkey:** một mục mở ra được, ngay trong màn. Tự mở sẵn khi máy báo chưa có passkey; hiện ra khi thao tác passkey hỏng. Nội dung theo hệ máy: iPhone/iPad, Android, Mac, Windows, khác. Nhận biết ngay trên máy, không gửi đi đâu.
- **Đăng nhập không được:** nhắc mã QR nghĩa là máy này chưa có passkey, đừng nhờ máy người khác quét.
- **Đổi chữ:** mọi chỗ là "passkey", trừ màn khóa vẫn "Mở bằng Face ID".

## Thử trên iPhone thật trước khi merge

- [ ] Máy mới tinh: tạo tài khoản không thấy QR.
- [ ] Tắt Mật khẩu & Chuỗi khóa iCloud: app tự mở hướng dẫn chưa, iPhone hiện gì, các mục trong Cài đặt có đúng tên không.
- [ ] Máy đã có tài khoản: bàn phím có gợi ý passkey trong app trên màn hình chính không.
- [ ] Cài đặt → Cài đặt chung → Tự động điền: tắt đi thì sao. Có ảnh hưởng thì thêm vào hướng dẫn.
