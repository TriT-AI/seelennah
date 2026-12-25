# Bài 24: Gửi ảnh và xem trước link mà không phá lời hứa

## Vấn đề

Dán link YouTube chỉ thấy một dòng URL, và không gửi được ảnh. App chat nào cũng có hai thứ này, nhưng ở app mã hóa đầu cuối thì mỗi thứ mở một cửa riêng.

## Mối đe dọa

**Ảnh mang theo nhiều hơn thứ nhìn thấy.** Ảnh chụp bằng điện thoại ghi sẵn GPS và giờ chụp trong EXIF. Người đã tắt chia sẻ khoảng cách mà gửi ảnh gốc là vẫn lộ vị trí. Nên máy luôn vẽ lại ảnh qua canvas, kể cả khi ảnh đã nhỏ.

**Ảnh từ người kia là dữ liệu lạ.** Tệp vài KB có thể khai 60.000 × 60.000 điểm và làm sập trình duyệt. Mã hóa đúng chỉ chứng minh *ai* gửi, không chứng minh nội dung lành. Nên đọc cỡ từ đầu tệp trước khi đưa cho trình duyệt.

**Xem trước link là một request có người gửi nó.** Nếu máy người nhận mở trang thì chỉ cần gửi link là lấy được IP và biết lúc họ đọc tin. Nếu server mở trang thì server biết link.

**Server mở URL người dùng đưa là SSRF.** Kiểm URL lúc đầu chưa đủ: trang công khai trả về `Location: https://169.254.169.254`. Phải tự đi theo chuyển hướng và kiểm lại từng bước.

**Thẻ có thể nói dối.** Tiêu đề do máy người gửi dựng. Thẻ ghi "Vietcombank" mà mở evil.vn là lừa đảo. Nên tên miền trên thẻ do máy nhận tự lấy từ link sẽ mở, và thẻ không có chỗ chứa URL.

## Đánh đổi đã chọn

Server được thấy link, chỉ khi người gửi bật, chỉ trong bộ nhớ. Đây là ngoại lệ thứ năm trong `CLAUDE.md`. Không bật thì link vẫn bấm được.

## Tự thử phá

Đã thử, mỗi lần đều có test đỏ:

- Bỏ dòng kiểm URL trong `visit`, hoặc đổi `redirect: "manual"` thành `"follow"`: 6 test đỏ.
- Bỏ `sender = ?` khi xóa ảnh: người kia xóa được ảnh của mình.
- Bỏ kiểm `frozen` trong `getPhoto`: hủy ghép rồi vẫn tải được ảnh.
- Bỏ `jpegSize` trong `loadPhoto`: SVG và ảnh bom lọt qua.

## Bắt được trên đường đi

Tắt xem trước trong Cài đặt rồi mà màn chat vẫn gửi link lên server. Màn chat không bị gỡ khi mở Cài đặt, và nó giữ bản sao riêng của công tắc. Công tắc quyền riêng tư phải có **một** nguồn sự thật. Test e2e "tắt trong Cài đặt" giữ chỗ này.

## Giới hạn

- Trang chặn bot (thường là Facebook, Instagram, TikTok, Shopee) có thể không cho thẻ. App nói thật mình là bot chứ không giả làm trình duyệt.
- Chưa thử trên iPhone thật: ảnh HEIC, ảnh 48 MP, và bảng lưu ảnh.
