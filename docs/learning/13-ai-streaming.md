# Bài 13: Chữ hiện dần, mà server không thành proxy mở

## Việc cần làm

Viết thư và CV mất hàng chục giây tới vài phút, màn hình đứng yên. Muốn: chữ hiện dần, có đồng hồ và nút Hủy, thư và CV viết cùng lúc. Đường đi vẫn là máy của bạn tới `POST /api/ai`, rồi server tới AI của bạn (máy gọi thẳng thì vướng CORS và phải nới CSP).

## Mối đe dọa 1: proxy mở

**Ai:** một người đã đăng nhập. **Muốn:** dùng server của ta đọc trang khác (ẩn địa chỉ mạng của mình, hay với vào chỗ họ không tới được). **Cách:** khai "địa chỉ AI" là trang đó.

Cách dễ nhất để phát chữ dần là chuyển thẳng luồng của bên kia về. Làm vậy thì thân trang nào cũng về nguyên vẹn. Vì thế server **đọc** luồng và chỉ viết lại phần chữ `choices[0].delta.content` (khi nó là chuỗi) thành sự kiện của chính ta: `{"t": …}`, `{"done": true}`, `{"error": mã cố định}`. Tiêu đề, thân lỗi, trường khác không đi ra. Kiểm URL (chặn địa chỉ nội bộ, không theo chuyển hướng) vẫn chạy trước như cũ.

Bài học: khi chuyển tiếp, **dựng lại** thứ mình gửi đi từ những mảnh mình hiểu, đừng chuyển nguyên rồi cố lọc bỏ thứ xấu. Danh sách cho phép ngắn hơn và khó sót hơn danh sách cấm.

## Mối đe dọa 2: luồng không bao giờ dứt

Bên "AI" (do người dùng khai) có thể gửi mãi, nhỏ giọt từng byte, hay một dòng dài vô tận, để giữ tài nguyên của server. Mỗi kiểu có một trần riêng: tổng byte thô 4 MB, chữ 256 KB, một dòng 64 KB, im lặng 90 giây, cả lượt 240 giây. Cần cả hai hẹn giờ: nhỏ giọt đều thì không bao giờ "im lặng", chỉ hạn tổng cắt được. Máy bạn ngắt kết nối (bấm Hủy hay rời màn) thì server hủy luôn lượt gọi ra ngoài, để không tiếp tục đọc và không tiếp tục tính tiền cho một câu trả lời không ai nhận. Bên AI đã tính phần nào trước lúc hủy thì ta không biết.

## Mối đe dọa 3: chữ bị cắt mà trông như xong

Đứt mạng, hết độ dài hay bộ lọc của bên AI đều có thể để lại nửa bức thư. Quy tắc: **chỉ có `done` mới là xong**. Luồng hết mà không có `done` là lỗi; `finish_reason: "length"` là `ai_too_big`. Chữ dở không bao giờ được đưa vào bản soạn.

Hủy cũng vậy, và có một chỗ dễ sót. Vòng "viết, kiểm, viết lại" giữ lại bản trước khi lượt viết lại hỏng. Bấm Hủy giữa lượt viết lại thì vòng đó vẫn trả bản trước, nên màn hình phải kiểm "đã hủy chưa" ngay trước khi lưu. Phần đã viết xong và đã lưu trước khi bạn bấm (ví dụ thư xong, CV còn dở) thì vẫn còn.

## Mối đe dọa 4: tin vào bản xem trước

Chữ đang hiện dần **chưa qua bộ kiểm nào**: chưa đúng khuôn, chưa dò số liệu bịa, và có thể chứa thứ người đăng tin xúi AI viết ra.

- Chỉ vẽ làm chữ trong JSX. `<img onerror=…>` hiện ra đúng là mấy ký tự đó.
- Có nhãn "Bản nháp đang viết, chưa kiểm".
- Chỉ lấy chuỗi theo khóa đã biết, nên không thấy ngoặc JSON.
- Chỉ để nhìn. Thứ được lưu đến từ câu trả lời **đầy đủ**, qua đúng bộ đọc nghiêm như trước khi có luồng. Điểm chấm tin hiện từng tin cho đỡ chờ, nhưng bấm Hủy là mất.

Bài học: giao diện "nhanh" hay mở ra một đường thứ hai cho dữ liệu chưa kiểm. Giữ hai đường tách nhau: một đường để nhìn, một đường để tin.

## Một chi tiết cho người dùng trình đọc màn hình

Vùng `role="status"` tự đọc lên mỗi khi đổi. Bọc cả bản nháp trong đó thì máy đọc lại cả bức thư sau mỗi mẩu chữ. Chỉ câu "AI đang viết…" nằm trong vùng đó; đồng hồ và bản nháp ở ngoài.

## Giới hạn

- Server vẫn thấy lời nhắn và câu trả lời **trong bộ nhớ** trên đường chuyển tiếp. Phát chữ dần không đổi điều đó, cũng không ghi hay log gì thêm.
- Phần đo CPU mới làm trên máy dev, chưa đo trên Cloudflare thật.
- E2E thay `fetch` trong trình duyệt để bơm từng mẩu, nên nó kiểm màn hình, không kiểm server. Server được kiểm ở `test/worker/ai-stream.test.ts`.

Test tấn công: `test/worker/ai-stream.test.ts`, `test/unit/ai-client.test.ts`, `test/unit/ai-preview.test.ts`, `e2e/jobs-stream.spec.ts`.
