# Bài 39: Chấm phát âm mà không cần nghe trộm

## Vấn đề

App học tiếng nào cũng có nút micro và một con số "phát âm đúng 87%". Muốn có con số đó thì phải gửi giọng của bạn cho một máy chủ chấm. Trình duyệt có sẵn `SpeechRecognition`, dùng chỉ mất vài dòng, và nhìn vào code thì không thấy một địa chỉ mạng nào. Nhưng âm thanh vẫn đi tới hãng làm trình duyệt.

Với một app hứa "chỉ hai bạn nghe được", đó là lời hứa bị phá bởi một hàm trông vô hại.

**Luật rút ra:** gặp một API trình duyệt mới, hỏi "nó tính ở đâu". Không thấy `fetch` trong code của mình không có nghĩa là không có gì rời máy. Lần trước gặp chuyện này là với giọng đọc: chỉ dùng giọng có `localService`.

## Cách làm ở đây

Nghe câu mẫu, nói theo, nghe lại chính mình, rồi tự chấm. Nghiên cứu về nói theo (shadowing) cho thấy phần có ích là việc nghe kỹ và nói lại, không phải con số.

Đánh đổi: tự chấm thì có thể dễ dãi. Nên ở ngữ pháp, bậc nói xen kẽ với bậc gõ, để lịch ôn không chỉ dựa vào lời tự khai.

## Hai bản ghi, hai số phận

| | Nói theo | Nhiệm vụ nói |
|---|---|---|
| Để làm gì | Luyện, có thể rất vụng | Gửi cho người kia |
| Nằm ở đâu | Bộ nhớ của một thẻ | Bộ nhớ, rồi thành bản mã như tin thoại |
| Có nút Gửi không | Không có trong code | Có |

Hai phần dùng chung một lớp `Recorder`, nhưng mỗi phần một đối tượng riêng. Nếu dùng chung một bản ghi thì chỉ cần một lỗi thứ tự là câu nói vụng bị gửi đi. Cách chắc nhất để một thứ không bị gửi nhầm là chỗ đó **không có đường nào để gửi**, chứ không phải là nhớ kiểm tra trước khi gửi.

## Micro phải tắt ở mọi lối ra

Thẻ nói theo có năm lối ra: bấm Dừng, Để sau, Hoàn tác, Dừng học, ẩn app. Thay vì tắt micro ở từng nút, việc tắt gắn vào lúc thẻ biến mất. Thêm lối ra thứ sáu thì nó vẫn đúng.

Test đếm số track micro còn sống (`readyState === "live"`), không nhìn giao diện: giao diện có thể nói "đã dừng" trong khi micro còn mở (bài 33).

## Giới hạn

- Người đứng cạnh vẫn nghe được bạn. Nút "Để sau" là cho lúc đó.
- Người kia nghe được nhiệm vụ nói thì giữ lại được, như mọi tin thoại.
