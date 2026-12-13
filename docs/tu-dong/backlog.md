# Backlog cho task tự động

Task Cải thiện chỉ lấy việc ở phần **Đã duyệt**. Chỉ chủ dự án được chuyển việc từ Đề xuất lên Đã duyệt.

Khi review PR của bot: PR nào sửa phần Đã duyệt (ngoài việc đánh `[x]` cho đúng mục nó vừa làm) thì đóng, đừng merge.

## Đã duyệt

<!-- Chuyển mục từ Đề xuất lên đây khi muốn bot làm. Mục trên cùng được làm trước. -->

## Đề xuất

<!-- Bot ghi vào đây. Mẫu:
- **<tên ngắn>** (<task>, <ngày>): <vấn đề hoặc ý tưởng>. Bằng chứng: <file:dòng hoặc link>. Công: nhỏ / vừa / lớn.
-->

- **Rà passkey theo 15 kiểu tấn công của PASSKEYS-ATTACKER** (Nghiên cứu, 2026-12-13): bài USENIX Security '26 cho thấy passkey thường hỏng ở luồng thêm hoặc xóa passkey, ở session fixation, và ở challenge không gắn với phiên. UV đã được bắt buộc (`src/worker/auth.ts:60,123`). Phần còn phải kiểm: challenge chỉ dùng được một lần và gắn với đúng luồng hay không, ai được xóa passkey, phiên có được cấp mới sau khi đăng nhập không. Giúp người dùng: tài khoản khó bị chiếm hơn. Lộ dữ liệu cho server: không. Hợp với task Kiểm tra sâu, đọc từng dòng vì đụng đăng nhập. Nguồn: https://www.usenix.org/node/317888. Công: vừa.
- **Nâng hono 5.0.1 lên 5.0.2** (Nghiên cứu, 2026-12-13): bản vá, không có GHSA/CVE. Chỉ chặn route regex có named group và tham số tên `__proto__`, mà Seelennah không dùng cả hai (`src/worker/pairs.ts`). Không gấp, gộp được vào lần cập nhật dependency sau. Đụng `package.json`, nên chủ dự án duyệt. Nguồn: https://github.com/honojs/hono/releases/tag/v5.0.2. Công: nhỏ.
- **Đếm ngược tới ngày gặp nhau, được mã hóa** (Nghiên cứu, 2026-12-13): người dùng Couples Relief xin tính năng này. Với cặp đôi yêu xa, "còn 12 ngày nữa gặp" là lý do mở app mỗi ngày. Ngày gặp được mã hóa như tin nhắn, server chỉ thấy bản mã, còn việc đếm ngược tính ở máy. Giúp người dùng: có thêm một nghi thức nhỏ mỗi ngày. Lộ dữ liệu: không, nếu ngày gặp không bao giờ được gửi lên server ở dạng đọc được (kể cả qua thông báo đẩy). Nguồn: https://www.producthunt.com/products/couples-relief. Công: vừa.
- **Khôi phục từ máy còn đăng nhập của người kia** (Nghiên cứu, 2026-12-13): Couples Relief cho khôi phục khi còn mã, mã dự phòng, **hoặc một máy đang đăng nhập**. Seelennah hiện có hai đường khôi phục: mã khôi phục và passkey có PRF (`docs/protocol.md:5-24`). Nếu một người mất máy, passkey không được đồng bộ, và cũng mất mã khôi phục, thì máy của người kia có thể là đường thứ ba để họ lấy lại khóa: hai máy gặp nhau, quét QR, xác nhận bằng mắt. Đây là đề xuất để **thiết kế trước**, phải sửa `docs/protocol.md` trước khi viết code, và đụng crypto nên chủ dự án duyệt. Rủi ro cần cân: người kia (hoặc kẻ cầm máy người kia) chiếm được tài khoản. Nguồn: https://www.producthunt.com/products/couples-relief. Công: lớn.
