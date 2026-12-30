# Sổ tay: Thử trên iPhone giả lập

iPhone thật của Apple ở dạng giả lập, Safari thật, passkey và bàn phím thật. **Chỉ chạy trên máy Mac của chủ dự án**, không chạy trên GitHub: máy Mac ở đó hay hết hoặc quá chậm, và mỗi lượt hỏng lại gửi mail làm phiền. GitHub chỉ chạy CI thường.

**Khi nào dùng:** PR đổi giao diện, đăng nhập, bàn phím, chia sẻ file, hay thứ Chromium không giả được. PR chỉ đổi server hay tài liệu thì không cần.

**Bạn chạy trên cloud (Linux)?** Bạn không mở được Simulator. Đừng tạo workflow macOS. Chạy `npm test` và `npm run e2e`, rồi ghi vào PR: "Chưa thử trên iPhone giả lập", kèm những màn cần xem. Đừng ghi "đạt".

## Các bước (trên Mac)

1. Lần đầu: mở Xcode một lần để đồng ý điều khoản, rồi `xcodebuild -downloadPlatform iOS`.
2. Tắt `npm run dev` (cùng cổng 4173), rồi `npm run iphone`. Khoảng 5 phút, kết quả ở `test-results/iphone/`.
   Đang sửa một chỗ thì chạy vài bước cho nhanh: `npm run iphone -- test1_Install test2_SignUp test5_Xtheme`. Trước khi mở PR vẫn chạy đủ. Xem bản tối thì thêm `LOOK=dark` ở đầu lệnh.
3. Đọc `BAO-CAO.md`, rồi **mở từng ảnh `.png`** theo số thứ tự. Báo cáo chỉ bắt được lỗi đo được; ảnh mới cho thấy màn có ổn không.
4. Có lỗi do PR của bạn thì sửa, chạy lại. Lỗi có sẵn từ trước thì ghi vào `backlog.md`.
5. Ghi vào PR: đã xem những màn nào, thấy gì, sửa gì.

## Nhìn gì trong ảnh

- Chữ: bị cắt, chồng nhau, sát mép, nằm dưới đồng hồ hay thanh dưới cùng.
- Bàn phím: có che ô đang gõ, hay nút phải bấm tiếp không.
- Nút: đủ to, nhìn là biết bấm được, nút chính nổi nhất.
- Trạng thái chờ và lỗi: có chữ nói đang làm gì không.
- Màn trắng hoặc xám trơn: trang chưa tải hoặc tiến trình web đã chết. Xem `webkit.log`, `may.log`, `server.log`.

## Đọc kết quả hỏng

| Thấy | Thường là |
|---|---|
| `NN-HONG.png` | Màn đúng lúc test dừng. File `.txt` cùng tên là cây giao diện. |
| `CHAM HUT` | Cú chạm rơi vào lúc màn đang vẽ. Lặp lại nhiều lần thì coi là lỗi thật. |
| `TRANG CHET` | Tiến trình web chết. Gặp hai lượt liền thì điều tra app. |
| `LUU MAT KHAU` | iOS 27 mời lưu token AI như mật khẩu. Chưa có cách chặn, nên dòng này luôn có. Đã thử gì: bài học 15. |
| `PASSKEY không có bảng` | iOS không hiện bảng Face ID trong 30 giây. Chạy lại một lần; vẫn vậy thì xem `passkey.log`. |
| `PRF LUC TAO` | Máy có trả bí mật ngay lúc tạo passkey không. "không" thì app quét thêm một lần, vẫn đúng. |
| `CHO XEM` | Số chỗ người dùng phải kiểm tra trước khi lưu được. Chỉ là số đo, không phải lỗi. |
| Chữ nút không thấy | App đổi chữ: sửa `ios/UITests/Journey.swift` cho khớp. |

## Thêm hành trình

Viết trong `ios/UITests/Journey.swift` bằng `tap`, `see`, `fill`, `shot` (định nghĩa ở `Phone.swift`). Test chạy theo thứ tự tên và nối tiếp nhau trên cùng một máy. AI giả và tin tuyển dụng giả nằm trong `ios/server.mjs`: thêm khuôn trả lời mới thì thêm ở đó.

## Luật

- Chỉ dùng tên, CV, token, email giả: ảnh hay được dán vào PR, mà repo thì public.
- Không thêm cờ test, cửa sau hay nới bảo vệ trong `src/` để test dễ chạy. Cần giả thứ gì thì giả ở `ios/server.mjs`.

## Chưa thử được

Thông báo đẩy, camera quét QR, rung, và tốc độ thật. Phải thử trên iPhone thật.
