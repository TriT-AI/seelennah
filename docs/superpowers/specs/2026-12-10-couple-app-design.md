# Thiết kế: web app cho cặp đôi, mã hóa đầu cuối

- Ngày: 2026-12-10
- Trạng thái: đã duyệt
- Tên app: Seelennah, repo: `seelennah`

Trong tài liệu này, **[Chủ dự án]** là điều chủ dự án đã quyết định. **[Đề xuất]** là điều người viết thiết kế tự chọn, có thể đổi khi duyệt.

## 1. Mục đích

Xây một web app kiểu Love8 cho iPhone. Chủ dự án và người yêu dùng hằng ngày, và ai cũng đăng ký được. Lý do chính là **học security** qua một sản phẩm thật, kèm hosting và cách làm việc bài bản với AI. [Chủ dự án]

Khi phải chọn, ưu tiên cách giúp hiểu security hơn, miễn là app vẫn ổn định cho việc dùng hằng ngày.

### Mục tiêu

- Chat và khoảng cách chạy tốt trên các cỡ iPhone phổ biến, gồm iPhone Air, 18 Pro và 18 Pro Max. [Chủ dự án]
- Tạo tài khoản thật đơn giản. [Chủ dự án]
- Server và database chỉ giữ bản mã của tin nhắn và tọa độ; người vận hành cũng không đọc được. [Chủ dự án]
- Mã nguồn mở, host miễn phí. [Chủ dự án]
- Làm tính năng core trước. [Chủ dự án]

### Ngoài phạm vi bản đầu [Đề xuất]

Ảnh, video, gọi điện, nhóm, bản đồ, vị trí chạy ngầm, nhiều thiết bị cùng lúc, đọc tin khi offline, Android, đổi khóa kiểu Signal.

### Coi là thất bại nếu

- Tin nhắn, tọa độ hoặc khóa xuất hiện ở dạng đọc được trên server, log hay thông báo.
- Một người xem được dữ liệu của cặp khác.
- Vị trí còn được chia sẻ sau khi đã tắt hoặc hủy ghép cặp.
- Chủ dự án không giải thích được cơ chế bảo mật trong code của chính mình.

## 2. Ràng buộc

- **Web app trên iPhone:** chỉ lấy được vị trí khi app đang mở. Thông báo chỉ chạy khi đã thêm vào màn hình chính. App trên màn hình chính và Safari có kho lưu trữ riêng.
- **Cloudflare free:** 100.000 request/ngày, 10 ms CPU mỗi request, tổng 5 GB dữ liệu. Vượt mức thì lỗi đến khi hạn mức được đặt lại.
- **Passkey gắn với tên miền:** đổi tên miền thì passkey cũ mất tác dụng. Phải chốt tên app trước khi có người dùng thật.
- **Hỗ trợ từ iOS 18.** [Đề xuất]

## 3. Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **1. Cloudflare (đã chọn)** | Mỗi cặp một database riêng, realtime, hẹn giờ xóa có sẵn | Nền tảng mới, khó chuyển nhà cung cấp |
| 2. Vercel + Supabase | Học Postgres/RLS, quen Vercel | Các cặp chung database, project nghỉ sau 1 tuần không dùng, tự nối passkey |
| 3. Toàn Vercel | Gần dự án cũ | WebSocket còn beta, bản free ngắt sau 300 giây |

[Chủ dự án] chọn cách 1: chat không bị ngủ, và phải tự viết phần kiểm tra quyền nên học được nhiều hơn. Render free bị loại vì ngủ sau 15 phút.

## 4. Mô hình đe dọa

| Kẻ tấn công | App bảo vệ thế nào | Không bảo vệ được |
|---|---|---|
| Người lạ trên mạng | Passkey, kiểm tra quyền, giới hạn tần suất | Tấn công làm cạn hạn mức miễn phí |
| Người dùng khác | Mỗi cặp một phòng riêng, server kiểm tra thành viên | |
| Kẻ lấy được database | Chỉ có bản mã và metadata | Biết ai ghép với ai, lúc nào, cỡ tin |
| Người vận hành tò mò | Không có khóa giải mã | **Cố ý deploy code độc** |
| Server tráo khóa lúc ghép cặp | Bí mật trong mã mời, so emoji | |
| Kẻ có mã khôi phục | Không có | **Vào được tài khoản, đọc hết** |
| Người cầm máy đã mở khóa, máy nhiễm mã độc | Không có | Đọc được những gì máy đọc được |
| Chính người kia trong cặp | Tắt vị trí, hủy ghép cặp | Chụp màn hình, trích tọa độ đã nhận |

