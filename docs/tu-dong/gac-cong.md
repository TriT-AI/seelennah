# Sổ tay: Gác cổng (mỗi ngày)

**Mục tiêu:** bắt lỗi security và lỗi hỏng ngay trong ngày chúng vào `main`, trước khi người dùng gặp.

**Phạm vi:** chỉ phần đổi trong khoảng 25 giờ qua, cộng một lượt kiểm tra sức khỏe chung. Rà sâu toàn bộ code là việc của task Kiểm tra sâu.

**Không đọc web.**

## Khung bước

1. **Lấy phần đổi** của `main` so với 25 giờ trước:
   ```
   B=$(git rev-list -1 --first-parent --before="25 hours ago" origin/main)
   git log --first-parent --oneline $B..origin/main
   git diff --stat $B origin/main
   ```
   Đừng dùng `git log --since` rồi lấy commit cũ nhất làm mốc. `--since` lọc theo ngày ghi trên commit, không theo lúc commit vào `main`. Một nhánh làm từ tuần trước mà hôm nay mới merge thì có commit bị lọc mất, và nếu lấy cha của một commit nằm trên nhánh phụ làm mốc thì diff có thể **giấu** đúng phần vừa vào `main`. Không có commit nào thì bỏ qua bước 2 và 3.
2. **Đọc diff, ưu tiên theo rủi ro.** Tìm chuỗi (`grep`) chỉ để biết chỗ nào cần đọc, không thay cho việc đọc.
   - **Đọc từng dòng:** `src/worker`, `src/crypto`, `docs/protocol.md`, `public/_headers` (CSP), `package.json`, và file client nào gửi mạng, lưu trữ (`localStorage`, IndexedDB, cache của service worker), gửi thông báo đẩy, hoặc hiển thị chữ do người kia gửi.
   - **Đọc lướt:** phần còn lại (CSS, chữ trên giao diện, test).
   - Diff quá lớn, không đọc kịp thì cứ đọc hết nhóm "từng dòng" trước, rồi ghi rõ trong tóm tắt những file chưa đọc.
3. **Soi theo luật của dự án.** Với từng thay đổi, hỏi:
   - Tin nhắn, tên, tọa độ, khóa hay mã khôi phục có thể đi tới server, log, URL hay analytics ở dạng đọc được không?
   - API mới có `requireUser` không? Có kiểm tra người gọi thuộc đúng cặp không? Thử nghĩ cách gọi API đó bằng tài khoản của một cặp khác.
   - Có `dangerouslySetInnerHTML`, `innerHTML`, `eval`, CSP bị nới, hay script bên thứ ba không?
   - Input từ người khác (tin nhắn, mã mời, query, hash) có được dùng làm đích chuyển hướng, selector hay HTML không?
   - Lỗi có bị nuốt im lặng khiến người dùng tưởng đã gửi hoặc đã lưu không?
4. **Kiểm tra sức khỏe:** `npm run typecheck`, `npm test`, `npm audit --omit=dev`. Không chạy e2e: CI đã chạy e2e trước khi PR được merge, và task này cần nhanh.
5. **Phân loại mỗi phát hiện:**
   - **Chắc chắn và sửa được gọn:** làm theo quy trình của dự án: mối đe dọa, test tấn công đỏ, sửa, chạy lại toàn bộ test. Mở PR.
   - **Nghi ngờ, hoặc sửa thì to:** mở PR chỉ thêm một mục vào `docs/tu-dong/backlog.md` (đúng phần, theo luật chung), kèm bằng chứng.
   - **`npm audit` báo mức high hoặc critical:** nếu có bản vá patch thì nâng, kèm mã advisory trong PR. Nếu không có thì ghi vào phần Cần chủ dự án duyệt.
6. **Tóm tắt**, dù có PR hay không. Trả lời từng câu hỏi ở bước 3 bằng **Có / Không / Chưa xem**, kèm `file:dòng` làm bằng chứng. Câu "Không" mà không có bằng chứng thì coi như "Chưa xem". Cuối cùng liệt kê những file đã đọc lướt hoặc chưa đọc. Không có phát hiện thì không mở PR.

## Chỗ được sáng tạo

- Tự viết thêm câu hỏi soi diff hợp với loại thay đổi hôm đó (ví dụ đổi service worker thì nghĩ tới cache dữ liệu cũ, đổi WebSocket thì nghĩ tới tin đến sai phòng).
- Viết script thử tấn công nhanh vào `wrangler dev` cục bộ nếu điều đó giúp xác nhận nghi ngờ.

## Không làm

- Không sửa những thứ không liên quan đến phát hiện (refactor, đổi giao diện). Thấy thì ghi vào backlog.
- Không mở quá 1 PR.
