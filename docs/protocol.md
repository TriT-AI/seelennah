# Giao thức mã hóa v1

Mọi giá trị nhị phân truyền đi ở dạng base64url không đệm. `||` là nối byte. Thư viện: libsodium; riêng HKDF và AES-GCM dùng WebCrypto.

## Mã khôi phục

- `seed` = 20 byte ngẫu nhiên. Mã hiển thị = base32 Crockford của `seed` (32 ký tự) + 4 ký tự kiểm tra (20 bit đầu của SHA-256(seed)), chia 9 nhóm.
- `backupKey` = HKDF-SHA256(seed, info `seelennah/backup-key/v1`), 32 byte.
- `signSeed` = HKDF-SHA256(seed, info `seelennah/recovery-sign/v1`), 32 byte → cặp khóa Ed25519. Server chỉ giữ khóa công khai.
- Khôi phục: ký chuỗi `seelennah/recover/v1:<origin>:<challenge>`. Challenge dùng một lần, hạn 5 phút.

## Bản sao khóa

XChaCha20-Poly1305 với `backupKey`, AAD `seelennah/backup/v1`, dạng `nonce(24) || bản mã`. Nội dung JSON: tên gọi, khóa của từng phòng, và `jobKey` nếu đã mở Tìm việc (bản sao cũ không có trường này vẫn mở được).

Tương thích về sau: trường ở cấp ngoài cùng mà bản app này không biết (do bản app mới hơn thêm vào) được **giữ nguyên** trong vault và ghi lại mỗi khi máy này ghi bản sao. Không giữ thì máy chạy bản cũ lặng lẽ xóa dữ liệu của bản mới mỗi lần đổi tên hay đổi mã.

- Trường lạ không bao giờ đè trường đã biết (`name`, `rooms`, `jobKey`): khi ghi, trường đã biết luôn lấy từ vault, và trường lạ trùng tên trường đã biết bị bỏ. `__proto__` cũng bị bỏ.
- Trường lạ theo luật "bản sao thắng": mỗi lần gộp bản sao mới hơn, tập trường lạ trong vault được **thay** bằng tập của bản sao, không cộng dồn.
- Không cần giới hạn riêng cho cỡ: chỉ ai có `backupKey` mới tạo được bản sao mở ra được, và server chỉ nhận bản sao tối đa 20.000 ký tự base64url. Vì thay chứ không cộng dồn, trường lạ trong vault không bao giờ lớn hơn một bản sao server đã nhận.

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

## Tìm việc

Hồ sơ của một người (CV, câu trả lời, cài đặt AI) được mã hóa bằng khóa riêng của người đó. Cặp đôi không dùng chung, và server không có khóa.

### Khóa

- `jobKey` = 32 byte ngẫu nhiên, tạo **một lần** ở lần mở phần Tìm việc đầu tiên, cất trong vault và trong bản sao khóa (xem "Bản sao khóa").
- Máy mới khôi phục từ bản sao: nếu bản sao trên server đã có `jobKey` thì máy dùng đúng khóa đó ("khóa của server thắng"), không tạo khóa mới. Tạo khóa mới sẽ làm các ô đã lưu không mở được.

### Ô dữ liệu

- `slot` = HKDF-SHA256(`jobKey`, info `seelennah/jobs-slot/v1:<tên ô>`), 16 byte, dạng 22 ký tự base64url. Server chỉ thấy `slot`, không thấy tên ô.
- `box` = XChaCha20-Poly1305 với `jobKey`, nonce ngẫu nhiên 24 byte, dạng `nonce(24) || bản mã`. AAD là JSON `["seelennah/jobs/v1", userId, slot]`.
- Nội dung là JSON tối đa 32.000 byte **trước khi mã hóa**, đệm theo khối 1.024 byte (ISO/IEC 7816-4). `box` dài 40 đến 45.000 ký tự base64url.
- AAD có `userId` và `slot`: tráo bản mã sang người khác, hoặc sang ô khác của cùng người, đều không mở được.

