# Kiểm tra sâu 2026-W53 (02/01/2027)

Tuần ISO 53 của năm 2026 (`date +%V` = 53), 53 chia 4 dư 1, nên vùng tuần này là **`src/worker`: đăng nhập, quyền, Durable Object, hạn mức, log và D1**.

**Kết quả ngắn:** tìm ra **một lỗ hổng**: trần đăng ký mỗi ngày (`DAILY_SIGNUPS`, đang là 50) chỉ được kiểm lúc **xin** challenge, không kiểm lúc **hoàn tất**. Test tấn công chứng minh: trần 3 mà tạo được 6 tài khoản. PR này sửa lỗ đó (kiểm lại trần ngay trong câu `INSERT`), và thêm bộ xác thực giả để lần đầu có test đi trọn luồng đăng ký ở phía worker.

## 1. Bản đồ vùng

| File | Điểm vào | Dữ liệu nhạy cảm đi qua | Phòng thủ chính |
|---|---|---|---|
| `app.ts`, `security.ts` | mọi `/api/*` | không | kiểm `Origin` (CSRF, cả WebSocket), hạn mức theo IP, trần thân 64 KB, header `no-store` và CSP |
| `session.ts` | `requireUser`, `requireRecent` | token phiên (chỉ lưu hash) | mỗi người một phiên, cookie `__Host-` `Strict`, việc nhạy cảm cần đăng nhập trong 5 phút |
| `auth.ts` | `/auth/signup/*`, `/auth/login/*`, `/auth/reauth/options`, `/auth/recover/*`, `/passkeys/*`, `/backup`, `/recovery` | khóa công khai passkey, khóa khôi phục công khai, bản sao khóa (bản mã), `wrapped_key` (bản mã) | challenge một lần theo loại, UV bắt buộc, `version` chống ghi đè |
| `pairs.ts`, `InviteDO.ts` | `/me`, `/invites*`, `/pair/*`, `DELETE /account`, `/room/last`, `/room/ws` | khóa ghép cặp tạm, MAC | phòng lấy từ `active_members` chứ không từ request, lời mời chỉ hai người xem được |
| `RoomDO.ts` | WebSocket, `putPhoto`, `getPhoto`, `last`, `freeze` | tin, ảnh, vị trí, tên (đều là bản mã) | người gửi lấy từ header Worker tự dựng, hạn mức ngày trong SQLite, ngắt khi dội |
| `photos.ts` | `/room/photos*` | ảnh (bản mã) | `photoLimit`, trần cỡ sau khi đăng nhập |
| `push.ts` | `/push*`, `notify` | địa chỉ đẩy | chỉ Apple và Google (chống SSRF), không gửi nội dung |
| `ai.ts`, `AiRunDO.ts`, `aiStream.ts` | `/ai`, `/ai/runs/:id` | token AI, nội dung (chỉ bộ nhớ); kết quả niêm phong | `aiLimit`, `runLimit`, DO đặt tên theo `userId` |
| `linkPreview.ts` | `/link`, `/link/image` | link đầu tiên của tin (chỉ bộ nhớ) | kiểm URL ở mọi bước chuyển hướng, trần byte và giờ, luôn trả `octet-stream` |
| `jobs.ts`, `study.ts`, `slots.ts` | `/jobs/slots*`, `/study*` | ô đã mã hóa | `user_id` từ phiên, trần trong cùng câu SQL |
| `jobsAuto.ts`, `JobAutoDO.ts`, `scheduled.ts`, `autoRun.ts` | `/jobs/auto`, `/jobs/inbox`, báo thức, cron | `sealed` (bản mã bằng `JOBS_KEK`) | chỉ đọc trong bộ nhớ lúc chạy, lỗi là mã cố định |

## 2. Mối đe dọa

