# Soạn CV và thư ngay từ tin tìm được

Ngày: 2026-12-23. Chủ dự án duyệt (chọn B, gộp một PR).

## Vấn đề
Tìm thấy tin trong app nhưng không tạo được CV/thư từ tin đó; phải tự dán vào "Soạn hồ sơ". Kết quả tìm chỉ giữ 1.000 ký tự mô tả; hộp "Việc mới" và bảng theo dõi không giữ mô tả.

## Quyết định
Mô tả đầy đủ (cắt ở 9.000 byte = MAX_AD_BYTES, nói rõ khi cắt) đi **kèm kết quả** tới máy. Không có API "xin mô tả tin X": server không biết người dùng chọn tin nào.

1. **Tìm việc:** server lưu mô tả mỗi tin một hàng D1 riêng (không nhét vào hàng đệm chung, trần 2 MB/hàng), chỉ đọc cho các tin khớp (tối đa 30). Nút "Soạn CV và thư cho tin này" tạo bản soạn ngay.
2. **Việc mới:** lượt chạy hằng ngày nén mô tả (CompressionStream) và niêm phong cùng tin; hộp đệm cỡ cố định mới để không lộ độ dài. Hộp cũ vẫn mở được.
3. **Đang theo dõi:** không giữ mô tả; nút mở màn dán tin, điền sẵn chức danh, công ty.

## Đe dọa
- Mô tả là chữ của người lạ: đi qua cùng bộ làm sạch và kiểm khuôn (`parseJobAd`), chỉ vẽ làm chữ, vào AI như dữ liệu.
- Server không học thêm gì về người dùng; không log; không gắn tin với người.
- Phóng to tài nguyên: trần byte mỗi tin, trần số hàng mô tả, dọn theo tin còn trong đệm; hạn mức D1 (100.000 hàng ghi/ngày), CPU gói miễn phí.

## Đo trước khi làm phần hộp
CPU của lượt chạy hằng ngày và của lần làm mới đệm. Số thật ngày 2026-12-23 (300 tin Arbeitnow): mô tả trung vị 4.572 byte, p90 9.094, max 20.632.
