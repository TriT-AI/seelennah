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
| Để yên 20 giây khi hôm nay chưa ai học, hoặc từ 22 giờ tới 5 giờ | Đắp chăn, dâu ngủ cạnh (`bed`) |
| Để yên màn Học 20 giây, đã có người học | Buông dâu, ngủ gật, mơ thấy dâu (`doze`) |
| Chạm, vuốt, chọc | Xem "Chơi với Momo" |
| Đúng, đúng ba câu liền, sai | Gật (`nod`), nhảy há miệng meow (`cheer`), nghiêng đầu (`tilt`) |
| Xong bài | Nhảy rồi ăn dâu (`feast`) |

- Buổi tối mà chuỗi sắp mất thì Bé Lửa ra thay: Momo ngủ lúc đó là nói ngược với nút "Cứu lửa".
- Mở màn là Momo thức để chào, kể cả khi chưa ai học. Trước đây Momo đắp chăn ngay, nên mở app lần đầu trong ngày chỉ thấy mèo ngủ.
- Được vuốt thì thức cho tới khi màn hình để yên 20 giây.
- Tắt chuyển động trong iOS: mọi dáng đứng yên nhưng vẫn đúng dáng.

## Chơi với Momo (2026-12-30)

Luật nằm trong `src/client/momoPlay.ts`, thuần, không đụng giao diện. Cư xử theo mèo thật (Ellis và cộng sự, 2015): thích vuốt má, ghét chạm đuôi, bực thì quật đuôi rồi quay đi.

| Lúc | Momo |
|---|---|
| Lần đầu mở màn Học trong ngày | Nhún và chào theo giờ; vắng từ hai ngày thì "Nhớ bạn ghê!" |
| Chạm má, mũi, dâu, bụng, chân, đuôi | Mỗi chỗ 2 đến 4 phản ứng, không lặp lại cái vừa rồi |
| Khoảng 1 trong 14 cú chạm | Xoay vòng, hoặc khoe một từ tiếng Đức đã gặp |
| Chạm dồn dập | Cau có, rồi khoanh tay quay lưng dỗi 9 giây, chọc tiếp thì lâu hơn, tối đa 15 giây |
| Vuốt | Lim dim, gừ gừ tới khi buông tay; đang dỗi thì làm lành |
| Chạm lúc đang ngủ | Ngáp dậy |
| Không ai chạm | Cứ 6 đến 13 giây tự làm một việc, luôn im lặng |

Tiếng là bản thu mèo thật, CC0, nằm chung gói với hình. Không trách, không phạt: vắng lâu không mất gì, dỗi có trần.

## Momo nói tiếng Đức và sổ Momo (2026-12-30)

- Khoảng một nửa số lần Momo nói bằng tiếng Đức, có nghĩa tiếng Việt ngay dưới. Chỉ hiện chữ, Momo không nói tiếng người. Lời thân mật (du) như người yêu nói: vui thì "Hab dich lieb!", giận thì "Jetzt reicht’s!", dỗi thì "Lass mich in Ruhe!". Lần gặp đầu tiên và gợi ý làm lành luôn là tiếng Việt, vì phải hiểu ngay.
- Momo kêu theo tâm trạng, bằng 17 đoạn thu mèo thật ghép thành chuỗi (`SONGS`): vui thì meow meow, được cưng thì ríu rít, giữ dâu hay bực thì gừ, ngái ngủ thì meow dài. Không kêu lại chuỗi vừa rồi.
- Sổ Momo: 18 trang, mỗi kiểu phản ứng gặp lần đầu thì vào sổ, kèm câu tiếng Đức của tâm trạng đó. Chưa gặp thì chỉ có gợi ý. Chạm để xem lại và xem nghĩa. Trang "Ăn mừng" phải học xong một bài mới có.
- Vắng mặt không mở được trang nào. Momo tự chơi hay tự chào không tính.
- Sổ chỉ nằm trên máy (`momo-so`), không có trong bản sao mã hóa: đổi máy thì bắt đầu lại.
- Hình trong sổ là bản thu nhỏ làm ngay trên máy. Dùng hình gốc thì 18 con mèo có thể mở ra hàng trăm MB bộ nhớ.

Câu tiếng Đức do AI soạn, chưa có người biết tiếng Đức duyệt.

## Mối đe dọa

Ai: người đọc được nhật ký server. Muốn gì: biết lúc nào bạn học, lúc nào thôi. Cách: nếu mỗi dáng một file thì lượt tải "mèo ngủ" nói rằng bạn đã để máy yên.

Chặn: mọi lớp nằm trong một gói `momo.bin`, tải một lần lúc mở app như trước. Test đếm lượt tải qua đủ các dáng. Gói hỏng hay bị thay bằng trang HTML thì không vẽ gì, và thử lại theo đồng hồ.

## Không làm

Đi, nằm cuộn: phải có hình vẽ thêm. Giật tai: chỗ nối với mũ bị lộ.
