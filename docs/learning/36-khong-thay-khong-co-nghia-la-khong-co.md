# Bài 36: Không thấy không có nghĩa là không có

## Vấn đề

Bài nối cặp có một luật: nối trượt thì lúc xong Momo không ra khen. Test viết thế này:

```ts
await expect(page.locator(".study .momo")).toHaveCount(0);
```

Test xanh. Rồi phá thử: sửa code để Momo **luôn** ra khen. Test vẫn xanh.

## Vì sao

`toHaveCount(0)` không nhìn một lần. Nó thử lại nhiều lần trong vài giây, tới khi đúng. Momo hiện ra sai chỗ, nhưng 0,9 giây sau app sang thẻ mới, Momo biến mất, và test thấy số 0 mà nó đang chờ.

Với điều **phải có**, thử lại là tốt: chờ tới khi nó hiện. Với điều **không được có**, thử lại là cho lỗi thêm thời gian để giấu mình.

Test thứ hai cùng bài cũng xanh oan, theo cách khác. Nó đếm tiếng đọc "từ lúc meow trở đi", nên một tiếng đọc thừa ngay trước meow nằm ngoài chỗ nó nhìn.

## Liên quan gì tới security

Gần hết test tấn công là câu phủ định: người lạ **không** đọc được, khóa **không** ra log, máy người nhận **không** gọi ra ngoài. Câu phủ định dễ xanh oan, vì có nhiều cách để không thấy gì:

- nhìn quá muộn, dấu vết đã mất;
- nhìn sai chỗ;
- nhìn trước khi việc đó kịp xảy ra;
- request hỏng vì lý do khác, chưa tới lớp chặn mình muốn thử.

Vì vậy một test phủ định cần hai điều kèm theo:

1. **Chứng minh việc đó đã có cơ hội xảy ra.** Ở đây là chờ bài nối xong, rồi đếm ngay một lần, không thử lại.
2. **Phá lớp chặn và thấy test đỏ.** Đây là cách duy nhất biết test đang nhìn đúng chỗ.

**Bài học:** test xanh chỉ nói "tôi không thấy lỗi". Phá thử mới trả lời được "nếu có lỗi thì tôi có thấy không".
