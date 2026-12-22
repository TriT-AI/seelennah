# AI nhanh hơn, đúng khuôn hơn, chữ hiện dần (một PR)

## Vì sao
Viết thư và CV gọi AI nối đuôi nhau (tối đa 6 lượt), màn hình đứng yên, server cắt ở 60 giây. Chủ dự án dùng OpenAI.

## Cách đã cân nhắc
A. Server đọc luồng của AI, chỉ gửi lại phần chữ (**chọn**). B. Chuyển thẳng nguyên luồng: rẻ CPU nhưng thành gần như proxy mở. C. Máy gọi thẳng AI: CORS và phải nới CSP.
Đo trên máy dev: đọc 2.000 mẩu ~1,6 ms (Worker miễn phí: 10 ms CPU, chờ mạng không tính). Chưa đo trên Cloudflare thật.

## Mối đe dọa (POST /api/ai)
1. Người đăng nhập dùng server đọc trang khác: chỉ chữ `choices[0].delta.content` (chuỗi) được đi ra; thân lỗi, tiêu đề, trường khác không bao giờ.
2. Bên kia gửi mãi để đốt tài nguyên: trần byte thô 4 MB, trần chữ 256 KB, trần một dòng 64 KB, im lặng 90 s thì cắt, tổng 240 s; máy ngắt thì hủy gọi ra ngoài.
3. Token hay nội dung vào log: không log gì, lỗi chỉ là mã cố định.

## Giao thức (chốt, hai bên làm theo)
Yêu cầu: `{url, token, model, messages, stream?: true, format?: {name, schema}}`.
- `name`: `^[\w-]{1,64}$`; `schema`: đối tượng, JSON tối đa 8.000 ký tự. Sai thì 400 `invalid`.
- Server gửi `response_format: {type:"json_schema", json_schema:{name, strict:true, schema}}`. Bên AI trả 400 thì gọi lại **một lần** không có `response_format`.
- Không có `stream`: trả lời `{text}` như cũ (máy còn bản cũ vẫn chạy).
- Có `stream`: lỗi trước khi có chữ vẫn là JSON + mã HTTP như cũ. Được thì `200 text/event-stream; no-store`, mỗi sự kiện một dòng `data: <json>` và một dòng trống: `{"t":"chữ"}` nhiều lần, rồi đúng một trong `{"done":true}` hay `{"error":"ai_failed"|"ai_timeout"|"ai_too_big"}`.
- `finish_reason: "length"` → `ai_too_big`; `refusal`, `content_filter`, luồng đứt trước khi xong → `ai_failed`. Bên AI bỏ qua `stream` và trả JSON thường thì gửi một `t` rồi `done`.
- Đứt giữa chừng không có `done`/`error`: máy coi là lỗi, không bao giờ dùng chữ dở.
- Tự động (`callAi` có `maxTokens`): host `api.openai.com` gửi `max_completion_tokens` (= 8.000, vì tính cả token suy luận), host khác giữ `max_tokens`.

## Máy
- `askAi(config, messages, {format?, onText?, signal?})`: luôn xin `stream`; nhận cả JSON thường. `onText(toànBộChữĐãCó)`.
- Chữ xem trước là JSON dở: bộ đọc chịu lỗi (`src/jobs/partial.ts`) lấy các chuỗi theo khóa (`text`, `summary`, `question`, `reason`, `must`, `culture`, `hypotheses`) và các phần tử `scores` đã đóng. Chỉ để hiện, vẽ làm chữ, ghi "Bản nháp đang viết, chưa kiểm". Kết quả dùng thật vẫn qua bộ kiểm nghiêm cũ.
- Mọi bước có AI: đồng hồ đếm giây, nút Hủy, chữ hiện dần.
- Schema mỗi bước ở `src/jobs/schemas.ts` (chỉ cấu trúc: kiểu, `required` đủ mọi khóa, `additionalProperties:false`, enum; độ dài vẫn do code kiểm). Trường tùy chọn thành nullable, bộ đọc bỏ `null` đúng ở các trường đó.

## Nhanh hơn
- Thư và CV viết **song song**; cái nào xong lưu ngay; một cái hỏng không làm mất cái kia.
- Code tự sửa đậm/nghiêng, đề mục, gạch đầu dòng, emoji, gạch ngang giữa hai từ, trước khi kiểm; không gọi AI vì chúng.
- Viết lại chỉ gửi các chỗ lỗi, AI trả `{"fixes":[{"field","text"}]}`; chỉ nhận field đã hỏi. Lỗi không gắn với một chỗ chữ (độ dài cả thư, người liên hệ) thì viết lại cả bản như cũ. Trần số lượt giữ nguyên.

## Không làm
Không streaming cho Tự động. Không đổi nhà cung cấp hay model hộ người dùng.

## Đợt
1. Server + `docs/protocol.md` + test tấn công. 2. Máy: `askAi`, `partial.ts`, `schemas.ts`, bộ đọc. (1 và 2 song song.) 3. Song song thư/CV, tự sửa, viết lại đúng chỗ. 4. Màn hình + e2e + bài học. Cuối: review cả nhánh + rà bảo mật, e2e đầy đủ.
