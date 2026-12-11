# Giao thức mã hóa v1

Mọi giá trị nhị phân truyền đi ở dạng base64url không đệm. `||` là nối byte. Thư viện: libsodium; riêng HKDF và AES-GCM dùng WebCrypto.

## Mã khôi phục

- `seed` = 20 byte ngẫu nhiên. Mã hiển thị = base32 Crockford của `seed` (32 ký tự) + 4 ký tự kiểm tra (20 bit đầu của SHA-256(seed)), chia 9 nhóm.
- `backupKey` = HKDF-SHA256(seed, info `seelennah/backup-key/v1`), 32 byte.
- `signSeed` = HKDF-SHA256(seed, info `seelennah/recovery-sign/v1`), 32 byte → cặp khóa Ed25519. Server chỉ giữ khóa công khai.
- Khôi phục: ký chuỗi `seelennah/recover/v1:<origin>:<challenge>`. Challenge dùng một lần, hạn 5 phút.

## Bản sao khóa

XChaCha20-Poly1305 với `backupKey`, AAD `seelennah/backup/v1`, dạng `nonce(24) || bản mã`. Nội dung JSON: tên gọi và khóa của từng phòng.

## Mở bản sao bằng passkey

Passkey có PRF tạo ra một bí mật 32 byte, chỉ máy đã quét Face ID mới có. Máy dùng nó cất thêm một bản `backupKey`.

- Đầu vào PRF: chuỗi cố định `seelennah/prf/v1`, do app đặt, không lấy từ server.
- `wrapKey` = HKDF-SHA256(kết quả PRF, info `seelennah/passkey-wrap/v1`), 32 byte.
- `wrappedKey` = XChaCha20-Poly1305(`backupKey`) bằng `wrapKey`, dạng `nonce(24) || bản mã`. AAD là JSON `["seelennah/passkey-wrap/v1", userId, credentialId]`.

Server chỉ giữ `wrappedKey`. Trình duyệt để kết quả PRF chung gói với câu trả lời đăng nhập, nên **máy phải xóa nó trước khi gửi**. Đổi mã khôi phục thì `backupKey` đổi, nên server xóa mọi `wrappedKey` cũ.

**Đánh đổi:** ai chiếm được nơi đồng bộ passkey (iCloud, Google) sẽ mở được bản sao. Vì vậy người dùng phải tự bật.

## Ghép cặp

`s` = 32 byte ngẫu nhiên trong mã mời, **server không bao giờ thấy**. Mã mời = `SN1.<id>.<s>`. `MAC(x)` = BLAKE2b-256 có khóa `s`.

| Bước | Ai gửi | Nội dung |
|---|---|---|
| 1 | A | `commit` = BLAKE2b-256(`seelennah/commit/v1` \|\| pubA \|\| nonceA) |
| 2 | B | pubB, MAC(`join` \|\| id \|\| commit \|\| pubB) |
| 3 | A | pubA, nonceA, MAC(`reveal` \|\| id \|\| commit \|\| pubA \|\| nonceA \|\| pubB) |

- `transcript` = `seelennah/pair/v1` \|\| id \|\| commit \|\| pubA \|\| nonceA \|\| pubB
- `K` = HKDF-SHA256(X25519(của mình, của người kia) \|\| s, salt = SHA-256(transcript), info `seelennah/room-key/v1`)
- Emoji = 24 bit đầu của HKDF cùng đầu vào, info `seelennah/emoji/v1`, chia bốn nhóm 6 bit.

Sau bước 3, A chỉ chấp nhận đúng pubB đã lộ khóa cho. Server đổi sang pubB khác thì hủy.

**Vì sao có cam kết?** Nếu A lộ pubA ngay ở bước 1, kẻ đứng giữa có `s` có thể thử hàng triệu khóa tới khi 4 emoji trùng. Có cam kết, họ phải chọn khóa trước khi biết pubA, nên chỉ có một lần đoán: 1/16.777.216.

## Tin nhắn, vị trí, tên, chuỗi học

XChaCha20-Poly1305 với `K`, nonce ngẫu nhiên 24 byte. AAD là JSON `["seelennah/box/v1", roomId, người gửi, id, loại]`, loại là `msg`, `loc`, `profile` hoặc `streak`. Nội dung JSON được đệm theo khối 256 byte (ISO/IEC 7816-4).

- `msg`: `{n, text}`; `n` là bộ đếm tăng dần của người gửi.
  Tin chưa gửi xong được cất trên máy dưới dạng bản mã. Mở lại app thì chờ tải tin mới nhất rồi mới gửi. Nếu `n` đã có tin khác dùng thì đánh số lại và dùng id mới.
- `loc`: `{t, lat, lon, acc}`; máy nhận bỏ qua bản có `t` cũ hơn bản đã thấy.
- `profile`: `{name}`.
- `streak`: `{t, from, to}`; ngày đầu và ngày cuối của chuỗi ngày học hiện tại, dạng `2026-12-31`, theo giờ máy người gửi.
  - Không gửi từng ngày hay từ nào đã học. `from` không sớm hơn ngày máy này có khóa phòng.
  - Máy nhận bỏ qua bản có `t` cũ hơn, sai dạng, `from` sau `to`, hoặc `to` quá ngày mai. Chuỗi chung là đoạn giao của hai chuỗi, nên người kia khai gian cũng không dài hơn chuỗi của mình.
  - Máy chỉ gửi **sau khi** nhận trang tin đầu tiên. Trang đó có bản mình từng gửi; máy nối nó với chuỗi trên máy, để máy mới không xóa chuỗi đang có.

## Giới hạn đã biết

- Không có forward secrecy: lộ `K` là lộ cả tin cũ.
- Hai người cùng giữ `K`, nên một người cấu kết với server có thể giả tin của người kia.
- Server biết ai ghép với ai, thời gian và cỡ tin (làm tròn 256 byte). Bản `streak` mới thường tới lúc học xong, nên server đoán được giờ học.
- Server trả bản `streak` cũ lúc vừa mở app thì máy không biết, nên lửa có thể hiện thiếu ngày.
- Người deploy có thể phát tán code đã sửa.

## Thông báo

- Push (qua Apple, hoặc Google nếu dùng Chrome, Brave) không mang nội dung. Khi nhận push, service worker gọi `GET /api/room/last` (phải đăng nhập, đúng cặp), lấy bản mã tin mới nhất của người kia rồi tự giải mã trên máy.
- Tin thường: luôn hiện "Bạn có tin nhắn mới". Lời nhớ là tin có thêm trường `miss` trong bản mã: hiện tên người gửi và câu chọn sẵn, kèm khoảng cách nếu hai người đang chia sẻ. Không bao giờ hiện chữ tự do: lời nhớ tự viết có `miss` = `rieng`, và màn hình khóa chỉ hiện "Đang nhớ bạn 💗".
- Server không phân biệt được lời nhớ với tin thường. Lỗi hay quá 5 giây thì hiện câu chung chung.
- Máy đang mở app trả lời `{t: "got", seq}` khi nhận tin; không có thì sau 5 giây server gửi push.