Không hứa "không ai hack được". Lời hứa kiểm chứng được là: **lộ toàn bộ mã nguồn và database vẫn không đọc được nội dung**, miễn là app mà người dùng tải về chưa bị sửa.

## 5. Kiến trúc [Đề xuất]

```text
iPhone (PWA: React + TypeScript + Vite)
   │ HTTPS + WebSocket, cùng một tên miền
   ▼
Cloudflare Worker (Hono): file tĩnh + API + kiểm tra phiên
   ├── D1            tài khoản, passkey, phiên, thành viên cặp
   ├── InviteDO      mỗi lời mời một object, tự hủy sau 10 phút
   └── RoomDO        mỗi cặp một object: bản mã tin nhắn, vị trí, WebSocket
```

Cấu trúc repo: `src/client`, `src/worker`, `src/shared` (kiểu dữ liệu, kiểm tra đầu vào), `src/crypto` (hàm mã hóa thuần, không phụ thuộc giao diện). Test bằng Vitest, test giao diện bằng Playwright WebKit.

**Dữ liệu D1**

- `users`: id ngẫu nhiên, khóa công khai khôi phục, bản sao khóa đã mã hóa, phiên bản bản sao, ngày tạo.
- `passkeys`: credential id, user id, khóa công khai, bộ đếm.
- `sessions`: hash của token, user id, hạn dùng. Mỗi tài khoản chỉ có một phiên.
- `pairs`: id phòng, trạng thái `active` hoặc `frozen`, thời điểm xóa.
- `pair_members`: id phòng, user id.
- `active_members`: user id là khóa chính, id phòng. Bảng này bảo đảm mỗi người chỉ có một cặp.
- `push_subscriptions`: user id, endpoint.

Tên gọi không gửi lên server ở dạng đọc được; nó đi trong kênh mã hóa của cặp.

**Dữ liệu RoomDO:** `messages` (số thứ tự, id do client tạo, người gửi, giờ server nhận, bản mã) và `locations` (mỗi người tối đa một bản mã mới nhất).

## 6. Tài khoản và khôi phục

### Tạo tài khoản

1. Trang giới thiệu hướng dẫn thêm app vào màn hình chính. Trên iPhone, chỉ tạo tài khoản được từ app đã thêm, để khóa không nằm nhầm trong Safari.
2. Nhập tên gọi, xác nhận Face ID để tạo passkey.
3. Máy tạo mã khôi phục **160 bit ngẫu nhiên**, hiển thị dạng base32 chia nhóm kèm ký tự kiểm tra.
4. Người dùng bấm xác nhận đã lưu mã. Không bắt gõ lại; quên lưu thì tạo mã mới trong Cài đặt.

### Khóa

- Từ mã khôi phục, dùng HKDF tạo hai giá trị tách biệt: **khóa sao lưu** và **cặp khóa ký Ed25519 để đăng nhập khôi phục**. Server chỉ giữ khóa công khai Ed25519.
- Bản sao khóa (khóa cặp, tên gọi) được mã hóa bằng khóa sao lưu rồi gửi lên server, cập nhật mỗi khi ghép hoặc hủy ghép.
- Trên máy, khóa nằm trong IndexedDB, được bọc bởi một khóa WebCrypto không xuất được. Lớp này không chống được mã độc chạy trong chính app.

### Đăng nhập và khôi phục

| Còn gì | Cách vào |
|---|---|
| Máy cũ | Face ID |
| Passkey trên iCloud, máy mới | Face ID. Chưa bật Face ID cho máy mới, hoặc máy không hỗ trợ, thì nhập thêm mã khôi phục |
| Chỉ có mã khôi phục | Ký thử thách của server, giải mã, tạo passkey mới và thu hồi passkey cũ |
| Không có mã và mất máy | Vào được nếu còn passkey, nhưng mất tin nhắn cũ |

Trường hợp cuối phải tạo mã mới. Phòng cũ của người này bị đóng băng và họ phải ghép cặp lại.

Đăng nhập ở máy mới sẽ thu hồi phiên cũ. Có nút tạo mã khôi phục mới; mã cũ hết hiệu lực, nhưng việc này không cứu được khóa đã bị lấy trước đó.

### Phiên

Token ngẫu nhiên 256 bit trong cookie `__Host-`, `HttpOnly`, `Secure`, `SameSite=Strict`, hạn 30 ngày. Database chỉ lưu hash. Mọi request thay đổi dữ liệu và WebSocket phải đúng `Origin`.

