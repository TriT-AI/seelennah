# Bài 12: Tiện hơn mà server không biết thêm

## Việc cần làm

Tìm được việc rồi nhưng muốn CV và thư cho đúng tin đó thì phải mở trang gốc, chép mô tả, quay lại dán. Server đã tải mô tả đầy đủ từ nguồn, chỉ là trước đây cắt còn đoạn trích.

## Mối đe dọa

1. **Server (hay người chạy nó) muốn biết bạn để ý tin nào.** Tin bạn chọn để ứng tuyển là thông tin nhạy cảm hơn nhiều so với việc bạn đã tìm một chức danh.
2. **Người đăng tin** viết mô tả. Đó là chữ của người lạ, sẽ đi vào màn hình và vào AI của bạn.
3. **Server bị chiếm** nhét dữ liệu nén độc vào hộp "Việc mới" để làm treo máy bạn (bom nén: vài KB giải ra hàng trăm MB).

## Cách chặn

- **Không có API "cho tôi tin X".** Cách hiển nhiên là bấm nút thì máy xin server mô tả của tin đó. Làm vậy mỗi lần bấm là một dòng "người này quan tâm tin này". Thay vào đó, mô tả của **mọi** tin khớp đi kèm luôn trong kết quả. Tốn thêm băng thông, đổi lại lúc bấm nút không có yêu cầu nào rời máy. Ý này gọi là **data minimization**: muốn không lộ thì đừng tạo ra dữ liệu.
- **Chữ của người lạ** đi qua cùng bộ làm sạch như mọi trường của tin, máy kiểm lại, chỉ vẽ làm chữ, và được điền vào ô để bạn **xem trước khi** gửi AI.
- **Giải nén có trần**: đọc từng khúc, vượt 9.000 byte thì dừng ngay, không giải hết rồi mới đo.
- **Độ dài vẫn không được rò.** Hộp mang mô tả thì dài ngắn khác nhau, nên mọi hộp được đệm lên cùng một cỡ mới (8.192 byte), kể cả hộp không có mô tả.

## Cái giá

- Kết quả tìm và hộp nặng hơn; hộp "Việc mới" giảm còn tối đa 100.
- Bảng theo dõi không giữ mô tả (ô mã hóa nhỏ), nên từ đó chỉ điền được tên việc và công ty.

Test tấn công: `test/unit/jobs/full-text.test.ts`, `test/worker/job-text.test.ts`, `test/unit/jobs-auto-client.test.ts`, `e2e/jobs-search.spec.ts`.
