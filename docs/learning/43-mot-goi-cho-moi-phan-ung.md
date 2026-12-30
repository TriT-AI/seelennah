# 43. Một gói cho mọi phản ứng

Momo giờ có 23 dáng và 9 đoạn tiếng: chạm má thì nháy mắt, chạm đuôi thì quật đuôi, chọc mãi thì dỗi.

## Mối đe dọa

**Ai:** người vận hành server, hoặc ai đọc được log truy cập. **Muốn gì:** biết người dùng đang làm gì trong app. **Cách nào:** đọc tên file được tải. Nội dung có mã hóa cũng không giúp gì, vì chính lượt tải đã là thông tin.

Cách làm tiện nhất là mỗi tiếng một file, cần thì tải. Khi đó log sẽ có `purr.mp3` lúc 23:40 và `yawn.mp3` lúc 00:15: server biết giờ người dùng thức, đang rảnh hay đang học, mà không cần đọc một tin nào.

## Cách chặn

- Hình và tiếng nằm chung một gói `momo.bin`, tải **một lần** lúc mở app, dù sau đó có chạm hay không. Mọi người dùng theme có mèo đều để lại đúng một dòng log giống nhau.
- Giá phải trả là gói nặng hơn: 117 KB thành 190 KB. Test giữ trần 200 KB, và e2e đếm lượt tải: chạm, ngủ, học hết bài vẫn là một.
- Momo nhớ ngày gặp lần cuối và độ bực **chỉ trên máy**. Không có gì về Momo được gửi lên server hay sang máy người kia.
- File tiếng không được mang thẻ ID3, vì thẻ hay ghi phần mềm và người thu. Test chặn điều đó.

- Sổ Momo và câu tiếng Đức cũng theo luật đó. e2e bật sổ, chơi, nghe lại, rồi kiểm rằng không có lượt gọi nào ra mạng. Giọng đọc chỉ chọn loại chạy tại máy (`localService`), vì có giọng gửi chữ lên máy chủ của hãng để đọc.
- Dữ liệu đọc từ `localStorage` vẫn là dữ liệu lạ: có thể hỏng hoặc bị sửa. Sổ chỉ nhận những mã trang có thật, còn lại bỏ qua, nên không có gì lạ lọt vào giao diện.

## Bài học về trạng thái

Cú chạm gồm `pointerdown` rồi mới tới `click`. Bộ đếm "để yên" nghe `pointerdown` nên Momo đã được tính là tỉnh trước khi `click` hỏi "có đang ngủ không", và cảnh ngáp dậy không bao giờ hiện. Đây là lỗi *kiểm tra sau khi trạng thái đã đổi*, cùng họ với lỗi TOCTOU trong bảo mật. Cách sửa: chụp lại câu trả lời ngay lúc cử chỉ bắt đầu, rồi dùng bản chụp đó.

## Giữ chân mà không thao túng

Thú ảo kiểu cũ giữ người chơi bằng cảm giác có lỗi: bỏ đi thì nó chết. Ở đây có trần cho mọi điều khó chịu: dỗi tối đa 15 giây, tự hết, vuốt má là hết ngay. Vắng lâu thì Momo nói "Nhớ bạn ghê!", không trách, không mất gì.