| Ô | Chứa |
|---|---|
| `ai` | URL, token, model của AI người dùng tự chọn |
| `cv` | Chữ CV đầy đủ |
| `answers` | Câu trả lời bộ câu hỏi hồ sơ |
| `profile` | Tóm tắt và hồ sơ gọn do AI tạo, người dùng đã sửa |
| `settings` | Cài đặt phần Tìm việc |
| `contact` | Họ tên, địa chỉ, email, điện thoại do người dùng tự gõ, để in phần đầu thư và đầu CV |
| `drafts` | Mục lục bản soạn: `id`, vị trí, công ty, lúc sửa |
| `draft:<id>` | Một bản soạn: thị trường (`market: "de"`), ngôn ngữ, tin tuyển dụng, giả thuyết, chuyện đã chọn, thư, CV. `id` là 16 byte ngẫu nhiên, 22 ký tự base64url. Info HKDF là `seelennah/jobs-slot/v1:draft:<id>`. Tối đa 20 bản. |

Mỗi người tối đa 32 ô (app dùng 7 ô cố định, cộng tối đa 20 bản soạn, nên còn 5 ô trống) và tổng 400.000 ký tự `box` trên mọi ô. Hai trần này chặn một tài khoản lấp đầy D1 (gói miễn phí 500 MB cho cả database).

### API ô

Đều phải đăng nhập, và chỉ thao tác trên ô của chính người gọi.

| API | Việc |
|---|---|
| `GET /api/jobs/slots` | Lấy mọi ô của mình: `slot`, `box`, `version` |
| `PUT /api/jobs/slots/:slot` | Ghi một ô, body `{box, version}` |
| `DELETE /api/jobs/slots` | Xóa mọi ô của mình |
| `DELETE /api/jobs/slots/:slot` | Xóa một ô của mình, body `{version}` |

- `version` = 0 nghĩa là ô mới. Ô chưa có mà `version` khác 0, hoặc ô đã có mà `version` không khớp, thì trả 409 `stale`. Mỗi lần ghi thành công, `version` tăng 1 và được trả về dạng `{version}`. Sai khuôn (`slot`, `box`, `version`) thì trả 400 `invalid`.
- Ô mới khiến người này vượt 32 ô, hoặc ghi (ô mới hay ghi đè) khiến tổng ký tự của người này vượt 400.000, thì trả 409 `full`. Cả hai trần được kiểm trong cùng một câu SQL với việc ghi nên gửi song song cũng không vượt được. Ghi đè ô đã có mà không làm tổng vượt trần thì vẫn được. Nếu `version` không khớp thì luôn là `stale`, kể cả khi ghi đó cũng vượt trần.
- `DELETE /api/jobs/slots/:slot` chỉ xóa khi `version` khớp. Ô đã không còn thì trả `{ok:true}`. Ô còn mà `version` khác thì 409 `stale`. Sai khuôn (`slot` không phải 22 ký tự base64url, `version` không phải số nguyên từ 1 trở lên) thì 400 `invalid`. Câu SQL luôn có `user_id` lấy từ phiên, nên biết `slot` của người khác cũng không xóa được ô của họ. Vì sao cần: xóa một bản soạn phải xóa luôn bản mã trên server, chứ không để mồ côi chiếm chỗ trong 32 ô.
- Vì sao có `version`? Hai máy cùng sửa một ô: máy ghi sau không được lặng lẽ đè bản của máy ghi trước. Máy bị 409 phải tải lại, gộp, rồi ghi lại.

### Chuyển tiếp AI

`POST /api/ai` (phải đăng nhập) chuyển một lượt gọi tới AI mà người dùng tự chọn. Vì sao cần server? Trình duyệt bị CORS chặn gọi thẳng hầu hết nhà cung cấp.

Server **thấy trong bộ nhớ** mọi thứ máy gửi tới AI (CV, câu trả lời, hồ sơ, bản soạn), token, và câu trả lời của AI trên đường về, vì nhà cung cấp AI cần đọc được chữ thật. Server không ghi, không log, không lưu nội dung, và không bao giờ thấy ô nào ở dạng đọc được qua API ô.

