# Sổ tay: Kiểm tra sâu (thứ 7)

**Mục tiêu:** rà kỹ toàn bộ một vùng của app như một người tấn công có cả ngày rảnh. Gác cổng chỉ soi phần mới đổi; task này tìm lỗi đã nằm sẵn từ lâu.

**Không đọc web.**

## Chọn vùng theo tuần

Lấy số tuần: `date +%V`. Lấy số dư khi chia cho 4:

| Dư | Vùng | Gợi ý câu hỏi |
|---|---|---|
| 0 | `src/crypto` và `docs/protocol.md` | Code có làm đúng như protocol mô tả không? Nonce có bao giờ lặp không? Khóa có bị giữ lâu hơn cần không? Lỗi giải mã có bị nuốt không? |
| 1 | `src/worker` (auth, quyền, Durable Objects) | Mỗi route có `requireUser` và kiểm tra đúng cặp không? Người của cặp A có chạm được `RoomDO` hay `InviteDO` của cặp B không? Rate limit có hở không? Có gì đọc được nằm trong log hay D1 không? |
| 2 | `src/client` (XSS, CSP, rò rỉ) | Chữ từ người kia được hiển thị thế nào? Service worker cache gì? Có gì nhạy cảm nằm trong `localStorage`, URL hay thông báo đẩy không? |
| 3 | Hiệu năng và độ bền từ FE đến BE | Gửi tin lúc mạng chập chờn thì sao? WebSocket rớt rồi nối lại có mất hay lặp tin không? Bundle lớn cỡ nào? Có gì vượt giới hạn gói Cloudflare miễn phí không? |

## Khung bước

1. **Vẽ bản đồ vùng:** liệt kê file, điểm vào (route, handler, màn hình), và dữ liệu nhạy cảm đi qua vùng.
2. **Liệt kê mối đe dọa:** ít nhất 5, mỗi cái theo khuôn ai / muốn gì / cách nào. Đánh dấu cái nào đã có test chặn (tìm trong `test/` và `e2e/`).
3. **Thử phá** những mối đe dọa chưa có test: viết test tấn công. Test đỏ là đã tìm ra lỗ hổng.
4. **Giao (1 PR):**
   - Có lỗ hổng sửa được gọn: sửa cái nghiêm trọng nhất theo quy trình của dự án. Các phát hiện còn lại ghi vào `backlog.md`, đúng phần theo luật chung.
   - Không có lỗ hổng: PR chỉ thêm test tấn công (những test xanh nhưng trước đó chưa có) và báo cáo.
   - Luôn thêm báo cáo tại `docs/tu-dong/bao-cao/<YYYY>-W<tuần>-kiem-tra-sau.md`: bản đồ vùng, bảng mối đe dọa (đã chặn / mới chặn / còn hở), và những gì chưa kịp xem.

## Chỗ được sáng tạo

- Câu hỏi trong bảng chỉ là điểm bắt đầu. Hãy nghĩ như kẻ tấn công: người yêu cũ còn giữ điện thoại, người cùng mạng Wi-Fi, chính server bị chiếm.
- Có thể chạy `wrangler dev` cục bộ để tấn công thật thay vì chỉ đọc code.