| # | Ai / muốn gì / cách nào | Trạng thái | Test |
|---|---|---|---|
| 1 | Kẻ phá muốn lấp đầy D1 (500 MB), giữ hết chỗ Tự động, hay đốt hạn mức Durable Object bằng nhiều tài khoản: xin trước nhiều challenge đăng ký lúc còn dưới trần, rồi mới hoàn tất cả. Passkey giả tạo bằng WebCrypto là đủ, vì attestation là `none` | **mới chặn** (đỏ trước khi sửa: trần 3, tạo được 6) | `signup-cap.test.ts` (2 test) |
| 2 | Như trên, nhưng hoàn tất song song để cùng lọt qua một lần đếm | **mới chặn** (đỏ trước khi sửa) | `signup-cap.test.ts` |
| 3 | Chủ dự án đóng đăng ký khẩn cấp (`SIGNUP_OPEN`), kẻ phá dùng các challenge đã xin trước lúc đóng (sống thêm 5 phút, tối đa 100 mỗi IP) | **mới chặn** (đỏ trước khi sửa) | `signup-cap.test.ts` |
| 4 | Kẻ phá dùng lại một challenge đăng ký đã dùng | đã chặn (`takeChallenge` xóa khi lấy), **mới có test** đi trọn luồng | `signup-cap.test.ts` |
| 5 | Kẻ cầm máy không khóa muốn đăng ký bằng passkey không xác minh người dùng (cờ UV tắt) | đã chặn, **mới có test** | `signup-cap.test.ts` |
| 6 | Trang giả muốn dùng passkey tạo cho tên miền khác | đã chặn, **mới có test** | `signup-cap.test.ts` |
| 7 | Người của cặp A muốn đọc tin, ảnh hay tin mới nhất của cặp B | đã chặn: phòng lấy từ phiên | `room.test.ts:39,322`, `photos.test.ts:21` |
| 8 | Người thứ ba biết mã lời mời muốn xem hay chen vào | đã chặn (chỉ người nhận đầu tiên; emoji bắt kẻ đứng giữa) | `pairing.test.ts:31` |
| 9 | Người yêu cũ còn giữ điện thoại muốn đọc tiếp sau khi hủy ghép, hay sau khi mình đăng nhập máy khác | đã chặn | `room.test.ts:104,150`, `auth.test.ts:70,120`, `photos.test.ts:94` |
| 10 | Người yêu cũ muốn tự khôi phục cặp đã hủy | đã chặn (cần cả hai) | `room.test.ts:167,184,231` |
| 11 | Kẻ nhặt phiên cũ muốn đổi mã khôi phục, thay passkey, xóa tài khoản | đã chặn (`requireRecent`) | `auth.test.ts:104` |
| 12 | Trang web khác mượn trình duyệt gửi lệnh (CSRF), kể cả mở WebSocket | đã chặn | `security.test.ts`, `room.test.ts:27` |
| 13 | Kẻ phá dùng server gọi vào mạng nội bộ qua xem trước link hay địa chỉ đẩy (SSRF) | đã chặn | `link-preview.test.ts`, `push.test.ts` |
| 14 | Một IP muốn đốt hạn mức Durable Object 100.000 request/ngày dùng chung với chat | **còn hở**: các đường chạm Durable Object mà chỉ có hạn mức theo IP (`API_LIMIT` 120/phút, tức tới 172.800/ngày mỗi IP): `POST /api/invites` (người chưa có cặp), `GET /api/invites/:id`, `GET /api/room/last`, `GET /api/room/ws`. Đã ghi vào backlog | chưa có (cần chọn con số trước) |

## 3. Đã sửa

`src/worker/auth.ts`, `/auth/signup/verify`: câu `INSERT INTO users` giờ là `INSERT … SELECT … WHERE (đếm tài khoản 24 giờ qua) < DAILY_SIGNUPS`, và câu `INSERT INTO passkeys` chỉ ghi khi hàng người dùng vừa được ghi. D1 chạy batch như một giao dịch, nên hai lần hoàn tất cùng lúc không thể cùng thấy "còn một chỗ". Không ghi được thì trả `429 signup_full` (máy đã có sẵn câu "Hôm nay hết lượt đăng ký. Mai thử lại."). Bước `options` vẫn kiểm trần, để người dùng thường được báo sớm trước khi phải bấm Face ID. `SIGNUP_OPEN` cũng được kiểm lại ở bước hoàn tất.

