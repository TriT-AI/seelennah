# Bài 14: Cảnh báo trước, nghĩ trước khi viết

## Việc cần làm

Một bộ hồ sơ thật do app viết ra có bốn lỗi hình thức và một lỗi chiến lược:

1. Tin đòi tiếng Đức gần bản ngữ, hồ sơ ghi A1, mà app vẫn im lặng soạn.
2. Chữ mất gạch nối ("Co developed") và tên luận văn mất dấu hai chấm.
3. "Education" nằm trơ cuối trang 1, mục của nó sang trang 2.
4. Câu thành tích không có dấu đầu dòng.
5. Thư kể lại tin tuyển dụng và bỏ sót kinh nghiệm hợp nhất trong CV.

## Tìm nguyên nhân trước khi sửa

Lỗi 2 có ba nghi phạm: phông thiếu ký tự, bước dọn chữ xóa mất, hay lời nhắn. Bằng chứng nằm ngay trong file: gạch nối vẫn còn ở **tên riêng được chép nguyên**, chỉ mất trong **câu AI tự viết**. Vậy phông và bước dọn chữ vô tội. Lời nhắn có câu "Never use dashes of any kind", và AI làm đúng như thế. Bài học: AI hiểu lời cấm theo nghĩa đen, nên phải nói cả điều **được giữ**.

## Mối đe dọa của phần cảnh báo

- **Tin là chữ của người lạ.** Cảnh báo có trích một dòng của tin. Dòng đó chỉ được vẽ làm chữ, dài tối đa 160 ký tự. Test dán `<img onerror>` để chắc nó không chạy.
- **Tin cố làm treo máy** bằng chuỗi lặp dài (ReDoS). Các mẫu dò không lồng lượng từ, và có test đo thời gian.
- **Báo nhầm cũng là một lỗi an toàn.** Cảnh báo sai nhiều lần thì người ta quen tay bỏ qua cả cảnh báo đúng. Nên chỗ không chắc thì im lặng: "von Vorteil", "not required", "German market" không báo; chữ "fließend" chỉ báo khi lệch từ hai bậc.
- Cảnh báo chạy bằng code trên máy, trước khi gọi AI: không tốn tiền, không gì rời máy. Nó báo chứ không chặn.

## Nghĩ trước khi viết

AI sinh chữ từ trái sang phải: chữ viết trước ảnh hưởng chữ viết sau. Nên khuôn trả lời giờ có `plan` **đứng đầu**: so từng yêu cầu của tin với bằng chứng trong toàn bộ CV, ghi chỗ còn thiếu, chốt một câu "vì sao là người này", rồi mới viết. Vẫn là một lượt gọi, chỉ dài hơn một chút.

- `plan` là chữ AI nghĩ, không phải sự thật. Bộ đọc bỏ nó ngay, không lưu, không in. Số liệu và nguồn của bản viết vẫn do code kiểm như cũ.
- Một cặp câu dở và câu hay dạy giọng văn tốt hơn lời dặn "hãy tự nhiên". Câu mẫu thuộc nghề khác hẳn và không có con số nào, để không lẫn thành dữ kiện; test bắt chính câu mẫu cũng phải qua bộ kiểm văn phong.

## Còn thiếu

- Chất lượng thư mới chưa được so bằng AI thật. Test chỉ chứng minh lời nhắn, khuôn và cách đọc là đúng.
- Bộ dò chỉ hiểu tiếng Đức và tiếng Anh trong tin, và chỉ xét trình độ tiếng với số năm.

Test: `test/unit/jobs/fit.test.ts`, `test/unit/jobs/write-prompts.test.ts`, `test/unit/export-pdf.test.ts`, `test/unit/export-docx.test.ts`, `e2e/drafts.spec.ts`, `e2e/jobs-stream.spec.ts`.
