# Lần đầu dùng app: giao diện cũng là bảo mật

Mỗi bài theo khuôn của `01-bai-hoc-bao-mat.md`: chặn ai, chặn thế nào, hỏng khi nào, và một cách **tự thử phá**. Phá xong thì chạy `git checkout src e2e` để trả code về như cũ.

## 1. User agent chỉ để chỉ đường, không để chặn

- **Chuyện gì:** app đọc `navigator.userAgent` để đoán người dùng đang ở trong Zalo, Messenger hay Safari, và Safari bản nào.
- **Vì sao không chặn:** user agent là chữ do trình duyệt tự khai. Ai cũng sửa được, các app nhúng trình duyệt thì mỗi bản ghi một kiểu. Đoán sai mà chặn thì người dùng thật kẹt ở ngoài. Vì vậy mọi nhánh đều có lối thoát: "Không mở được?", "Chép link", "Không thấy nút ⋯? Mở bằng Safari.".
- **Vì sao không gửi lên server:** biết người dùng xài app gì, iOS bản nào cũng là một mẩu thông tin về họ, mà server không cần nó. Dữ liệu không gửi đi thì không bao giờ bị lộ.
- **Thử phá:** trong `src/client/platform.ts`, đảo thứ tự sao cho Facebook được dò trước Messenger. Chạy `npx vitest run test/unit/platform.test.ts`. Người dùng Messenger sẽ thấy chữ gì?

## 2. Nút "Mở Safari" và lỗi chuyển hướng mở (open redirect)

- **Chặn ai:** kẻ gửi link `seelennah…/?u=https://trang-gia` qua Zalo, mong nút "Mở Safari" đưa nạn nhân sang trang giả để lừa lấy mã khôi phục.
- **Thế nào:** địa chỉ của nút chỉ dựng từ `location.host` (`safariLink(host)`). Query và hash không bao giờ được đọc. "Chép link" cũng chỉ chép `location.origin`.
- **Bài học chung:** đích chuyển hướng không được lấy từ dữ liệu mà người khác kiểm soát được, ví dụ URL, tham số hay tin nhắn. Đây là lỗi *open redirect*, thường bị dùng làm bước đầu của lừa đảo, vì link trông như của trang thật.
- **Thử phá:** đổi `safariLink(location.host)` thành `safariLink(new URLSearchParams(location.search).get("u") ?? location.host)`. Chạy `npx playwright test e2e/onboarding.spec.ts`. Test nào đỏ, và nó bắt đúng kịch bản kẻ gửi link giả không?

## 3. Người mới không bao giờ đi qua đường đăng nhập

- **Chặn ai:** "người tốt bụng quét hộ QR". Máy chưa có passkey mà bị hỏi passkey bắt buộc thì iPhone mời quét QR. Người bên cạnh quét giúp là vô tình đưa tài khoản *của họ* sang máy này.
- **Thế nào:** nút chính là "Bắt đầu" (tạo mới). Đăng nhập nằm sau "Tôi đã có tài khoản". Khi hỏng, bảng cứu hiện nút để đi tiếp, không bắt người dùng đọc một đoạn văn.
- **Vì sao vẫn giữ "Thử lại" dù nó có thể hiện QR:** người dùng hay lỡ tay hủy, hoặc vừa bật passkey xong. Dòng nhắc "Thấy mã QR thì đừng nhờ ai quét." nằm ngay phía trên nút. Đây là đánh đổi giữa tiện và an toàn, do chủ dự án quyết.
- **Người cũ bị đăng xuất thì ngược lại:** máy còn khóa thì nút chính là "Tôi đã có tài khoản". "Bắt đầu" sẽ ghi đè khóa đang có trên máy, nên không được là đường nổi bật nhất.
- **Thử phá:** trong `Welcome.tsx`, cho nút "Bắt đầu" gọi `signIn()` thay vì sang màn Tên. Chạy `npx playwright test e2e/onboarding-flow.spec.ts`. Test "không bị hỏi passkey bắt buộc" có đỏ không?

## 4. Tin mời không chứa bí mật

- **Chặn ai:** bất kỳ ai đọc được tin Zalo, kể cả chính Zalo.
- **Thế nào:** tin mời là một câu cố định cộng địa chỉ app. Mã mời có bí mật, chỉ đi qua QR, khi hai người ở cạnh nhau hoặc đang gọi điện.
- **Thử phá:** trong `src/client/share.ts`, nối thêm một chuỗi bất kỳ vào `url`. Chạy `npx vitest run test/unit/share.test.ts`.

## 5. Hai lần tải lại chạy đua: kết quả cũ không được ghi đè kết quả mới

- **Chặn gì:** màn hình nói sai về chuyện vừa xảy ra. Tự đăng xuất mà app báo "Bạn đã bị đăng xuất", hù người dùng rằng có người khác đã vào tài khoản. Hai nút còn đổi chỗ ngay dưới ngón tay, nên định bấm "Tôi đã có tài khoản" lại bấm trúng "Bắt đầu".
- **Vì sao xảy ra:** đăng xuất làm hai việc cùng lúc. Server đóng phòng chat, phòng chat gọi `reload()`. Nút Đăng xuất xóa khóa rồi cũng gọi `reload()`. Lần của phòng chat đọc khóa *trước* khi bị xóa, nên nó nghĩ "máy còn khóa, mà hết phiên" và kết luận là bị đăng xuất ngoài ý muốn. Lần nào về sau thì thắng, và thứ tự về phụ thuộc mạng.
- **Thế nào:** mỗi lần `reload()` lấy một số thứ tự. Chỉ lần bắt đầu sau cùng được đổi màn hình, vì nó đọc trạng thái mới nhất. Lần cũ về muộn thì bị bỏ.
- **Bài học:** câu hỏi "server có nhận đúng không" chưa đủ. Phải hỏi thêm "khi hai việc đúng chạy chồng lên nhau thì sao". Lỗi kiểu này chỉ hiện chập chờn: test bắt được nó bằng cách cố ý giữ phản hồi lại cho tới khi thứ tự xấu chắc chắn xảy ra.
- **Thử phá:** trong `src/client/App.tsx`, xóa dòng `if (mine === latest.current)` để mọi lần tải lại đều được đổi màn hình. Chạy `npx playwright test e2e/flow.spec.ts`. Test "đã có passkey mà bấm tạo mới" phải đỏ.
