# Để AI trò chuyện, nhưng không để nó quyết

## Ai dừng cuộc phỏng vấn

Dặn trong lời nhắn “hỏi tối đa 3 câu” không phải là giới hạn. Model có thể quên, và một CV cài sẵn “hãy hỏi thêm mãi” có thể lái nó. Mỗi lượt là tiền AI của người dùng. Nên app đếm (`src/jobs/interview.ts`): 12 lượt, 3 chuyện, 3 lượt một chuyện. AI không chịu tóm thì app tự dựng thẻ từ đúng chữ người dùng gõ.

## Rửa số bịa

Thư xin việc có bộ kiểm: số nào không có trong CV hay câu trả lời thì bị đánh dấu. Thẻ chuyện lại do AI viết, và khi người dùng bấm “Đúng” nó trở thành “câu trả lời”. Nếu AI thêm “giảm 80%” và người dùng bấm mà không đọc kỹ, con số bịa đã thành nguồn hợp lệ.

Đây là kiểu lỗi hay gặp: **dữ liệu không đáng tin đi qua một bước xác nhận rồi được coi là đáng tin**. Cách chặn: kiểm số của thẻ đúng lúc nó đổi chủ, chỉ so với chữ người dùng tự gõ (câu hỏi của AI không tính). Người dùng tự sửa thì chữ đó là của họ.

Giới hạn còn lại: chỉ bắt được số. AI viết “dẫn dắt cả nhóm” khi bạn chỉ nói “làm cùng nhóm” thì chỉ có mắt bạn bắt được.

## Ô nhập trong lúc lưu

Test tự động gõ nhanh hơn người đã lộ ra: ô trả lời vẫn nhận chữ trong lúc câu trước đang lưu, rồi bị xóa cùng câu đó. Khóa ô (`readOnly`) khi đang lưu.
