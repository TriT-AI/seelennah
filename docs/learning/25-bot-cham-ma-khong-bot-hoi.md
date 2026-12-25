# Bài 25: Bớt chạm mà không bớt quyền quyết

## Vấn đề

App bắt người mới khai AI và CV trước khi cho xem một tin tuyển dụng. Từ một tin tới lúc nộp phải đi qua nhiều màn chỉ để bấm "tiếp". Nhưng vài cú chạm "thừa" lại chính là chỗ người dùng đồng ý, nên không thể cứ thấy là cắt.

**Cách phân biệt:** hỏi "bỏ cú chạm này thì người dùng mất quyền quyết định điều gì?". Không mất gì thì bỏ. Mất thì giữ, và làm cho nó rõ hơn.

- Bỏ được: màn "Tạo mã mời", nút "Đọc tin" sau khi đã bấm Soạn, lần quét Face ID thứ hai.
- Phải giữ: "Đúng" cho điều AI đoán, xem từng câu AI tự thêm, nút "Bật" bản sao bằng passkey.

## Mối đe dọa

**Khóa đứng sau một việc có thể treo.** Đăng xuất từng tắt thông báo đẩy *trước* khi xóa khóa. Trên iPhone giả lập bước nào đó không bao giờ trả lời, nên khóa còn nguyên trong khi người dùng tưởng đã mất. `catch` không cứu được, vì treo không phải là lỗi. Việc bảo vệ phải làm trước, việc phụ làm sau và có hạn giờ.

**Lấy sớm không được thành bật sớm.** Lúc tạo passkey, trình duyệt trả luôn bí mật PRF, đủ để cất bản sao mà không quét lại. Nhưng ai chiếm được iCloud sẽ mở được bản sao đó. Nên bí mật chỉ nằm trong bộ nhớ, chưa bấm "Bật" thì chưa có gì được tạo hay gửi, bấm "Để sau" là ghi đè bằng 0. Có một bẫy: app bị khóa đúng lúc đang gửi thì bí mật thành 32 byte 0, và khóa bằng số 0 thì ai cũng mở được. Vì vậy hàm gửi dùng bản chép riêng.

**PDF là chương trình đội lốt giấy.** pdf.js từng cho PDF chạy mã. Worker nghe có vẻ tách biệt, nhưng worker cùng nguồn vẫn mở được IndexedDB, nơi có khóa chat. Nên có hai lớp: CSP riêng của file worker cấm mọi kết nối, và gỡ IndexedDB trước khi nạp thư viện. Mỗi lớp chặn thứ lớp kia bỏ sót.

**Chữ vô hình.** PDF có thể chứa câu trắng trên nền trắng viết cho AI đọc. App không đoán câu nào xấu. Nó đưa mọi chữ vào ô, để thứ AI sẽ đọc cũng là thứ người dùng thấy.

**Nút lưu luôn trong tầm ngón cái.** Càng dễ bấm "Đã xem xong" thì càng dễ ký vào câu AI bịa. Nút đó chỉ mở sau khi đi qua từng chỗ, và "đã xem" gắn với chữ của chỗ đó: chữ đổi thì phải xem lại.

## Tự thử phá

Đã thử, mỗi lần đều có test đỏ:

- Gửi nguyên câu trả lời tạo passkey: 5 test đỏ vì bí mật PRF nằm trong request.
- Bỏ lớp gỡ quyền của worker: worker mở được IndexedDB. CSP riêng vẫn chặn `fetch`, ở cả Chromium lẫn WebKit.
- Để bước tắt thông báo treo mãi: khóa vẫn phải biến mất.

## Test xanh chưa phải là đúng

Tự review và CI tìm thêm 14 lỗi, dù mọi test đều xanh. Ba lỗi đáng nhớ:

- **Thanh tab nằm ngoài màn hình.** Playwright tự cuộn tới nút rồi mới bấm nên không thấy gì lạ. Chỉ ảnh từ iPhone giả lập cho thấy. Giờ test đo thẳng vị trí thanh tab.
- **Tự đăng xuất mà bị báo "Bạn đã bị đăng xuất".** Báo động giả dạy người ta lờ báo động thật. Test đầu tiên viết cho lỗi này vẫn xanh khi gỡ bản sửa, vì nó làm chậm nhầm chỗ. Phá thử mới lộ ra.

- **Test đo quá sớm.** Trên iPhone nhỏ, nút "Tìm" bị thanh tab che 59 px. Máy nhanh đo trước khi màn kịp co nên vẫn xanh; máy GitHub chậm hơn thì đỏ. Test chỉ đỏ trên CI chưa chắc là "chập chờn": tìm ra nguyên nhân rồi mới kết luận.

Bài rút ra: viết test hồi quy xong thì gỡ bản sửa ra một lần. Test không đỏ thì chưa canh được gì.

## Giới hạn

- Worker cùng nguồn không phải hộp cát thật. Muốn hơn phải dùng tên miền riêng.
- Ghi đè bằng 0 chỉ giảm rủi ro: trình duyệt có thể còn bản chép khác trong bộ nhớ.
- iPhone thật chưa thử. Máy nào không trả bí mật lúc tạo passkey thì vẫn quét hai lần như cũ.
