# 45. Hai trăm địa chỉ, một danh sách được phép

Tìm việc giờ đọc tin thẳng từ trang tuyển dụng của hơn 200 công ty. Trước đó server chỉ gọi đúng hai nơi.

## Mối đe dọa

**Ai:** người lập được một bảng tin trên Greenhouse, Ashby, Lever hay Personio (ai cũng đăng ký được), hoặc kẻ chiếm được bảng tin của một công ty. **Muốn gì:** đưa link lừa đảo tới người đang tìm việc, hay làm sập việc tìm của mọi người. **Cách nào:** nhét link, mã tin hay XML độc vào tin.

## Cách chặn

- **Khớp nguyên địa chỉ, không khớp host.** "Cho phép `api.ashbyhq.com`" nghe chặt, nhưng nghĩa là cho phép mọi bảng tin trên đó, kể cả của kẻ tấn công. Danh sách được phép là tập địa chỉ dựng từ `companies.ts`: thêm một công ty chỉ mở đúng một địa chỉ.
- **Không dùng link trong tin.** Mỗi tin có sẵn link, nhưng đó là chữ của người lạ. Ta chỉ lấy mã tin, kiểm khuôn (`1/../../x` bị loại), rồi tự ghép link. Tên công ty cũng lấy từ danh sách.
- **Không có bộ đọc XML.** Personio trả XML, mà XML có hai bẫy nổi tiếng: thực thể ngoài (XXE, bắt server đọc địa chỉ nội bộ) và thực thể lồng nhau (vài dòng nở thành hàng GB). Ta chỉ tìm vài thẻ bằng `indexOf`: không có chỗ nào mở thực thể, nên không có gì để nổ.
- **Người dùng không kích hoạt được bão.** Lượt tìm chỉ đọc đệm; cron lo việc tải. Nếu mỗi lượt tìm gọi 200 nơi thì một tài khoản bấm liên tục là đủ để app bị các hệ thống tuyển dụng chặn.
- **Hỏng ít thì bỏ qua, hỏng nhiều thì dừng.** Một công ty lỗi chỉ vắng mặt. Quá nửa nhóm lỗi thì nhiều khả năng lỗi ở phía ta, nên giữ đệm cũ thay vì ghi đè bằng danh sách cụt.

## Hỏng khi nào

- Ai đó thêm công ty bằng cách nới danh sách theo host "cho tiện".
- Công ty đổi hệ thống tuyển dụng: bảng cũ trả 404 và công ty lặng lẽ biến mất. Chưa có gì báo việc này.
- Đoán "ở Đức" từ chữ địa điểm: thị trấn nhỏ không kèm tên nước thì bị bỏ sót.

## Thử phá (đã thử), `test/worker/company-source.test.ts`

- Đổi `COMPANY_FEEDS.has(url)` thành kiểm theo host: các test `chặn https://...` đỏ.
- Bỏ dòng kiểm `JOB_ID`: hai test `mã tin ... không dựng được link` đỏ. Các mã còn lại vẫn bị chặn, vì `parseJobAd` là lớp thứ hai.
- Bỏ dòng `failed * 2 > companies.length`: `mọi công ty sập: giữ tin cũ` đỏ.
- Cho lượt tìm tự tải (bỏ `peek`): lần đầu **không test nào đỏ**, vì test dùng đệm vừa tải xong nên đằng nào cũng không gọi. Sửa test cho đệm 3 giờ tuổi thì mới đỏ. Bài học: thử phá còn để kiểm chính cái test.
