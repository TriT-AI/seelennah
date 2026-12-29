# Momo cử động

Chủ dự án duyệt ngày 2026-12-29, sau khi xem bản thử: đưa Momo cử động vào app, dùng **cả hai** dáng ngủ. Nằm giữa PR 2 và PR 3 của `2026-12-29-hoc-bai-ban-design.md`.

## Vì sao

Momo đang là một hình tĩnh bị co giãn. Người dùng muốn mèo sống hơn: chớp mắt, vẫy đuôi, được vuốt ve, và lúc ngủ thì không giơ quả dâu.

## Cách đã chọn

Cắt hình thành 13 lớp, xếp chồng lại, cử động bằng CSS.

| Cách | Vì sao không |
|---|---|
| Rive, Live2D | Thêm thư viện, phải dựng khung cử động bằng tay |
| Vẽ lại bằng SVG | Lệch nét vẽ gốc |
| Nhờ AI vẽ từng dáng | Khó giữ cùng một con mèo |

## Mỗi lúc một nhân vật

Chủ dự án xem bản có cả Momo lẫn Bé Lửa rồi góp ý: hai hình to cạnh nhau làm rối màn, và không ăn nhập với nhau. Đúng: một bên là tranh sơn, một bên là hình phẳng, cả hai cùng đòi được nhìn.

Chia theo việc, không chia theo chỗ:

| Ai | Nói về | Hiện lúc nào |
|---|---|---|
| Bé Lửa | Chuỗi, và chuyện của hai người | Chuỗi sắp mất; đúng lúc cả hai vừa học xong |
| Momo | Bạn học của riêng mình | Mọi lúc khác |

- Momo đứng thì cạnh số chuỗi có một ngọn lửa nhỏ, không mặt: con số cần biết là số gì. Xám là hôm nay chưa học.
- Momo có bóng dưới chân và vầng sáng cùng màu theme, để thuộc về nền chứ không như nhãn dán.
- Theme Mặc định, hoặc hình chưa tải được: Bé Lửa đứng như cũ.

## Momo làm gì

| Lúc nào | Dáng |
|---|---|
| Màn Học, có người học rồi | Thở, chớp mắt, vẫy đuôi (`idle`) |
| Bé Lửa ngủ (hôm nay chưa ai học), hoặc từ 22 giờ tới 5 giờ | Đắp chăn, dâu ngủ cạnh (`bed`) |
| Để yên màn Học 20 giây | Buông dâu, ngủ gật, mơ thấy dâu (`doze`); đang giờ đắp chăn thì đắp chăn |
| Chạm vào Momo | Tỉnh, cười, meow, có tim (`pet`) |
| Đúng, đúng ba câu liền, sai | Gật (`nod`), nhảy há miệng meow (`cheer`), nghiêng đầu (`tilt`) |
| Xong bài | Nhảy rồi ăn dâu (`feast`) |

- Buổi tối mà chuỗi sắp mất thì Bé Lửa ra thay: Momo ngủ lúc đó là nói ngược với nút "Cứu lửa".
- Được vuốt thì thức cho tới khi màn hình để yên 20 giây.
- Tắt chuyển động trong iOS: mọi dáng đứng yên nhưng vẫn đúng dáng.

## Mối đe dọa

Ai: người đọc được nhật ký server. Muốn gì: biết lúc nào bạn học, lúc nào thôi. Cách: nếu mỗi dáng một file thì lượt tải "mèo ngủ" nói rằng bạn đã để máy yên.

Chặn: mọi lớp nằm trong một gói `momo.bin`, tải một lần lúc mở app như trước. Test đếm lượt tải qua đủ các dáng. Gói hỏng hay bị thay bằng trang HTML thì không vẽ gì, và thử lại theo đồng hồ.

## Không làm

Đi, quay lưng, nằm cuộn: phải có hình vẽ thêm. Giật tai: chỗ nối với mũ bị lộ.
