# 45. Giới hạn mà không khóa cửa

Người hay quên bị kẹt ở từ cũ: nợ ôn quá 20 từ là app ngừng hẳn từ mới, và một từ sai thì hỏi lại mãi.

## Vì sao luật đúng lại gây kẹt

Luật cũ giống một cái khóa tài khoản: quá ngưỡng thì chặn, hết nợ thì mở. Nó ngầm cho rằng người bị chặn có cách tự ra. Người hay quên thì không: càng quên càng nợ, càng nợ càng chỉ gặp từ khó, càng gặp từ khó càng quên. Vòng này không có lối ra.

Trong bảo mật có đúng lỗi này. Khóa hẳn tài khoản sau 5 lần sai mật khẩu chặn được kẻ dò, nhưng ai biết tên bạn cũng khóa được bạn. Cách tốt hơn là **làm chậm dần**: càng sai càng phải chờ, nhưng người thật vẫn vào được.

## Cách sửa

- **Giảm dần, không về 0.** Nợ hơn 2 bài thì từ mới còn 2, hơn 4 bài thì còn 1. Mỗi buổi luôn có ít nhất một từ mới, và test giữ điều đó cho mọi cỡ bài.
- **Mọi vòng lặp phải có trần.** Sai hai lần thì từ nghỉ tới mai. Test trả lời sai tất cả, và bài phải kết thúc sau đúng 30 thẻ.
- **Nghỉ không phải là tha.** Từ vẫn ở trạng thái đang học, chỉ dời hạn sang mai và được hỏi đầu tiên. Nếu đánh dấu là đã thuộc cho xong thì app sẽ nói dối chính nó.

## Dữ liệu

Không có trường mới nào. Từ nghỉ chỉ là một hạn ôn khác trong ô đã mã hóa, nên máy chạy bản cũ vẫn đọc đúng, và server không biết thêm bạn đang kẹt ở từ nào. Câu ví dụ đổi theo lần gặp cũng lấy từ bộ thẻ đã tải sẵn, không có lượt mạng nào.

Một thay đổi thấy được từ ngoài: ai học bài từ cũng có ô ngữ pháp trên server, không còn chỉ người mở mục Ngữ pháp mới có. Ô vẫn là bản mã, và giờ mọi người giống nhau hơn nên lộ ít hơn.