## 7. Ghép cặp

Mã mời chứa id lời mời và **bí mật 32 byte `s`**. Nó hiện dưới dạng QR và chuỗi sao chép được, quét hoặc dán **bên trong app**. Server không bao giờ nhận `s`.

1. A tạo cặp khóa X25519 tạm, gửi **cam kết** (hash) của khóa công khai.
2. B quét mã, gửi khóa công khai tạm kèm MAC dùng `s`.
3. A kiểm tra MAC, rồi gửi khóa công khai thật kèm MAC. B kiểm tra MAC và cam kết.
4. Hai máy tính khóa cặp `K` từ kết quả X25519, `s` và toàn bộ nội dung trao đổi.
5. Hai máy hiện **4 emoji** từ bộ 64, tính từ nội dung trao đổi. Hai người so qua gọi điện hoặc gặp mặt rồi cùng bấm xác nhận.
6. Server kích hoạt cặp khi cả hai xác nhận, bằng một giao dịch D1.

Bước cam kết ngăn kẻ tấn công thử nhiều khóa cho đến khi trùng emoji. Không khớp, hết 10 phút hoặc đã dùng thì hủy lời mời. Người đang có cặp không tạo hay nhận lời mời được.

## 8. Chat

- Văn bản và emoji, tối đa 2.000 ký tự. [Đề xuất]
- Mỗi tin dùng XChaCha20-Poly1305 với nonce ngẫu nhiên. Dữ liệu xác thực kèm theo gồm phiên bản, id phòng, người gửi, id tin và loại.
- Đệm độ dài theo khối 256 byte để server khó đoán cỡ tin.
- Trong bản mã có bộ đếm của người gửi. Máy nhận cảnh báo khi thiếu, lặp hoặc sai thứ tự.
- Server từ chối id tin bị trùng, nên gửi lại không tạo tin đôi.
- Tin chưa gửi được sẽ hiện "Chưa gửi, thử lại". Mất mạng thì tự nối lại và tải phần còn thiếu, 50 tin mỗi trang.
- Chỉ hiển thị nội dung dạng văn bản, không chèn HTML.

Dùng thư viện libsodium; không tự viết thuật toán. Khóa cặp cố định nên lộ `K` là lộ cả tin cũ, đây là đánh đổi đã nói rõ với chủ dự án.

## 9. Khoảng cách

- Mặc định tắt. Mỗi người tự bật và tắt phần của mình; cần cả hai bật mới có khoảng cách.
- Khi app đang mở, gửi tọa độ đã mã hóa tối đa mỗi 60 giây. Server chỉ giữ bản mới nhất.
- Khoảng cách tính trên máy và luôn hiện độ cũ: "2,3 km · 14 phút trước".
- Màn hình bật vị trí nói rõ: app chỉ hiện khoảng cách, nhưng **máy người kia nhận được tọa độ**.
- Tắt thì server xóa bản ghi và báo máy kia xóa khỏi bộ nhớ.
- Bị từ chối quyền thì hiện hướng dẫn mở lại, chat vẫn hoạt động.

## 10. Thông báo

Web push chỉ hiện câu chung "Bạn có tin nhắn mới", không kèm nội dung hay tên. Chỉ gửi khi người nhận không mở app.

## 11. Hủy ghép cặp

Một người bấm hủy và xác nhận là có hiệu lực ngay: [Chủ dự án]

- Ngắt WebSocket, xóa vị trí, khóa chat. Không gửi hay đọc tin cũ trong app được.
- Trong 30 ngày, hai người cùng đồng ý thì khôi phục phòng và khóa cũ.
- Quá 30 ngày, RoomDO tự xóa dữ liệu; máy người dùng xóa khóa ở lần mở kế tiếp.

[Đề xuất] Trong 30 ngày vẫn được ghép với người khác, nhưng không khôi phục cặp cũ được khi một trong hai đang có cặp. Xóa tài khoản sẽ xóa phòng ngay, vì không thể khôi phục nữa.

Bản sao lưu nội bộ của Cloudflare có thể giữ bản mã thêm một thời gian sau khi xóa; trang quyền riêng tư phải nói rõ. Việc khóa đọc là do server và app chặn, không thu hồi được khóa đã nằm trên máy.

## 12. Giao diện

```text
┌────────────────────┐
│ ♥ Linh     2,3 km  │  trạng thái + khoảng cách
│            14 phút │
├────────────────────┤
│ Anh ăn chưa?       │
│         Rồi nè em  │  tin nhắn
│                    │
├────────────────────┤
│ [ Nhắn gì đó…  ] ➤ │  ô nhập, nổi trên bàn phím
└────────────────────┘
```