**Vì sao đáng sửa trước:** nhiều con số an toàn trong repo dựa trên "tối đa 50 tài khoản mỗi ngày": D1 phải mất khoảng 25 ngày mới đầy (`src/worker/jobs.ts`, `docs/learning/06-tim-viec.md`), kẻ giữ chỗ Tự động chỉ thêm được 50 chỗ mỗi ngày (`docs/protocol.md`, "Giới hạn đã biết"), hạn mức tìm tin (`docs/learning/07-du-lieu-tu-ngoai.md`). Khi trần lách được thì các con số đó không còn đúng: một IP giữ được khoảng 100 challenge chưa dùng (20/phút × 5 phút), nhiều IP thì không giới hạn.

## 4. Những thứ trông như lỗi nhưng không phải

- **`POST /pair/:id/withdraw` không kiểm người gọi thuộc phòng.** Câu `UPDATE` có `user_id` của chính người gọi, nên với phòng của người khác thì không khớp hàng nào. Không thêm quyền gì.
- **`GET /api/room/photos/:id` không kiểm người gửi.** Cố ý: cả hai người trong phòng đều phải tải được ảnh. Phòng lấy từ phiên, nên người ngoài không chạm được.
- **Xác nhận lời mời lần nữa sau khi đã hủy ghép** (lời mời còn sống 10 phút): `INSERT INTO pairs` trùng khóa, rơi vào nhánh `catch`, không có `active_members` nên trả 409 và hủy lời mời. Không khôi phục được cặp mà không có phiếu của cả hai.
- **`/api/study/*` có kiểm `X-User` mà `/api/jobs/*` thì không.** Đây là chống lẫn tab giữa hai tài khoản trên cùng máy, không phải kiểm quyền; quyền vẫn lấy từ phiên ở cả hai.

## 5. Kiểm chứng

- `npm run typecheck`: đạt.
- `npm test`: 152 file, 3465 test đạt (chạy lại toàn bộ sau khi sửa). 8 test mới trong `signup-cap.test.ts`: 4 tấn công mới đỏ trên code cũ, xanh sau khi sửa; 4 test còn lại xanh ngay (khẳng định phòng thủ đang có).
- `npm run e2e` (Chromium, một server cho cả bộ): 247 đạt, 8 đỏ, 37 không chạy. Cả 45 test đỏ và không chạy đều từ lần đăng ký thứ 51 trở đi: màn báo "Hôm nay hết lượt đăng ký", và D1 của server e2e có đúng 50 tài khoản. Chạy lại riêng 8 file đó trên server mới: 56/56 đạt. CI không gặp chuyện này vì chia e2e Chromium ra ba máy, mỗi máy một server (`.github/workflows/ci.yml`). Trên `main`, chạy cả bộ trên một server cũng bị chặn đúng chỗ đó, vì `workers: 1` nên lúc xin challenge và lúc hoàn tất số đếm bằng nhau (khá chắc, suy từ code, chưa chạy lại cả bộ trên `main`). WebKit không chạy được trên cloud.
- Thử phá ở bài học 44: nới trần (`< ?6 + 1000`) thì 3 test đỏ, đúng như bài ghi.

## 6. Chưa kịp xem

- Luồng passkey theo từng kiểu của PASSKEYS-ATTACKER (mục trong backlog, phần Cần chủ dự án duyệt). Tuần này chỉ phủ challenge một lần và UV cho đăng ký. Bộ xác thực giả `test/support/fake-passkey.ts` giờ đã có, nên lần sau viết được test cho đăng nhập, xác nhận lại và thay passkey.
- `AiRunDO` và `JobAutoDO` khi máy ngắt giữa chừng, và `scheduled.ts` khi cron chạy trùng.
- Thử bằng `wrangler dev` thật thay vì chỉ miniflare trong vitest (hạn mức theo IP của Cloudflare là xấp xỉ, theo từng điểm mạng).
