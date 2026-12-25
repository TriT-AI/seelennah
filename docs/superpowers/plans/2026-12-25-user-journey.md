# Tối ưu user journey: kế hoạch kỹ thuật

**Goal:** đưa các con số ở bảng Journey của spec thành thật, không đổi điều server được biết.

**Architecture:** giữ các màn đang có, đổi thứ tự hỏi. Tab Việc mở ra ở ô tìm; AI và CV chỉ hỏi khi chấm điểm hoặc soạn, xong quay lại đúng tin. Mỗi phần một commit, một PR chung.

**Spec:** [2026-12-25-user-journey-design.md](../specs/2026-12-25-user-journey-design.md)

## Global Constraints

- Mọi luật ở `CLAUDE.md`. Không thêm API, không nới CSP, không thêm thư viện, không thêm trường vào ô đã mã hóa (máy chạy bản cũ sẽ không đọc được).
- Test tấn công viết trước, thấy hỏng rồi mới sửa.
- Chữ trong app ngắn, đủ ý cảnh báo riêng tư. Vừa 375 đến 440 px, nút cao từ 44 px, ô nhập chữ từ 16 px.

## Review Focus

- Bước phụ treo mãi khi đăng xuất: khóa vẫn phải mất.
- Bấm đúp hoặc StrictMode gọi hai lần ở các màn tự chạy (tạo mã mời, đọc tin, viết thư): chỉ một lượt gọi.
- Rời giữa chừng lúc đang nối AI để soạn một tin: quay lại vẫn còn danh sách và tin đó.
- PDF hỏng, có mật khẩu, chỉ có ảnh, hoặc giải nén ra quá lớn: báo rõ, app không đứng.
- Ô thư dài 900 ký tự hoặc cỡ chữ lớn: thấy hết chữ trước khi ký.

## Các phần

| # | Phần | File chính | Test khóa lại |
|---|---|---|---|
| 1 | Đăng xuất, xóa tài khoản: `leave()` xóa khóa trước, tắt thông báo sau và có hạn giờ | `src/client/leave.ts`, `Settings.tsx`, `Unlock.tsx` | `test/unit/leave.test.ts`: tắt thông báo treo mãi mà kho khóa vẫn trống |
| 2 | Ô chữ tự cao, tách lớp CSS, icon bài học, hướng dẫn cài 5 bước, cuộn tới kết quả | `AutoText.tsx`, `jobs.css`, `study/pictures.ts`, `Install.tsx` | bài nào cũng có icon; ô thư 900 chữ không bị cắt |
| 3 | Tab Việc mở ở ô tìm; chuỗi nối AI → CV → phân tích → hỏi chạy khi cần | `Jobs.tsx`, `JobsSearch.tsx`, `JobsProfile.tsx` | thân `/api/jobs/search` khi chưa có hồ sơ chỉ có `title`, `region`, `remoteOnly` |
| 4 | Thẻ gọn, màn chi tiết, xếp theo điểm, hoàn tác | `JobsAdCard.tsx`, `JobsAdDetail.tsx`, `jobsList.ts` | `rankAds`; tin độc vẫn là chữ trơ ở cả hai màn |
| 5 | Xem lại nhảy từng chỗ; chia sẻ cả hai file; hỏi Đã nộp | `JobsReview.tsx`, `reviewSpots.ts`, `JobsExport.tsx`, `export/save.ts` | còn chỗ chưa xem thì không lưu được |
| 6 | Soạn là đọc tin luôn; Viết với chuyện này | `JobsAd.tsx`, `JobsStory.tsx`, `JobsDrafts.tsx` | một lượt gọi AI mỗi lần bấm; giả thuyết chưa "Đúng" không vào prompt |
| 7 | Ghép cặp, Chat, Cài đặt, câu chữ | `Pair.tsx`, `RecoveryCode.tsx`, `Chat.tsx`, `PrankScene.tsx`, `Settings.tsx` | mở màn mời chỉ tạo một mã |
| 8 | Lấy khóa PRF lúc tạo passkey | `docs/protocol.md`, `passkey.ts`, `account.ts`, `FaceId.tsx` | thân gửi server không chứa PRF; "Để sau" thì không gửi khóa |
| 9 | Nhận CV PDF | `cvPdf.ts`, `jobsFlow.ts`, `JobsCv.tsx` | file độc, hỏng, quá lớn, treo; không vi phạm CSP |
| 10 | Bài học 25, Journey iPhone, đo lại, tự review | `docs/learning/`, `ios/UITests/Journey.swift` | `npm run iphone` 5/5 |

## Quyết định cần nhớ

- **Phần 3:** màn tìm luôn được gắn, chỉ ẩn khi mở màn khác, để không mất kết quả và chỗ đang cuộn. Kết quả tìm không ghi xuống máy.
- **Phần 5:** "chỗ cần xem" là đoạn AI tự thêm hoặc có lỗi. Sửa chữ thì đoạn đó phải xem lại. File chia sẻ là đúng file vừa vẽ trên màn.
- **Phần 6:** tự đọc tin chỉ khi có mô tả đầy đủ, chưa có bản trùng và còn chỗ. Câu "Tin này sẽ gửi tới AI của bạn" nằm cạnh nút Soạn.
- **Phần 8:** nút "Bật" giữ nguyên. Khóa PRF chỉ ở bộ nhớ tới lúc bấm; bấm "Để sau" thì ghi đè bằng 0.
- **Phần 9:** chỉ lấy chữ, không vẽ, trong worker riêng có hạn giờ. Người dùng xem và sửa trước khi lưu.
