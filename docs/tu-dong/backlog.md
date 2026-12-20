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

- [ ] **Test `touch.spec.ts:17` chập chờn trên WebKit** (chủ dự án, 2026-12-18): đỏ ở CI của #36, #42 và #43, cả ba PR đều không đụng CSS liên quan. Lỗi là `getComputedStyle(el).touchAction` trả về chuỗi rỗng, khả năng cao vì test đọc trước khi CSS tải xong. Tìm nguyên nhân thật rồi sửa test cho đúng; không nới điều test khẳng định (`pan-y pinch-zoom` trên `html`, `body`, `main`, `.intro`). Chạy test đó 20 lần liền trên WebKit để chứng minh hết chập chờn; nếu cloud không cài được WebKit thì ghi rõ và dựa vào CI. Công: nhỏ. (Cải thiện 2026-12-19: chưa làm được, WebKit không khởi động được trên cloud vì thiếu thư viện hệ thống, nên không tái hiện được; cần chạy ở máy có WebKit hoặc CI.)
- [x] **Test `flow.spec.ts:288` chập chờn trên Chromium** (chủ dự án, 2026-12-18): đỏ ở CI của #44, một PR chỉ đổi tài liệu, rồi xanh khi chạy lại. Dòng 297 khẳng định tin đang đọc không bị đẩy đi khi có tin mới chèn ở đáy (`toBeCloseTo(top, 0)`), và lần đỏ đó lệch hơn 0,5 px. Tìm xem là lỗi thật (khung tin có nhảy khi tin mới vào, ví dụ do chuyển động hay do neo cuộn) hay chỉ là test đo lúc chuyển động chưa xong. Nếu là lỗi thật thì sửa app, không nới test. Chạy test đó 20 lần liền để chứng minh. Công: nhỏ. (PR này: không phải lỗi app, là làm tròn nửa điểm ảnh, xem PR)

Mục tiêu chung của 4 mục dưới (chủ dự án, 2026-12-18): mở app lên là thấy như một app iOS gốc được làm riêng cho iPhone. Không có khoảng trống vô nghĩa giữa các nội dung, mọi chuyển động đều mượt. Mỗi mục là 1 PR, đo bằng con số trên 375×667, 390×844 và 440×956, theo cách đo trong `cai-thien.md` (mục UI/UX). "Vừa màn, không cuộn" là điều kiện tối thiểu, chưa phải mục tiêu: khoảng trống lớn mà không chứa gì vẫn là vấn đề, kể cả khi không phải cuộn.

