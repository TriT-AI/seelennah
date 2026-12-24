# 20. Chữ đang gõ dở, và gửi từ vừa học

## Giữ nháp: tiện hơn, nhưng thêm một chỗ cất bí mật

Đổi tab thì màn bị tháo, chữ đang gõ mất. Trong số đó có token AI và CV, nên nơi cất nháp mới là một chỗ bí mật nằm lại.

| Mối đe dọa | Cách chặn |
|---|---|
| Kẻ đọc được kho của trình duyệt (máy bị lấy, XSS đọc localStorage) | Nháp chỉ ở bộ nhớ (`src/client/kept.ts`), không ghi localStorage hay IndexedDB. Test e2e dò hai kho này |
| Người dùng kế tiếp trên cùng máy, trang chưa tải lại | Đăng xuất, xóa tài khoản, xóa dữ liệu Tìm việc đều gọi `forgetKept` |
| Nháp cũ đè lên dữ liệu máy khác vừa sửa | Mỗi nháp nhớ nó được sửa từ bản nào; bản gốc đổi thì bỏ nháp. Lỗi này test sẵn có bắt được |

Bài học: "cache cho tiện" nào cũng cần trả lời ba câu: nằm ở đâu, ai xóa, khi nào nó cũ.

## Gửi từ cho người kia

Đi như tin nhắn chữ thường (`📖 das Brot: bánh mì` kèm câu tự đặt), nên không thêm trường mới vào giao thức, không thêm đường nào cho dữ liệu lạ vào máy người nhận. Người kia biết bạn vừa học từ đó, vì bạn chủ động bấm gửi.

Server vẫn chỉ thấy bản mã. Gói giọng đọc tải cả ngôn ngữ một lần, nên tự phát tiếng không cho server biết bạn đang học từ nào.
