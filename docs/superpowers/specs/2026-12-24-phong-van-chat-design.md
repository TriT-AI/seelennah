# Phỏng vấn dạng chat

Ngày 2026-12-24. Chủ dự án chọn hướng B và đồng ý mức dừng.

## Vì sao

Màn “Hỏi thêm” chỉ hiện câu hiện tại: người dùng quên mình đã trả lời gì, mỗi câu lại chờ trên một màn khác, và câu trả lời rời rạc khó thành “chuyện” cho thư xin việc.

## Mục tiêu và ngoài phạm vi

- Lịch sử hiện dạng bong bóng; agent phản hồi ngắn rồi hỏi sâu; mỗi chuyện thành một thẻ người dùng sửa hay xác nhận.
- Có điểm dừng do **app** quyết.
- Ngoài phạm vi: chat tự do lúc nào cũng được; sửa các câu đã gửi; hỏi một câu riêng cho từng tin tuyển dụng (làm sau).

## Cách đã cân nhắc

- A: chỉ đổi vỏ thành chat. Rẻ, nhưng chuyện vẫn nông.
- **B (chọn):** chat + đào sâu + thẻ chuyện + mức dừng.
- C: trợ lý mở. Tốn token không giới hạn, khó test.

## Mức dừng (code đếm, không tin AI)

| | |
|---|---|
| Lượt trả lời | tối đa 12 |
| Chuyện | mục tiêu 3; muốn kể thêm thì tối đa 5 |
| Hỏi sâu | tối đa 3 lượt một chuyện, rồi phải tóm thành thẻ. AI không tóm thì app tự dựng thẻ từ lời người dùng |
| Bỏ qua 2 lần liền | gợi ý dừng |
| “Đủ rồi” | lúc nào cũng bấm được |

Không hỏi lại lương, tiếng Đức/Anh, giấy phép làm việc, cách làm việc: đã có ô trong Hồ sơ.

## Dữ liệu

Vẫn ô `answers` (mã hóa như cũ): `{ qa, done }`. Thẻ đã xác nhận là một mục `qa` có `story: true` (`q` là tên chuyện, `a` là bối cảnh, việc làm, kết quả). Phần soạn thư dùng `qa` như cũ. “Chọn chuyện” chỉ đưa thẻ chuyện; dữ liệu cũ chưa có thẻ thì như trước. Chỗ lưu giữ 32.000 byte.

## Mối đe dọa

- AI (hay CV cài lời lệnh) bịa con số trong thẻ, người dùng bấm “Đúng” không đọc: số bịa thành “lời người dùng” và lọt bộ kiểm số của thư. **Chặn:** số trong thẻ phải có trong CV hay câu người dùng tự gõ; không thì không xác nhận được cho tới khi người dùng tự sửa.
- AI không bao giờ chịu dừng, đốt tiền AI của người dùng. **Chặn:** đếm trong code.
- Chữ AI là dữ liệu lạ: chỉ vẽ làm chữ, đúng khuôn mới nhận.
