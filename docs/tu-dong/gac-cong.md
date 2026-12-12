# Sổ tay: Gác cổng (mỗi ngày)

**Mục tiêu:** bắt lỗi security và lỗi hỏng ngay trong ngày chúng vào `main`, trước khi người dùng gặp.

**Phạm vi:** chỉ phần đổi trong khoảng 25 giờ qua, cộng một lượt kiểm tra sức khỏe chung. Rà sâu toàn bộ code là việc của task Kiểm tra sâu.

**Không đọc web.**

## Khung bước

1. **Lấy phần đổi:**
   `git log --since="25 hours ago" --format="%h %s" origin/main`
   rồi `git diff <commit cũ nhất>^..origin/main`. Không có commit nào thì bỏ qua bước 2.
2. **Soi diff theo luật của dự án.** Với từng thay đổi, hỏi:
   - Tin nhắn, tên, tọa độ, khóa hay mã khôi phục có thể đi tới server, log, URL hay analytics ở dạng đọc được không?
   - API mới có `requireUser` không? Có kiểm tra người gọi thuộc đúng cặp không? Thử nghĩ cách gọi API đó bằng tài khoản của một cặp khác.
   - Có `dangerouslySetInnerHTML`, `innerHTML`, `eval`, CSP bị nới, hay script bên thứ ba không?
   - Input từ người khác (tin nhắn, mã mời, query, hash) có được dùng làm đích chuyển hướng, selector hay HTML không?
   - Lỗi có bị nuốt im lặng khiến người dùng tưởng đã gửi hoặc đã lưu không?
3. **Kiểm tra sức khỏe:** `npm run typecheck`, `npm test`, `npm audit --omit=dev`.
4. **Phân loại mỗi phát hiện:**
   - **Chắc chắn và sửa được gọn:** làm theo quy trình của dự án: mối đe dọa, test tấn công đỏ, sửa, chạy lại toàn bộ test. Mở PR.
   - **Nghi ngờ, hoặc sửa thì to:** mở PR chỉ thêm một mục vào phần **Đề xuất** của `docs/tu-dong/backlog.md`, kèm bằng chứng.
   - **`npm audit` báo mức high hoặc critical:** nếu có bản vá patch thì nâng, kèm mã advisory trong PR. Nếu không có thì ghi vào Đề xuất.
5. **Không có gì:** không mở PR. Kết thúc bằng một dòng: "Gác cổng <ngày>: N commit, không phát hiện vấn đề."

## Chỗ được sáng tạo

- Tự viết thêm câu hỏi soi diff hợp với loại thay đổi hôm đó (ví dụ đổi service worker thì nghĩ tới cache dữ liệu cũ, đổi WebSocket thì nghĩ tới tin đến sai phòng).
- Viết script thử tấn công nhanh vào `wrangler dev` cục bộ nếu điều đó giúp xác nhận nghi ngờ.

## Không làm

- Không sửa những thứ không liên quan đến phát hiện (refactor, đổi giao diện). Thấy thì ghi vào Đề xuất.
- Không mở quá 1 PR.