Ngoài nội dung, server (và ai đọc được log truy cập của Cloudflare) còn **biết**: tên máy chủ AI người dùng chọn (ví dụ `api.openai.com`), lúc nào có lượt gọi, và cỡ của từng lượt gọi lẫn câu trả lời. Không cần đọc nội dung cũng đoán được nhiều: một lượt rất lớn ngay sau khi lưu CV là lượt phân tích CV, các lượt nhỏ liên tiếp là lúc đang trả lời câu hỏi.

Vì URL do người dùng nhập, server có thể bị lợi dụng để gọi vào mạng nội bộ (SSRF). Server chỉ chấp nhận URL thỏa **tất cả**:

- Chỉ `https`, cổng mặc định.
- Không phải địa chỉ IP trần, không phải `localhost`.
- Không có đuôi `.local`, `.internal`, `.localhost`, `.lan`, `.home.arpa`.
- Không phải chính host của app.
- Kiểm tra nằm **trong** `callAi` (hàm gọi ra ngoài), không chỉ ở route: nơi nào gọi `callAi` cũng không bỏ qua được.
- Không có query hay hash.
- Chặt hơn các điều trên (`isAllowedAiUrl`): chuỗi thô dài tối đa 500 ký tự, chỉ gồm ASCII nhìn thấy được (không khoảng trắng hay ký tự điều khiển), và **trước khi phân tích** không được chứa `%`, `\`, `?`, `#` hay `..`. Đuôi tên miền phải là chữ (hoặc `xn--…`), nên `intranet` và mọi dạng số đều bị chặn. Đường dẫn chỉ gồm chữ, số, `_`, `.`, `/`, `-`. Giới hạn đã biết: tên miền công khai mà DNS trỏ về địa chỉ nội bộ **không** bị chặn, vì `fetch` của Workers không ghim được DNS.

Khi gọi:

- Không theo chuyển hướng (redirect): chuyển hướng là cách vượt kiểm tra URL.
- Hết 60 giây thì hủy. Phản hồi của nhà cung cấp tối đa 256 KB.
- Tối đa 20 lượt mỗi phút mỗi người.
- Lỗi của nhà cung cấp chỉ được phân loại rồi báo lại, **không chép nguyên văn**, vì nó có thể chứa token hay nội dung của người dùng.

### Soạn hồ sơ và xuất file

- Tin tuyển dụng do người dùng tự dán. Nó là chữ của người lạ: chỉ nằm trong khung `<job>`, mọi dấu `<` trong đó bị đổi đi, và system prompt nói rõ chữ trong khung là dữ liệu, không phải lệnh. App **không** tự mở trang web của công ty.
- Mỗi lượt AI (đọc tin, chọn chuyện, viết thư, viết CV, viết lại) đi qua `POST /api/ai`, bằng AI của chính người dùng. Giả thuyết chưa được người dùng xác nhận không bao giờ vào prompt viết thư.
- Chữ AI trả về chỉ được nhận khi đúng khuôn JSON. Luật văn phong, nguồn và số liệu do code kiểm sau mỗi lần AI viết, không dựa vào việc dặn AI. Nguồn AI tự khai ("từ CV") chỉ được giữ khi câu trích nằm thật trong CV.
- PDF và DOCX được tạo **ngay trên máy**, không có request nào tới server khi tạo. Thư viện (`pdf-lib`, `@pdf-lib/fontkit`, `fflate`) và phông Arimo được đóng gói cùng app, chỉ tải khi mở màn xuất, và chạy dưới CSP hiện có (không `font-src`: phông được đọc thành byte bằng `fetch` cùng origin).
- Siêu dữ liệu của file chỉ có tiêu đề và tên người dùng. Không có tên công cụ, không có id, không có token. File không chứa liên kết, form, tệp đính kèm, JavaScript hay macro.
- Chữ không đáng tin đi vào định dạng có cú pháp: PDF vẽ chữ thành mã glyph của phông, nên không thành cú pháp PDF. DOCX là XML nên mọi chữ phải qua hàm thoát ký tự và bỏ ký tự XML 1.0 cấm.
- Phông (`src/client/fonts`): Arimo Regular và Bold, giấy phép OFL-1.1 (`OFL.txt` nằm cạnh), lấy từ kho `googlefonts/arimo` ở commit `22e482e2ce0ebb2e6f88ba49d029d60f558d5d67`. SHA-256: Regular `41b22bc8f0b51f932825d37bc55b5eb6ba67dfe599a626e4aff2b43b624f9f8c`, Bold `d7a8b187cf8444d4cfee102e8eae9e3043682fd5106d5d33ed677fe268a0e2ba`. Lúc chạy app kiểm lại mã này trước khi nhúng, sai thì không xuất. (Kho `google/fonts` chỉ có bản phông biến thiên `Arimo[wght].ttf`; pdf-lib cần bản Regular và Bold riêng, nên lấy bản tĩnh từ kho gốc của họ.)
- Chỗ lưu: một bản soạn thật (tin 4 KB, 5 mục CV, thư 288 chữ) cỡ 11 KB JSON, tức khoảng 15.000 ký tự khi đã mã hóa. 20 bản khoảng 300.000 ký tự, dưới trần 400.000 của mỗi người. Bản dày nhất (32.000 byte) mà đủ 20 bản thì vượt trần: server trả `full` và app báo "Đã đầy chỗ lưu".
- Xuất qua bảng chia sẻ của hệ điều hành cần một cú chạm mới của người dùng, nên việc tạo file và việc chia sẻ là hai lần bấm.