Các màn hình: Giới thiệu, Tạo tài khoản, Mã khôi phục, Ghép cặp, So emoji, Chat, Cài đặt, Khôi phục, Đã hủy ghép.

Giao diện tiếng Việt. Vừa từ 375 đến 440 px, tránh tai thỏ và thanh Home, bàn phím không che ô nhập, nút tối thiểu 44 px, chữ ô nhập 16 px để Safari không tự phóng to, có sáng và tối. Cỡ màn hình của iPhone 18 phải kiểm tra trên máy thật.

## 13. Phòng thủ chung

- **CSP chặt:** không script bên thứ ba, không inline; chỉ nới `wasm-unsafe-eval` cho libsodium.
- **Đầu vào:** kiểm tra kiểu và kích thước mọi request.
- **Giới hạn tần suất:** tạo tài khoản, đăng nhập, khôi phục, lời mời, tin nhắn; thêm trần số tài khoản mới mỗi ngày.
- **Log:** không ghi nội dung, tọa độ, token hay bản mã.
- **Repo:** quét bí mật bị lộ, CodeQL, Dependabot, khóa phiên bản thư viện, `SECURITY.md`. Bí mật chỉ nằm trong Cloudflare và GitHub Secrets.
- **Giấy phép:** AGPL-3.0. [Đề xuất]

## 14. Cách làm và học

Mỗi tính năng bảo mật theo vòng: **hiểu mối đe dọa → viết test tấn công → thấy test thất bại → code chặn → chủ dự án tự thử phá → ghi lại bài học** trong `docs/learning/`.

Làm việc với AI: có `CLAUDE.md`, mỗi việc một nhánh nhỏ và PR, test trước code, có review bảo mật. Trước khi merge, chủ dự án giải thích được ba điều: đoạn code chặn ai, chặn bằng cách nào, và cách đó hỏng khi nào.

| Giai đoạn | Kết quả | Bài học chính |
|---|---|---|
| 0. Nền | App trống chạy trên Cloudflare; thử passkey, quét QR, vị trí, thông báo trên iPhone thật; đo CPU của bước xác thực so với mức 10 ms | Hosting, CI/CD, CSP |
| 1. Tài khoản | Passkey, mã khôi phục, phiên | Xác thực, quản lý khóa |
| 2. Ghép cặp | QR, emoji | Trao đổi khóa, tấn công đứng giữa |
| 3. Chat | Nhắn realtime có mã hóa | Mã hóa đầu cuối, phân quyền |
| 4. Khoảng cách | Bật, tắt, hiện khoảng cách | Quyền riêng tư |
| 5. Dùng hằng ngày | Thông báo, hủy ghép, xóa tài khoản | Vòng đời dữ liệu |
| 6. Mở công khai | Giới hạn tần suất, trang quyền riêng tư, tự tấn công | Vận hành, pentest |

Đăng ký chỉ mở cho mọi người sau giai đoạn 6; trước đó dùng mã đăng ký trong cấu hình server. Trước khi mở, phải kiểm tra quy định về dữ liệu cá nhân. [Đề xuất]

Nếu giai đoạn 0 cho thấy vị trí hoặc thông báo hỏng trên iOS hiện tại thì dừng lại và hỏi chủ dự án. Đã có [báo cáo lỗi vị trí trong PWA trên iOS 26](https://developer.apple.com/forums/thread/804381).

## 15. Tiêu chí hoàn thành

- Hai iPhone thật tạo tài khoản, ghép cặp, nhắn tin, xem khoảng cách và nhận thông báo.
- Xóa app rồi dùng mã khôi phục đọc lại được tin cũ.
- Dò toàn bộ D1, RoomDO và log không thấy nội dung, tọa độ hay khóa thử nghiệm.
- Test tấn công đều qua: vào phòng người khác, tráo khóa, sửa bản mã, gửi lại tin, dùng lại lời mời, giả `Origin`, chèn HTML.
- Hủy ghép dừng vị trí ngay; test tua thời gian xác nhận dữ liệu bị xóa sau 30 ngày.

## 16. Để người xây quyết định

Thư viện WebAuthn cụ thể, định dạng byte của giao thức, schema chi tiết, con số giới hạn tần suất, màu sắc và hình ảnh. Định dạng giao thức phải được ghi vào `docs/protocol.md` trước khi code phần mã hóa.
