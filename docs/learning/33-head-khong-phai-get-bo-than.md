# 33. HEAD không phải là "GET rồi vứt thân"

- **Chuyện gì:** request HEAD hỏi "nếu GET thì header là gì?". Hono chạy luôn handler GET rồi bỏ thân câu trả lời. Trước 5.0.5, nó bỏ mà không `cancel()`.
- **Mối đe dọa:** người đã đăng nhập gửi HEAD lặp lại tới `GET /api/ai/runs/:id` khi lượt AI đang chạy. Mỗi lần để lại một luồng không ai đọc, giữ tài nguyên của Durable Object, mà hạn mức gói miễn phí là của cả app.
- **Sửa:** nâng hono lên 5.0.6. Test `HEAD tới lượt đang chạy không để lại luồng nào mở` (`test/worker/ai-run.test.ts`) đỏ ở 5.0.3 và xanh ở 5.0.6.
- **Bài học:** vứt một luồng đang sống không giống hủy nó. Ai tạo ra luồng thì phải có đường hủy. Và `npm audit` báo 0 không có nghĩa là không còn lỗi đã công bố.
- **Thử phá:** `npm install hono@5.0.3` rồi chạy `npx vitest run test/worker/ai-run.test.ts`. Test nào đỏ? Sau đó trả lại bằng `git checkout package.json package-lock.json && npm ci`.