## Giới hạn đã biết

- Không có forward secrecy: lộ `K` là lộ cả tin cũ.
- Hai người cùng giữ `K`, nên một người cấu kết với server có thể giả tin của người kia.
- Server biết ai ghép với ai, thời gian và cỡ tin (làm tròn 256 byte). Bản `streak` mới thường tới lúc học xong, nên server đoán được giờ học.
- Server trả bản `streak` cũ lúc vừa mở app thì máy không biết, nên lửa có thể hiện thiếu ngày.
- Người deploy có thể phát tán code đã sửa.
- Tìm việc: server thấy trong bộ nhớ mọi thứ máy gửi tới AI (CV, câu trả lời, hồ sơ, bản soạn), token, và câu trả lời của AI trên đường về (`POST /api/ai`). Người deploy phát tán code đã sửa có thể ghi lại chúng.
- Tìm việc: server biết người này có dùng Tìm việc, số ô và cỡ ô (làm tròn 1 KB).
- Tìm việc: server biết tên máy chủ AI người dùng chọn, lúc gọi và cỡ của từng lượt gọi AI.
- Tìm việc: nhà cung cấp AI thấy mọi thứ gửi cho nó.
- Soạn hồ sơ: lúc soạn, server thấy trong bộ nhớ tin tuyển dụng, CV, câu trả lời và bản soạn trên đường tới AI (như mọi lượt `POST /api/ai`).
- Soạn hồ sơ: server đếm được số ô, nên biết người này có bao nhiêu bản soạn, kèm cỡ mỗi bản (làm tròn 1 KB). Không biết bản nào của công ty nào.
- Soạn hồ sơ: file đã chia sẻ (PDF, DOCX) nằm ngoài sự bảo vệ của Seelennah.
- Soạn hồ sơ: phông Arimo được nhúng theo giấy phép OFL-1.1.

## Thông báo

- Push (qua Apple, hoặc Google nếu dùng Chrome, Brave) không mang nội dung. Khi nhận push, service worker gọi `GET /api/room/last` (phải đăng nhập, đúng cặp), lấy bản mã tin mới nhất của người kia rồi tự giải mã trên máy.
- Tin thường: luôn hiện "Bạn có tin nhắn mới". Lời nhớ là tin có thêm trường `miss` trong bản mã: hiện tên người gửi và câu chọn sẵn, kèm khoảng cách nếu hai người đang chia sẻ. Không bao giờ hiện chữ tự do: lời nhớ tự viết có `miss` = `rieng`, và màn hình khóa chỉ hiện "Đang nhớ bạn 💗".
- Server không phân biệt được lời nhớ với tin thường. Lỗi hay quá 5 giây thì hiện câu chung chung.
- Máy đang mở app trả lời `{t: "got", seq}` khi nhận tin; không có thì sau 5 giây server gửi push.
