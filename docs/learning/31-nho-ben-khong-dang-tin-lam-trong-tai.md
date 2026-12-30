# Bài 31: Nhờ bên không đáng tin làm trọng tài

## Vấn đề

Mỗi ngày một câu hỏi cho hai người. Luật chơi: trả lời xong mới được xem câu của người kia. Ai giữ luật đó?

- **Máy của bạn giữ:** bản mã đã nằm trên máy, app chỉ "chưa hiện". Mở công cụ nhà phát triển là đọc được. Giấu ở giao diện không phải là giấu.
- **Server giữ:** server nắm hai hộp kín và chỉ giao khi đủ cả hai. Server không mở được hộp, nhưng giữ được thứ tự.

App chọn cách hai. Server không cần đáng tin để đọc, chỉ cần làm đúng một việc: chưa đủ hai câu thì chưa giao.

**Bài học:** "không tin server" không có nghĩa là không giao việc gì cho nó. Hãy hỏi: nếu nó làm sai, ta mất gì?

## Nếu server làm sai thì mất gì

| Server làm gì | Mất gì |
|---|---|
| Đọc câu trả lời | Không được. Hộp mã hóa bằng khóa của hai người |
| Đổi câu trả lời, hay tráo ngày | Không được. Ngày và người gửi nằm trong phần được xác thực |
| Giao sớm cho người ấy | Người ấy xem trước được. Đây là lỗ hổng thật, ghi trong `docs/protocol.md` |
| Giấu một câu, hay báo "đã trả lời" khi chưa | Máy không biết |

Cách chặn việc giao sớm là cam kết bằng mã băm: mỗi người gửi mã băm trước, mở câu sau. Đổi lại, người trả lời trước phải mở app thêm một lần nữa. Với một trò chơi giữa hai người yêu nhau, cái giá đó không đáng. Nhưng phải viết ra là đã chọn như vậy.

## Câu hỏi cũng là thông tin

Server biết hôm nay hai bạn trả lời lúc nào. Nếu ai cũng nhận cùng một câu mỗi ngày, server biết luôn hai bạn đang nói về chuyện gì. Nên thứ tự 120 câu được xáo bằng khóa của cặp: hai máy tự tính ra cùng một câu, còn server chỉ thấy ngày.

## Một cửa ra duy nhất

Có ba lúc server gửi câu trả lời: mở phòng, có câu mới, xem ngày cũ. Nếu mỗi nơi tự kiểm "đủ hai câu chưa" thì sớm muộn một nơi quên. Nên chỉ một hàm (`dailyFor`) được đọc bảng này, và luật nằm trong hàm đó.

## Tên ngày cũng là dữ liệu lạ

Máy cất câu trả lời theo ngày: `days[ngày]`. Ngày đó do server gửi tới. Server gian gửi `__proto__` hay một từ khóa nội bộ của app thì sao? CodeQL chỉ ra chỗ này trước khi gộp. Giờ máy chỉ nhận chuỗi là một ngày có thật, sai thì bỏ cả khung.

**Bài học:** kiểm nội dung hộp thôi chưa đủ. Nhãn dán ngoài hộp cũng do người khác viết.

## Đồng hồ của ai

Máy chỉnh sai giờ có thể trả lời câu của tuần sau, hoặc sửa lại chuyện cũ. Ngày tính theo giờ UTC của server, chỉ nhận hôm nay và hôm qua. Câu đã gửi thì không ghi đè được: nếu được, bạn đọc câu của người ấy rồi sửa câu của mình.
