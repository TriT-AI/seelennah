# Backlog cho task tự động

Chủ dự án đã duyệt sẵn mọi việc bình thường (quyết định ngày 2026-12-12, vì đây là app thử nghiệm). Vì vậy bot ghi thẳng vào **Đã duyệt**, và task Cải thiện làm lần lượt từ trên xuống.

Riêng việc đụng **vùng nhạy cảm** thì bot ghi vào **Cần chủ dự án duyệt**, không ghi vào Đã duyệt. Vùng nhạy cảm gồm: `src/crypto`, `docs/protocol.md`, CSP (`public/_headers`), đăng nhập và passkey, dependency, và mọi chỗ gửi dữ liệu ra ngoài (domain mới, thông báo đẩy, log). Muốn bot làm việc đó thì chủ dự án chuyển nó lên Đã duyệt và thêm chữ `(chủ dự án duyệt)` vào cuối dòng.

Khi review PR của bot: PR nào tự thêm `(chủ dự án duyệt)`, hoặc ghi việc thuộc vùng nhạy cảm vào Đã duyệt, thì đóng, đừng merge.

Mẫu một mục:

```
- [ ] **<tên ngắn>** (<task>, <ngày>): <vấn đề, viết bằng lời của bot>. Bằng chứng: <file:dòng hoặc link>. Công: nhỏ / vừa / lớn.
```

## Đã duyệt

<!-- Mục trên cùng chưa có [x] được làm trước. Làm xong thì đổi thành [x] và ghi số PR. -->

## Cần chủ dự án duyệt

<!-- Việc thuộc vùng nhạy cảm. -->
