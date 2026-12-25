# Bài 21: Mất mạng mà không mất bài, và server vẫn không đọc được

## Việc cần làm

Viết thư và CV mất vài phút. Điện thoại khóa màn hình hay qua hầm là kết nối đứt, và mọi thứ làm lại từ đầu, trả tiền AI lần nữa. Muốn: đứt thì nối lại, app chết thì làm tiếp, viết xong thì không bao giờ phải viết lại cho cùng một công việc.

## Tìm lỗi trước khi thêm hạ tầng

Phản xạ đầu tiên là "cho server chạy nền". Nhưng đọc `drafting.ts` thì thấy hai lỗi nằm ngay trong máy, server có chạy nền cũng không cứu được:

1. Bản đầu đã đúng khuôn, app gọi AI sửa lần hai. App chết lúc đó thì bản đầu mất, vì nó chỉ ở bộ nhớ.
2. Mất mạng ở lượt sửa: code trả bản đầu về để lưu, nhưng lưu cũng cần mạng. Lưu hỏng một lần là bỏ.

Bài học: **lưu trước, làm tiếp sau**. Thứ đã trả tiền phải nằm ở chỗ bền trước khi bắt đầu việc kế tiếp có thể hỏng.

## Mối đe dọa 1: người vào được database

**Ai:** người vận hành, hay ai lấy được bản sao D1 hoặc kho của Durable Object. **Muốn:** đọc CV, thư, token.

Cách phổ biến để nối lại luồng AI là ghi từng mẩu chữ vào Redis. Làm vậy thì thư nằm trên server dạng đọc được. Ở đây:

- Chữ đang viết, yêu cầu và token chỉ ở **bộ nhớ** của `AiRunDO`.
- Xong thì niêm phong bằng khóa **công khai** của người dùng rồi mới ghi. Server có hộp mà không có chìa, như thả thư qua khe.
- Bản lưu lâu dài (`draft:<id>`, `written`) do **máy** mã hóa bằng `jobKey`. Server chưa bao giờ có khóa này.

Cái giá phải nhận: bộ nhớ server giữ chữ rõ lâu hơn, tới 4 phút sau khi máy ngắt. Người deploy code đã sửa đọc được bộ nhớ đó, như trước nay. Mã hóa trên đĩa không chặn được họ, và ta nói thẳng điều đó.

Có một cám dỗ: lưu luôn yêu cầu đã mã hóa bằng `JOBS_KEK` để instance chết thì server tự chạy lại. Không làm. Server phải mở được thì mới chạy lại được, tức là thêm một chỗ server đọc được CV và token, chỉ để cứu trường hợp hiếm mà máy tự gửi lại là xong.

## Mối đe dọa 2: tự nối lại thành tự đốt tiền

Mất mạng có hai kiểu mà máy không phân biệt được: yêu cầu chưa tới, hoặc đã tới mà hồi âm bị mất. Gửi lại bừa thì kiểu hai gọi AI hai lần.

Cách chặn: máy đặt `id` **trước** khi gửi, và cất số ngẫu nhiên sinh ra `id` vào kho trước cả lúc gửi. Cùng `id` thì server nối vào lượt cũ. Đây là **idempotency key**, cách các cổng thanh toán tránh trừ tiền hai lần.

Cùng chuyện đó xảy ra với việc lưu ô: ghi xong mà mất hồi âm, gửi lại thì server báo `stale`, trông như máy khác vừa sửa. `putBox` so hộp trên server với hộp vừa gửi. Mỗi lần niêm phong ra một hộp khác nhau, nên trùng hộp là chính mình.

Số lượt đã gọi cũng được cất, nên làm tiếp bao nhiêu lần thì tổng vẫn không quá 3 lượt mỗi phần.

## Mối đe dọa 3: tính năng mới mở cửa tấn công mới

Trước đây lượt AI chạy trong Worker, thời gian chờ mạng không tính tiền. Chuyển sang Durable Object thì **thời gian thức** bị tính, và phần miễn phí dùng chung với chat. Một tài khoản nối "AI" giả trả lời từng chữ thật chậm giữ được instance thức cả ngày: 86.400 giây x 0,128 GB = 11.059 GB-s, là 85% của 13.000. Một người đánh sập chat của mọi người mà không vượt trần nào đang có.

Sửa: mỗi người 60 phút mỗi ngày. Hết thì chuyển tiếp thẳng như cũ, không từ chối. Và "Xóa dữ liệu" không xóa bộ đếm này, không thì nó thành nút lấy lại phần của ngày.

Bài học: đổi nơi chạy là đổi thứ bị tính tiền. Mỗi lần chuyển việc sang hạ tầng khác, hỏi lại "một người cố ý thì đốt được bao nhiêu?".

## Mối đe dọa 4: mất kết nối không còn nghĩa là hủy

Trước đây bấm Hủy là ngắt kết nối, server thấy ngắt thì dừng AI. Nay ngắt kết nối nghĩa là "chờ tôi", nên Hủy phải là một lệnh riêng (`DELETE`). Quên chỗ này thì người dùng bấm Hủy mà tiền vẫn chạy. Rời màn viết hồ sơ thì để chạy tiếp; rời các màn khác thì vẫn hủy, vì không có chỗ nào nhận kết quả.

## Đã thử phá

Sửa code như dưới đây, và test đỏ:

| Phá | Test đỏ ở |
|---|---|
| Cất chữ rõ thay vì hộp | `ai-run.test.ts`, "người đọc được kho dữ liệu" |
| Mọi người chung một instance | "người khác biết id" |
| Bỏ AAD, bỏ đệm | "app tắt hẳn rồi mở lại", "độ dài hộp" |
| Máy ngắt thì hủy AI | "mất mạng giữa chừng" |
| Đăng xuất không dọn | "đăng xuất: dừng lượt đang chạy" |
| Gửi lại cùng `id` thì gọi AI lần nữa | "gửi lại cả yêu cầu khi lượt đang chạy" (lần đầu phá chỗ này **không** test nào đỏ, nên test được thêm) |
| Không cất trước lượt sửa | `jobs-work.test.ts`, "app bị tắt lúc đang sửa" |
| Nhận hộp của máy kia là của mình | `jobs-data.test.ts`, "máy KHÁC cũng ghi" |

## Giới hạn

- Kho `written` chứa một ô (khoảng 6 tới 10 bản). Đầy thì bỏ bản cũ nhất. Bản **đang dùng** của mỗi công việc nằm trong bản soạn, không bị bỏ.
- Làm tiếp chỉ được trên chính máy đang viết dở. Bản đã xong thì máy nào của bạn cũng thấy.
- Deploy đúng lúc AI đang viết thì mất lượt đó, máy gửi lại một lần.
- Chưa đo thời gian Durable Object trên Cloudflare thật, chưa thử khóa màn hình trên iPhone thật.
