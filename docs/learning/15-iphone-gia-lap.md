# Bài 15: Thử trên iPhone mà không mở cửa sau

## Việc cần làm

Playwright chạy WebKit trên máy tính, không phải iPhone: không có bàn phím iOS, bảng passkey, màn hình chính hay bảng chia sẻ. Giờ `npm run iphone` chạy iPhone Simulator của Apple trên máy Mac (lúc đầu chạy cả trên GitHub, đã bỏ vì hay hết máy), và XCUITest chạm vào nó như ngón tay: mở Safari, cài app lên màn hình chính, mở từ icon, tạo passkey bằng Face ID giả lập, soạn thư, mở bảng chia sẻ.

## Mối đe dọa: chính bộ test

- **Cửa sau.** Cách dễ nhất để test là thêm "chế độ test" vào app: bỏ passkey, AI giả. Nhưng code đó lên cả bản thật, và ai tìm ra cũng dùng được. Nên app không đổi dòng nào. AI giả nằm ở một proxy đứng trước server test (`ios/server.mjs`), chỉ nghe ở `127.0.0.1`.
- **Lộ dữ liệu.** Repo public, và ảnh hay được dán vào PR. Mọi tên, CV, token trong hành trình đều là giả.
- **Khóa chứng chỉ.** Khóa của HTTPS test được tạo mới mỗi lượt, để ngoài thư mục tải lên. Khóa của CA bị xóa ngay sau khi ký, và chỉ iPhone ảo tin CA đó, máy Mac thì không.

## Vì sao cần HTTPS

Trên `http://localhost`, WebKit bỏ cookie phiên, và app báo "Phiên đăng nhập đã hết". Cookie của app là `__Host-session` với cờ `Secure`: chỉ đi qua kết nối mã hóa, chỉ thuộc đúng một tên miền. Chromium coi `localhost` là ngoại lệ, WebKit thì không. Bỏ `Secure` cho test chạy là sai hướng: test phải theo app, không phải app theo test.

## Những lần đoán sai

1. Màn có thẻ "Bật passkey trước đã", và trình duyệt trả lời "không có passkey". Kết luận vội: máy ảo không có passkey. Thực ra bảng passkey của iOS **đang mở**, chỉ là test tìm nút trong sai app: bảng đó thuộc hệ thống, không thuộc trang web. Ảnh chụp cả màn hình cho thấy ngay. Đây cũng là lý do app chỉ dùng câu trả lời đó để hướng dẫn, không để chặn.
2. Tên thành "AnT". Không phải lỗi gõ: bàn phím che nút "Tạo bằng passkey", nên cú chạm trúng phím T. Test nói "đã bấm nút", ảnh nói "đã bấm phím".

Bài học: test xanh hay đỏ chỉ là một câu trả lời, ảnh mới là bằng chứng.

## Một chỗ chưa sửa được: iOS mời lưu token

iOS 27 coi màn "Kết nối AI" là form đăng nhập, và mời lưu token vào ứng dụng Mật khẩu. Bấm "Save" là token có thêm một bản sao ngoài tầm nút xóa của app. Đã thử trên iPhone giả lập, cả ba đều vẫn bị mời:

1. `autocomplete="one-time-code"` (`"off"` có sẵn cũng không ăn thua).
2. Ô mật khẩu lúc gõ, đổi thành ô chữ lúc gửi.
3. Luôn là ô chữ, che chấm bằng `-webkit-text-security`.

Cách 3 còn làm app yếu đi: ở ô mật khẩu thật, iOS không cho bàn phím bên thứ ba chạy, ở ô chữ thì có. Nên giữ ô mật khẩu. Một cách sửa không có tác dụng mà lại bỏ mất một lớp bảo vệ thì phải trả về như cũ, đừng để lại "cho chắc".

## Thử phá

Đổi `secure: true` thành `false` trong `src/worker/session.ts` rồi chạy `npm test`: test nào đỏ? Tiền tố `__Host-` còn giúp gì khi thiếu `Secure`? (Gợi ý: trình duyệt từ chối hẳn cookie đó.)
