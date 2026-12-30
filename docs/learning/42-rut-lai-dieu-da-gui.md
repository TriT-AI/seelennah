# 42. Rút lại điều đã gửi

- **Chuyện gì:** học xong, app lưu bản sao ngay ở màn chúc mừng. Bấm Hoàn tác rồi thoát thì câu đó vẫn quay lại như đã trả lời.
- **Vì sao:** khi hai bản khác nhau, bên ôn **nhiều lần hơn** thắng. Luật này cố ý: nhờ nó, server đưa lại bản cũ cũng không xóa được bài của bạn. Nhưng "hoàn tác" chính là đưa ra một bản cũ hơn. Với luật gộp, bạn và một server phát lại dữ liệu cũ trông giống hệt nhau.
- **Không sửa bằng cách nào:** cho bản "ít hơn" được thắng trong vài trường hợp. Mở cửa đó cho nút Hoàn tác là mở luôn cho server.
- **Sửa:** chờ hết hạn hoàn tác (5 giây) mới gửi, và gửi xong thì cất nút Hoàn tác. Tắt app giữa chừng thì gửi luôn. Nút không hứa điều nó không làm được.
- **Bài học:** đã gửi đi thì không rút lại được, chỉ hoãn gửi được. Nút "hoàn tác gửi" trong hộp thư cũng làm đúng như vậy.
- **Cùng họ:** hai máy mỗi bên học nửa ngày. Trước đây app chỉ nhớ các từ của ngày mới nhất, nên gộp muộn là mất nửa kia. Gộp chỉ đúng khi mỗi bên còn giữ đủ thứ để gộp: giờ app giữ các ngày dở trong hai tuần.
- **Thử phá:** trong `StudySession.tsx`, gọi `onSettled()` ngay khi `ended`. Test nào trong `e2e/study-copy-flow.spec.ts` đỏ?
