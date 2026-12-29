# Bài 40: Đo mà không theo dõi

## Vấn đề

Muốn biết phần Học có tác dụng không thì phải đo. Cách quen thuộc là gửi mỗi câu trả lời về server rồi vẽ biểu đồ. Nhưng "hay quên từ nào", "bỏ học mấy tuần", "trễ kế hoạch bao nhiêu" là chuyện riêng, và app này đã hứa server không đọc được.

Câu hỏi đúng không phải là "gửi thế nào cho an toàn", mà là **ai cần con số này**. Ở đây chỉ người học cần. Vậy tính ngay trên máy của họ, từ dữ liệu đã nằm sẵn ở đó.

## Cách làm ở đây

| Con số | Tính từ đâu | Server thấy gì |
|---|---|---|
| Còn nhớ sau 7 ngày | 400 lần gặp lại gần nhất | Một ô đã mã hóa |
| Tuần này mấy buổi | Danh sách ngày học | Một ô đã mã hóa |
| Khoảng nào xong A1 | Số từ chưa gặp và nhịp | Không gì cả, vì không lưu |

Thứ gì tính lại được thì không lưu. Dữ liệu không tồn tại thì không lộ được.

**Đánh đổi:** chủ dự án cũng không thấy các con số này. Muốn biết app có tác dụng thì phải hỏi người dùng, và họ quyết định có cho xem không.

## Con số phải trung thực

- Dưới 20 lần gặp lại thì app nói "chưa đủ", không đưa phần trăm. Với 5 lần, một câu sai đã làm con số nhảy 20 điểm.
- Chỉ đếm lần gặp lại **đầu tiên**. Đếm cả các lần sau thì điểm luôn đẹp, vì vừa xem đáp án xong.
- Khoảng xong nói bằng tháng, không bằng ngày. Nói "14/8/2027" là giả vờ biết điều không biết.
- Bài kiểm tra làm lại thì app nói rõ các câu đã gặp rồi.

## Đồng hồ sai không được thắng mãi

Hai máy cùng sửa kế hoạch thì bản sửa sau thắng. Nhưng "sau" theo đồng hồ nào? Một máy chạy nhanh một năm sẽ thắng suốt một năm, và mọi thay đổi ở máy kia biến mất không lời giải thích.

Cách sửa là lấy số lớn hơn giữa giờ máy và "bản đang thấy, cộng một". Ai sửa sau khi đã thấy bản kia thì luôn mới hơn. Ý này gọi là đồng hồ Lamport, có từ năm 1978.

**Luật rút ra:** giờ trên máy là dữ liệu do người dùng nhập, không phải sự thật. Dùng nó để hiển thị thì được, dùng để phân thắng thua thì phải có thêm một luật.

## Giới hạn

- Server vẫn thấy ô nào đổi lúc nào, nên đoán được bạn học lúc nào. Đã ghi trong `docs/protocol.md`.
- Bấm link sang DW hay Goethe thì họ thấy địa chỉ mạng của bạn, như mọi trang web. App chỉ không cho họ biết bạn từ đâu tới (`no-referrer`).