- [x] **Home gọn trên iPhone** (chủ dự án, 2026-12-18, viết lại lần 2 sau PR #42): ở 440×956, khoảng trống trên và dưới khối quả cầu (`.intro` có `flex: 1`, `src/client/styles.css`) cộng lại gần nửa màn, rải ra giữa các khối. Ngưỡng cũ "tổng trống dưới 15%" đã bỏ: Home ít nội dung nên chỉ đạt được bằng cách kéo giãn khung rỗng (PR #42 đo được thẻ cao 499 px, trống khoảng 340 px bên trong). **Ngưỡng mới**, ở cả 375×667, 390×844 và 440×956: (1) thẻ và khối cao theo nội dung, không dùng `flex: 1` hay `min-height` để kéo giãn; phần đệm trong một thẻ được tính là của thẻ. (2) Trên cả màn chỉ được **tối đa một** khe lớn hơn 32 px: đó là chỗ duy nhất chứa phần chiều cao dư, không rải ra nhiều nơi. Khe này có thể ở mép trên, mép dưới, hoặc giữa hai cụm (ví dụ cụm header và quả cầu ở trên, cụm thẻ và nút ở vùng ngón cái phía dưới như app iOS gốc). Cho quả cầu lớn thêm để thu nhỏ khe này cũng được. (3) Mọi khe còn lại không lớn hơn 32 px, cả giữa hai khối liền nhau lẫn giữa hai phần liền nhau bên trong một thẻ (`.pair-card > *`). Test phải kiểm cả ba điều trên. Vẫn phải vừa màn 375×667 mà không cuộn. Ghi bảng trước và sau theo cách đo mới. Công: vừa. (PR #42)
- [ ] **Chat dùng hết chiều cao** (chủ dự án, 2026-12-18): trong `Chat.tsx`, header, khung tin và ô nhập không bị hở trên dưới. Tôn trọng safe area (tai thỏ, thanh home), nhưng không cộng padding hai lần. Khi bàn phím mở, ô nhập dính sát phía trên bàn phím. Công: vừa.
- [ ] **Nhịp khoảng cách chung** (chủ dự án, 2026-12-18): CSS đang dùng nhiều số lẻ (4, 6, 8, 9, 10, 12, 14 px). Gom về một thang biến CSS (ví dụ 4/8/12/16/24) và áp dụng cho từng màn, để khoảng cách đều nhau như app iOS. Không đổi bố cục ngoài việc làm đều. Công: vừa.
- [ ] **Chuyển động kiểu iOS** (chủ dự án, 2026-12-18; phần chuyển màn đã xong ở PR thanh điều hướng): đã có thanh điều hướng 44pt với tiêu đề lớn thu vào khi cuộn, chuyển màn push/pop (`src/client/nav.ts`, `::view-transition-*` trong `styles.css`), mục gập mở từ từ. **Còn lại:** bảng trượt (sheet) mở và đóng theo đường cong `--ease-ios` thay vì `ease-out`/`ease-in`, tin nhắn mới hiện ra mềm như iMessage, và chỗ nào còn đổi trạng thái "bụp một cái" (ví dụ thông báo lỗi, nút đổi chữ). Mở màn mới thì dùng `push()`/`pop()` trong `nav.ts`, đừng gọi thẳng `setState`. Chỉ dùng `transform` và `opacity`, tôn trọng `prefers-reduced-motion`. Công: vừa.

## Cần chủ dự án duyệt

<!-- Bot ghi vào đây. Mẫu:
- **<tên ngắn>** (<task>, <ngày>): <vấn đề hoặc ý tưởng>. Bằng chứng: <file:dòng hoặc link>. Công: nhỏ / vừa / lớn.
-->

- **Rà passkey theo 15 kiểu tấn công của PASSKEYS-ATTACKER** (Nghiên cứu, 2026-12-13): bài USENIX Security '26 cho thấy passkey thường hỏng ở luồng thêm hoặc xóa passkey, ở session fixation, và ở challenge không gắn với phiên. UV đã được bắt buộc (`src/worker/auth.ts:60,123`). Phần còn phải kiểm: challenge chỉ dùng được một lần và gắn với đúng luồng hay không, ai được xóa passkey, phiên có được cấp mới sau khi đăng nhập không. Giúp người dùng: tài khoản khó bị chiếm hơn. Lộ dữ liệu cho server: không. Hợp với task Kiểm tra sâu, đọc từng dòng vì đụng đăng nhập. Nguồn: https://www.usenix.org/node/317888. Công: vừa.
- **Nâng hono 5.0.1 lên 5.0.2** (Nghiên cứu, 2026-12-13): bản vá, không có GHSA/CVE. Chỉ chặn route regex có named group và tham số tên `__proto__`, mà Seelennah không dùng cả hai (`src/worker/pairs.ts`). Không gấp, gộp được vào lần cập nhật dependency sau. Đụng `package.json`, nên chủ dự án duyệt. Nguồn: https://github.com/honojs/hono/releases/tag/v5.0.2. Công: nhỏ.
- **Đếm ngược tới ngày gặp nhau, được mã hóa** (Nghiên cứu, 2026-12-13): người dùng Couples Relief xin tính năng này. Với cặp đôi yêu xa, "còn 12 ngày nữa gặp" là lý do mở app mỗi ngày. Ngày gặp được mã hóa như tin nhắn, server chỉ thấy bản mã, còn việc đếm ngược tính ở máy. Giúp người dùng: có thêm một nghi thức nhỏ mỗi ngày. Lộ dữ liệu: không, nếu ngày gặp không bao giờ được gửi lên server ở dạng đọc được (kể cả qua thông báo đẩy). Nguồn: https://www.producthunt.com/products/couples-relief. Công: vừa.
- **Khôi phục từ máy còn đăng nhập của người kia** (Nghiên cứu, 2026-12-13): Couples Relief cho khôi phục khi còn mã, mã dự phòng, **hoặc một máy đang đăng nhập**. Seelennah hiện có hai đường khôi phục: mã khôi phục và passkey có PRF (`docs/protocol.md:5-24`). Nếu một người mất máy, passkey không được đồng bộ, và cũng mất mã khôi phục, thì máy của người kia có thể là đường thứ ba để họ lấy lại khóa: hai máy gặp nhau, quét QR, xác nhận bằng mắt. Đây là đề xuất để **thiết kế trước**, phải sửa `docs/protocol.md` trước khi viết code, và đụng crypto nên chủ dự án duyệt. Rủi ro cần cân: người kia (hoặc kẻ cầm máy người kia) chiếm được tài khoản. Nguồn: https://www.producthunt.com/products/couples-relief. Công: lớn.
<!-- Việc thuộc vùng nhạy cảm. -->
