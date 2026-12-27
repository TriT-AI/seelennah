# Bài 32: Địa chỉ tự nhập dẫn khóa đi đâu?

## Vấn đề

Bạn muốn dùng Azure OpenAI, hay một cổng riêng nói cùng kiểu với OpenAI. Vậy app phải cho nhập địa chỉ. Ô nhập đó mở ra hai mối nguy khác hẳn nhau:

| Ai bị hại | Cách làm | Ai chặn |
|---|---|---|
| Server | Nhập địa chỉ mạng nội bộ để server gọi giùm (SSRF) | Server: `isAllowedAiUrl`, có từ trước, không nới |
| Bạn | Ai đó đưa `https://api.openai.com.la.example/v1`, và bạn dán khóa vào | Chỉ có bạn, nếu màn hình nói đúng sự thật |

Server không chặn được cái thứ hai: với nó, đó là một tên miền hợp lệ như mọi tên miền khác.

## Nói đúng tên máy sẽ nhận

Dưới ô địa chỉ có dòng "Khóa và CV sẽ gửi tới …". Tên đó lấy từ `new URL(...).hostname`, là thứ trình duyệt thật sự dùng để kết nối. Nếu cắt chuỗi bằng tay thì `https://api.openai.com@la.example` trông như OpenAI, trong khi phần trước `@` chỉ là tên đăng nhập.

**Bài học:** muốn hiện một địa chỉ cho người ta kiểm, hãy hiện kết quả sau khi phân tích, không hiện lại thứ họ đã gõ.

## Khóa đi nhầm chủ

Chọn OpenAI, điền địa chỉ riêng, rồi đổi sang Gemini. Nếu địa chỉ cũ còn đó, khóa Gemini sẽ đi tới máy của nơi cũ. Nên đổi nơi là xóa địa chỉ. Khóa đã lưu cũng chỉ dùng lại khi địa chỉ không đổi.

## "Thử kết nối" báo được chưa phải là chạy được

Thử thật với Azure thì mọi thứ đều chạy, trừ một: Azure trả lỗi 400 cho `max_tokens`. Chỉ Tự động gửi trường này, vì nó đặt trần độ dài để tin tuyển dụng độc không dụ AI viết dài vô tận bằng tiền của bạn. Tức là người dùng thấy "kết nối được", còn Tự động hỏng lặng lẽ vào sáng hôm sau.

Cách sửa dễ nhất là bị từ chối thì gửi lại mà không có trần. Như vậy một máy chủ chỉ cần trả 400 là gỡ được lớp bảo vệ. App thử lại bằng **tên mới của trần** (`max_completion_tokens`), và không có đường nào bỏ trần.

**Bài học:** đường lùi khi lỗi cũng phải giữ đủ lớp bảo vệ của đường chính.
