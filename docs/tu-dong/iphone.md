# Sổ tay: Thử trên iPhone giả lập

Cloud của bạn chạy Linux, không mở được iPhone Simulator. Máy Mac của GitHub Actions làm việc đó: iPhone thật của Apple ở dạng giả lập, Safari thật, passkey và bàn phím thật. Bạn gọi nó, tải ảnh về, rồi **tự xem ảnh**.

**Khi nào dùng:** PR đổi giao diện, đăng nhập, bàn phím, chia sẻ file, hay thứ Chromium không giả được. PR chỉ đổi server hay tài liệu thì không cần. Mỗi lượt khoảng 15 phút, nên chạy `npm test` và `npm run e2e` trước.

## Các bước

1. Đẩy nhánh, mở PR, gắn nhãn `iphone`: `gh pr edit <số> --add-label iphone`. Không có `gh` thì gắn nhãn bằng công cụ GitHub bạn có. Từ đó mỗi lần đẩy code sẽ tự chạy lại.
2. Đợi lượt chạy tên **iPhone**: `gh run list --workflow iphone.yml --branch <nhánh>`, rồi `gh run watch <id>`.
3. **Bị hủy sau 15 phút mà không có bước nào chạy** là GitHub hết máy Mac, không phải lỗi code. Chạy lại bằng `gh run rerun <id>`, tối đa 4 lần. Vẫn không được thì ghi vào PR "iPhone: không chạy được, vì GitHub hết máy". Đừng ghi "đạt".
4. Tải kết quả: `gh run download <id> -D /tmp/iphone`.
5. Đọc `BAO-CAO.md`, rồi **mở từng ảnh `.png`** theo số thứ tự. Báo cáo chỉ bắt được lỗi đo được; ảnh mới cho thấy màn có ổn không.
6. Có lỗi do PR của bạn thì sửa, đẩy lên, xem lại. Lỗi có sẵn từ trước thì ghi vào `backlog.md`.
7. Ghi vào PR: đã xem những màn nào, thấy gì, sửa gì, id lượt chạy.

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
| `TRANG CHET` | Tiến trình web chết. Máy GitHub rất yếu nên có thể do máy; gặp hai lượt liền thì điều tra app. |
| `LUU MAT KHAU` | iOS 27 mời lưu token AI như mật khẩu. Chưa sửa trong app thì dòng này luôn có. |
| `PASSKEY không có bảng` | iOS không hiện bảng Face ID trong 30 giây. Trên máy GitHub thường là do chậm. |
| Chữ nút không thấy | App đổi chữ: sửa `ios/UITests/Journey.swift` cho khớp. |

## Thêm hành trình

Viết trong `ios/UITests/Journey.swift` bằng `tap`, `see`, `fill`, `shot` (định nghĩa ở `Phone.swift`). Test chạy theo thứ tự tên và nối tiếp nhau trên cùng một máy. AI giả nằm trong `ios/server.mjs`: thêm khuôn trả lời mới thì thêm ở đó.

## Luật

- Repo public nên **ảnh và log cũng public**. Chỉ dùng tên, CV, token, email giả.
- Không thêm cờ test, cửa sau hay nới bảo vệ trong `src/` để test dễ chạy. Cần giả thứ gì thì giả ở `ios/server.mjs`.
- Không biến nó thành check bắt buộc: GitHub hết máy Mac thì mọi PR sẽ kẹt.

## Chưa thử được

Thông báo đẩy, camera quét QR, rung, và tốc độ thật. Phải thử trên iPhone thật.

## Trên Mac có Xcode

`npm run iphone` chạy đúng hành trình đó trong khoảng 5 phút, kết quả ở `test-results/iphone/`. Tắt `npm run dev` trước, vì cùng dùng cổng 4173. Lần đầu cần mở Xcode một lần để đồng ý điều khoản, rồi `xcodebuild -downloadPlatform iOS`.

GitHub chạy iOS 26, Xcode mới trên Mac chạy iOS 27, và hai bản khác nhau thật (bàn phím, lời mời lưu mật khẩu). Sửa hành trình thì thử cả hai nếu được.
