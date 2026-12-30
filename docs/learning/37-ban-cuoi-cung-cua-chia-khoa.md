# Bài 37: Bản cuối cùng của chìa khóa

## Vấn đề

Tiến độ học chỉ nằm trên một máy, mất máy là mất hết. Muốn có bản sao trên server mà server không đọc được, thì phải mã hóa. Mã hóa xong thì câu hỏi khó không còn là "ai đọc được" mà là "khóa nằm ở đâu, và lúc nào thì mất".

## Mỗi loại dữ liệu một khóa

| Khóa | Vì sao không dùng nó cho tiến độ học |
|---|---|
| Khóa phòng | Người ấy cũng giữ. Bạn hay quên từ nào là chuyện riêng |
| Khóa mở bản sao | Đổi theo mã khôi phục, đổi mã là phải mã hóa lại hết |
| Khóa Tìm việc | Lộ một khóa thì mất cả hai kho |

Nên có `studyKey` riêng. Nó được cất trong bản sao khóa, và bản sao khóa mở bằng mã khôi phục hay passkey.

## Lỗi thật: máy tự xóa chìa khóa của mình

1. Máy A giữ khóa thật. Server đã có dữ liệu khóa bằng nó.
2. Trên máy B, bạn quên mã nên bấm "Không còn mã". B chưa từng có khóa, nên bản sao khóa mới cũng không có.
3. Quay lại A. App hỏi mã mới, bạn nhập đúng.
4. A dựng lại két **chỉ từ bản sao mới**, và bỏ khóa đang có.

Khóa thật vừa mất bản cuối cùng, và dữ liệu trên server không bao giờ mở lại được. Không có kẻ tấn công nào: người dùng làm đúng mọi bước app bảo. Lỗi này có từ lúc làm Tìm việc, mọi test đều xanh, và chỉ lộ ra khi một người soát chưa biết gì về code đi theo từng đường một.

**Luật rút ra:** trước khi thay két cũ bằng két mới, hỏi "trong két cũ có thứ gì là bản duy nhất không". Két của đúng tài khoản này thì giữ lại khóa mà bản mới thiếu. Két của tài khoản khác thì tuyệt đối không.

## Gộp mà không bao giờ lùi

Server có thể trả bản cũ, dù cố ý hay do lỗi. Không ngăn được, nhưng làm cho nó vô hại được: gộp hai bản thì lấy phần tiến xa hơn, nên bản cũ gộp vào không đổi được gì.

Thiết kế đầu tiên lấy "lần ôn gần nhất". Nghe hợp lý, nhưng thử với máy mới chưa kéo xong: bạn học lại một từ đã ôn 8 lần, lần học mới là gần nhất, và 8 lần kia mất. Nên đổi thành **số lần ôn nhiều hơn**. Con số này chỉ tăng, và cũng không phụ thuộc đồng hồ của máy.

Test không thử vài ca tự nghĩ ra, mà sinh 300 bộ ba ngẫu nhiên rồi đòi: gộp theo thứ tự nào cũng ra một kết quả. Nó tìm được một góc tôi không nghĩ tới: hai máy mỗi bên học nửa ngày, hôm sau mới gộp, thì ngày đó có thể không được tính. Góc này để lại và ghi rõ trong `protocol.md`.

## Bản mã vẫn kể chuyện

Server không biết từ nào, nhưng biết:

- ô nào đổi lúc nào, tức là bạn học lúc mấy giờ;
- cỡ ô làm tròn 1 KB, tức là bạn học nhiều hay ít.

Giấu được cả hai thì phải gửi dữ liệu giả đều đặn, tốn pin và hạn mức. Với một app học từ vựng thì không đáng, nhưng phải nói ra chứ không được im lặng.

## Tự thử phá

- Bỏ bước giữ khóa khi nhập mã mới: test đỏ.
- Cho phần kéo về gộp vào giữa bài: lần đầu test vẫn **xanh**, vì nó chỉ nhìn kết quả sau khi đóng bài. Phải đọc thẳng dữ liệu trong máy lúc giữa bài thì mới đỏ.
- Bỏ bước kiểm tài khoản trước khi ghi: test đăng xuất giữa lúc đồng bộ đỏ.

## Giới hạn

- Máy mới chưa có gì để so, nên không biết server đã giấu ô hay trả bản cũ.
- Mất cả mã khôi phục, passkey lẫn mọi máy thì mất tiến độ. Đó là cái giá của việc server không mở được.
