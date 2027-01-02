# 44. Trần phải kiểm ở chỗ ghi, không phải ở chỗ hỏi

Đăng ký mở cho tối đa 50 tài khoản mỗi ngày (`DAILY_SIGNUPS`). Nhiều phép tính an toàn trong repo dựa vào con số đó: D1 phải mất khoảng 25 ngày mới đầy, kẻ giữ chỗ Tự động chỉ thêm được 50 chỗ mỗi ngày. Kiểm tra sâu tuần 53 thấy trần này lách được.

## Mối đe dọa

**Ai:** kẻ phá, không cần là người dùng thật. **Muốn gì:** tạo thật nhiều tài khoản để lấp D1, giữ hết chỗ Tự động, hay đốt hạn mức Durable Object dùng chung với chat. **Cách nào:** đăng ký có hai bước. Bước 1 (`/auth/signup/options`) phát một challenge, bước 2 (`/auth/signup/verify`) nhận passkey và ghi tài khoản. Trần chỉ được kiểm ở bước 1, mà bước 1 không ghi gì, nên số đếm chưa tăng. Kẻ phá xin trước nhiều challenge lúc còn dưới trần (một IP giữ được khoảng 100 cái, nhiều IP thì không giới hạn), rồi mới hoàn tất cả.

Có cần iPhone thật để làm bước 2 không? Không. Server nhận attestation `none`, tức là không đòi bằng chứng passkey nằm trên máy gì. Vài chục dòng WebCrypto là tạo được một passkey hợp lệ (`test/support/fake-passkey.ts`).

## Cách chặn

Kiểm lại trần **trong chính câu ghi**: `INSERT INTO users … SELECT … WHERE (SELECT count(*) …) < ?`. D1 chạy cả batch như một giao dịch, nên hai lần hoàn tất cùng lúc không thể cùng thấy "còn đúng một chỗ". Câu ghi passkey đi kèm chỉ chạy khi hàng người dùng vừa được ghi, để không để lại passkey mồ côi. Bước 1 vẫn kiểm trần, nhưng chỉ để báo sớm cho người dùng thật trước khi họ phải bấm Face ID.

Đây là lỗi kiểm rồi mới dùng (TOCTOU, time-of-check to time-of-use): điều được kiểm và điều được làm cách nhau một khoảng, và kẻ tấn công chen vào khoảng đó. Cùng khuôn với trần ô Tìm việc (`src/worker/slots.ts`) và hạn mức ảnh (`RoomDO.putPhoto`), vốn đã kiểm trong cùng câu ghi từ đầu. Cần gạt khẩn cấp `SIGNUP_OPEN` cũng vậy: đóng đăng ký mà challenge đã phát vẫn dùng được thêm 5 phút thì chưa phải là đóng.

## Bài học

- Hỏi "còn chỗ không?" không phải là giữ chỗ. Nếu bước hỏi không ghi gì, thì trần phải nằm ở bước ghi.
- Test tấn công phải đi **trọn** luồng như kẻ tấn công. Test cũ chỉ gọi bước 1 với trần 0 và thấy 429, nên luôn xanh. Trước tuần này repo không có test nào đi hết luồng đăng ký ở phía worker, vì thiếu một passkey giả.

## Thử phá

Trong `src/worker/auth.ts`, route `/auth/signup/verify`, đổi `< ?6` thành `< ?6 + 1000` (trần coi như không còn). Chạy `npx vitest run --project worker test/worker/signup-cap.test.ts`. Ba test đỏ. Vì sao test "không để lại passkey mồ côi" cũng đỏ theo, dù nó không đếm tài khoản? Rồi thử xóa hẳn dòng `WHERE` đó: lần này mọi test đăng ký đều đỏ, kể cả test không liên quan tới trần. Vì sao (gợi ý: D1 đếm số tham số)?
