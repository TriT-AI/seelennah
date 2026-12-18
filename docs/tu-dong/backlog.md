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

Mục tiêu chung của 4 mục dưới (chủ dự án, 2026-12-18): mở app lên là thấy như một app iOS gốc được làm riêng cho iPhone. Không có khoảng trống vô nghĩa giữa các nội dung, mọi chuyển động đều mượt. Mỗi mục là 1 PR, đo bằng con số trên 375×667, 390×844 và 440×956, theo cách đo trong `cai-thien.md` (mục UI/UX).

- [-] **Home gọn trên iPhone** (chủ dự án, 2026-12-18): đo khoảng trống dọc giữa các khối của màn Home (`src/client/screens/Home.tsx`). Khoảng nào lớn hơn nhịp chung của app mà không có lý do thì thu lại, để nội dung chính nằm trọn trong màn đầu tiên ở 375×667 mà không phải cuộn. Công: vừa. Không tái hiện được (Cải thiện, 2026-12-18): đo màn Home chưa có cặp bằng Playwright (Chromium, `isMobile`, chế độ standalone), `.page` có `scrollHeight == clientHeight` ở cả 3 cỡ, không cuộn dọc lẫn ngang. Khoảng hở giữa các khối là khối `.intro` (`styles.css:107`, `flex: 1` + `justify-content: center`) đặt hình hai quả cầu ở giữa phần còn trống, nên chủ ý và co giãn theo chiều cao màn; còn khoảng giữa các khối bên dưới đã đều 16 px (`.stack`). Bảng đo (px, trên-dưới của từng khối): 375×667: header 12–60, quả cầu 134–258, thẻ ghép cặp 384–553, nút Học tiếng Đức 607–651 (hở trên quả cầu 74, dưới quả cầu tới thẻ 74, hở cuối 16). 390×844: quả cầu 223–347, thẻ 561–730, hở 163 và 163, nút cuối kết thúc ở 828. 440×956: quả cầu 279–403, thẻ 673–842, hở 219 và 219, nút cuối kết thúc ở 940. Nếu chủ dự án vẫn muốn bớt khoảng hở ở màn lớn (ví dụ giới hạn chiều cao tối đa của `.intro`, dồn nội dung lên trên), hãy ghi lại thành mục mới nêu rõ mong muốn.
- [ ] **Chat dùng hết chiều cao** (chủ dự án, 2026-12-18): trong `Chat.tsx`, header, khung tin và ô nhập không bị hở trên dưới. Tôn trọng safe area (tai thỏ, thanh home), nhưng không cộng padding hai lần. Khi bàn phím mở, ô nhập dính sát phía trên bàn phím. Công: vừa.
- [ ] **Nhịp khoảng cách chung** (chủ dự án, 2026-12-18): CSS đang dùng nhiều số lẻ (4, 6, 8, 9, 10, 12, 14 px). Gom về một thang biến CSS (ví dụ 4/8/12/16/24) và áp dụng cho từng màn, để khoảng cách đều nhau như app iOS. Không đổi bố cục ngoài việc làm đều. Công: vừa.
- [ ] **Chuyển động kiểu iOS** (chủ dự án, 2026-12-18): chuyển màn, mở bảng (sheet) và tin mới hiện ra dùng đường cong và thời lượng gần với iOS (khoảng 0,3–0,5 giây, có đà dừng mềm). Chỉ dùng `transform` và `opacity` để không làm layout chạy lại. Tôn trọng `prefers-reduced-motion`. Công: vừa.

## Cần chủ dự án duyệt

<!-- Bot ghi vào đây. Mẫu:
- **<tên ngắn>** (<task>, <ngày>): <vấn đề hoặc ý tưởng>. Bằng chứng: <file:dòng hoặc link>. Công: nhỏ / vừa / lớn.
-->

- **Rà passkey theo 15 kiểu tấn công của PASSKEYS-ATTACKER** (Nghiên cứu, 2026-12-13): bài USENIX Security '26 cho thấy passkey thường hỏng ở luồng thêm hoặc xóa passkey, ở session fixation, và ở challenge không gắn với phiên. UV đã được bắt buộc (`src/worker/auth.ts:60,123`). Phần còn phải kiểm: challenge chỉ dùng được một lần và gắn với đúng luồng hay không, ai được xóa passkey, phiên có được cấp mới sau khi đăng nhập không. Giúp người dùng: tài khoản khó bị chiếm hơn. Lộ dữ liệu cho server: không. Hợp với task Kiểm tra sâu, đọc từng dòng vì đụng đăng nhập. Nguồn: https://www.usenix.org/node/317888. Công: vừa.
- **Nâng hono 5.0.1 lên 5.0.2** (Nghiên cứu, 2026-12-13): bản vá, không có GHSA/CVE. Chỉ chặn route regex có named group và tham số tên `__proto__`, mà Seelennah không dùng cả hai (`src/worker/pairs.ts`). Không gấp, gộp được vào lần cập nhật dependency sau. Đụng `package.json`, nên chủ dự án duyệt. Nguồn: https://github.com/honojs/hono/releases/tag/v5.0.2. Công: nhỏ.
- **Đếm ngược tới ngày gặp nhau, được mã hóa** (Nghiên cứu, 2026-12-13): người dùng Couples Relief xin tính năng này. Với cặp đôi yêu xa, "còn 12 ngày nữa gặp" là lý do mở app mỗi ngày. Ngày gặp được mã hóa như tin nhắn, server chỉ thấy bản mã, còn việc đếm ngược tính ở máy. Giúp người dùng: có thêm một nghi thức nhỏ mỗi ngày. Lộ dữ liệu: không, nếu ngày gặp không bao giờ được gửi lên server ở dạng đọc được (kể cả qua thông báo đẩy). Nguồn: https://www.producthunt.com/products/couples-relief. Công: vừa.
- **Khôi phục từ máy còn đăng nhập của người kia** (Nghiên cứu, 2026-12-13): Couples Relief cho khôi phục khi còn mã, mã dự phòng, **hoặc một máy đang đăng nhập**. Seelennah hiện có hai đường khôi phục: mã khôi phục và passkey có PRF (`docs/protocol.md:5-24`). Nếu một người mất máy, passkey không được đồng bộ, và cũng mất mã khôi phục, thì máy của người kia có thể là đường thứ ba để họ lấy lại khóa: hai máy gặp nhau, quét QR, xác nhận bằng mắt. Đây là đề xuất để **thiết kế trước**, phải sửa `docs/protocol.md` trước khi viết code, và đụng crypto nên chủ dự án duyệt. Rủi ro cần cân: người kia (hoặc kẻ cầm máy người kia) chiếm được tài khoản. Nguồn: https://www.producthunt.com/products/couples-relief. Công: lớn.
<!-- Việc thuộc vùng nhạy cảm. -->
