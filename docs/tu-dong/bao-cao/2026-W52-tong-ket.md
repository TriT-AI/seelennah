# Tổng kết tuần 2026-W52 (21–27/12/2026)

Task: Nghiên cứu + tổng kết (chủ nhật). Đo trên `main` lúc `be68334`, ngày 27/12 lúc 07:05 UTC.

## 1. Tuần qua trong repo

Trong 7 ngày (từ 20/12 07:05 UTC) có **36 PR được merge** vào `main` (#49–#88, trừ các số còn mở hoặc đã đóng). Trong đó 3 PR là của bot (#49, #50, #51, merge sáng 20/12 sau báo cáo tuần trước). Còn lại 33 PR do chủ dự án làm (nhánh `feat/`, `fix/`, `test/`). Đây là tuần nhiều việc nhất từ đầu dự án.

**Đã cải thiện**
- **Tìm việc lớn lên thành một khu riêng:** tìm tin (#52), soạn hồ sơ (#53, #60), Tự động chạy theo báo thức với kho bản mã `sealed` (#55, #59), AI trả từng chữ (#61), server giữ hộ lượt AI khi mất mạng bằng `AiRunDO` (#77), đọc CV PDF trong worker bị tước quyền (`81fefab`), xem trước PDF và xuất file nộp (#78, #83).
- **Chat vui hơn:** gửi ảnh và xem trước link (#80, ngoại lệ thứ năm trong `CLAUDE.md`), quậy màn hình (#79), sticker động (#84, #85), thả tim, trả lời và thu hồi tin (#86, #87). Thu hồi xóa bản mã ở server ngay trong lượt ghi (`98e3af2`).
- **Câu hỏi mỗi ngày và ngày yêu** (#88): server giữ hai bản mã và chỉ giao khi cả hai đã trả lời. Câu hỏi được chọn bằng khóa cặp nên server không biết là câu nào (`45b1a59`).
- **iPhone:** có giả lập iPhone chạy bằng một lệnh (#63, `npm run iphone`), sửa ba lỗi giao diện (#64, #65, #68), thanh tab (#71), bảng trượt nhường chỗ cho bàn phím (`8300344`).
- **Bài học mới:** từ 21 tới 32 trong `docs/learning/`.

**Còn mở**
- #82 (Kiểm tra sâu W52): 7 test tấn công cho mã hóa ghép cặp, ảnh và khôi phục. Không tìm thấy lỗ hổng.
- #56 (Cải thiện 21/12): thông báo lỗi hiện mềm. Đã chờ 6 ngày, nhiều khả năng đã lệch với `main` vì `styles.css` đổi nhiều trong tuần.
- #76 (Dependabot): gộp 7 bản nâng, trong đó hono chỉ lên **5.0.4**. Bản này **chưa** có bản vá security của tuần (xem mục 2).
- #67: test câu đố thử từng cặp thẻ.
- Không có issue nào đang mở.

**Việc Đã duyệt bị tắc**
- **`touch.spec.ts:17` (WebKit):** vẫn tắc từ 18/12, cùng lý do: cloud không chạy được WebKit. Giờ đã có `npm run iphone` trên Mac, nên chủ dự án có thể chạy test này trên máy mình.
- **Chuyển động kiểu iOS:** phần "thông báo lỗi" nằm ở #56, PR này chưa được merge, nên mục kế tiếp không đi tiếp được.

**Bảng theo dõi**

| Chỉ số | W51 | W52 | Ghi chú |
|---|---|---|---|
| Số test (`npm test`) | 48 file, 789 test | **123 file, 3076 test**, đạt | gần gấp bốn |
| `npm run typecheck` | đạt | đạt | |
| JS chính `dist/assets/index-*.js` | 778,5 KB (797.220 byte) | **882,4 KB** (903.550 byte, chưa nén) | **+13%**, xem dưới |
| `npm audit --omit=dev` | 0 | 0 | kể cả dev cũng 0. `npm audit` **không** thấy advisory hono mới, xem mục 2 |
| PR của bot merge trong tuần | 5 | 3 (#49, #50, #51) | bot làm ít hơn vì chủ dự án làm phần lớn |
| Backlog: `[x]` / mở trong Đã duyệt / chờ duyệt | 2 / 4 / 5 | 2 / 3 (+1 mục `[-]`) / 8 trước PR này | sau PR này: mở 4, chờ duyệt 9 |

**Chỉ số xấu đi:** JS chính tăng 105 KB. Lý do (khá chắc): tuần này thêm rất nhiều màn vào gói chính (chat có ảnh, sticker, thả tim, thu hồi, câu hỏi mỗi ngày, thanh tab, các màn Việc). Phần nặng nhất là PDF đã được tách riêng: `pdfSandbox-*.js` 1,25 MB, `export-*.js` 1,15 MB, `worker-*.js` 0,5 MB, nên không vào gói chính. Chưa đo xem màn nào chiếm nhiều nhất trong gói chính. Nếu tuần sau gói vẫn tăng, nên tách lười các màn Việc ra.

E2E không chạy trong task này vì sổ tay chỉ cho đụng tài liệu. #82 báo Chromium 155 đạt.

## 2. Lỗ hổng và dependency

- **hono 5.0.5 (22/12) vá ba advisory** (nguồn: https://github.com/honojs/hono/releases):
  - **GHSA-mw99-gmf7-9h45 (High, CVSS 7.5, chỉ ảnh hưởng tính sẵn sàng):** với GET route trả luồng (stream), Hono chạy handler cho cả request HEAD rồi bỏ thân mà **không hủy luồng**. Handler cứ chạy và giữ tài nguyên. Ứng dụng không tự chặn được bằng một handler HEAD riêng. Nguồn: https://github.com/honojs/hono/security/advisories/GHSA-mw99-gmf7-9h45
    - **Seelennah có dính** (khá chắc theo đọc code, chưa thử trên Workers): `GET /api/ai/runs/:id` trả thẳng luồng từ `AiRunDO` (`src/worker/ai.ts:321-325,336`). `GET /api/room/photos/:id` trả dữ liệu đã đọc xong chứ không trả luồng (`src/worker/photos.ts:33-37`), nên không dính.
    - **Mối đe dọa:** **Ai:** người đã đăng nhập (route có `requireUser` + `runLimit`), với chính lượt của mình. **Muốn gì:** đốt GB-s của Durable Object hoặc giữ kết nối, tức là cạn hạn mức miễn phí của cả app. **Cách nào:** gửi HEAD lặp lại tới một lượt đang chạy. Mỗi request để lại một luồng không ai đọc, sống tới khi lượt xong (tối đa 4 phút).
    - **Mức:** thấp tới vừa. Phải đăng nhập và bị giới hạn tốc độ. Chưa rõ runtime Workers có tự hủy thân của câu trả lời HEAD không. Đó là việc của test tấn công.
  - **GHSA-fp85-3h2p-83r3:** `validator('json'/'form')` chậm với `Content-Type` dựng sẵn. **Không dính**: repo không dùng `validator()` (`grep` trong `src/worker`).
  - **GHSA-c3fr-c59r-vjqg:** `renderToReadableStream()` của `hono/jsx/dom/server` không escape. **Không dính**: không dùng hono/jsx.
  - **Dependabot #76 chỉ đưa hono lên 5.0.4**, chưa đủ. Bản mới nhất là 5.0.6 (26/12, chỉ sửa lỗi). Đề xuất 1.
  - `npm audit` vẫn báo 0. Có lẽ cơ sở dữ liệu npm chưa nhận advisory mà GitHub đánh là "không có CVE". Đây là ví dụ cho thấy `npm audit` = 0 không có nghĩa là sạch.
- **pdfjs-dist** (mới vào repo tuần này, 6.5.438): advisory lớn của năm là CVE-2026-16633 / GHSA-hq66-cqwq-w95j (chạy JavaScript khi mở PDF độc). Bản vá là 6.2.108, nên repo **không dính**. Lớp phòng thủ thêm: PDF được đọc trong worker bị tước quyền (`src/client/pdf/pdfSandbox.ts`). Nguồn: https://osv.dev/vulnerability/CVE-2026-16633
- **@simplewebauthn/\*:** không thấy bản mới sau 14.2.1 (bản này chỉ thêm P-521, có trong #76).
- **wrangler / workerd / miniflare:** không thấy advisory nào trong tháng 12. Advisory gần nhất là CVE-2026-0933 (21/01/2026, `wrangler pages deploy`), repo đã vượt xa bản vá (4.59.1).
- **pdf-lib, @pdf-lib/fontkit, fflate** (mới tuần này): không tìm thấy advisory mới. Ghi chú: `pdf-lib` 1.17.1 không còn ra bản mới từ lâu. Đây không phải lỗ hổng, nhưng nếu có lỗi thì sẽ không ai vá.

## 3. Nền tảng

**Cloudflare Workers** (https://developers.cloudflare.com/changelog/product/workers/)
- 23/12: Workers hỗ trợ gRPC. 22/12: Observability truy vấn nhanh hơn. Cả hai đều không ảnh hưởng tới Seelennah.
- **Cờ mới đáng chú ý cho mục "Nâng `compatibility_date`"** (https://developers.cloudflare.com/workers/configuration/compatibility-flags/). Repo vẫn để 2026-12-01 (`wrangler.jsonc`):
  - 2027-01-12: `rpc_dispose_cancels_call` (hủy lời gọi RPC khi promise bị dispose) và `enable_abortsignal_rpc` (truyền `AbortSignal` qua RPC). Seelennah gọi Durable Object qua RPC ở nhiều chỗ (ví dụ `runsOf(c).open(...)`, `src/worker/ai.ts:287`), nên phải chạy lại test giữ hộ lượt AI khi nâng. Cờ thứ hai có thể cho hủy lượt AI gọn hơn.
  - 2027-01-26: `websocket_send_usv_string` thay ký tự surrogate lẻ khi gửi chuỗi qua WebSocket. Tin trong phòng là bản mã base64, nên gần như chắc là không ảnh hưởng.
  - Đã ghi thêm vào mục backlog có sẵn, không tạo mục mới.
- **Durable Objects** (https://developers.cloudflare.com/changelog/product/durable-objects/): 22/12 có thể xuất cơ sở dữ liệu SQLite của một DO ra để gỡ lỗi. **Đáng học:** ai có quyền tài khoản Cloudflare là xuất được toàn bộ kho của `RoomDO` và `AiRunDO`. Với Seelennah, thứ xuất ra chỉ là bản mã và hộp niêm phong, đúng như luật. Nhưng đây là lời nhắc vì sao luật "kho chỉ chứa bản mã" quan trọng.
- Hạn mức gói miễn phí: không thấy thay đổi.

**Safari 27.3 / iOS 27.3** (phát hành 14/12, https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes)
- **`interactive-widget` trong thẻ meta viewport** (`resizes-visual`, `resizes-content`, `overlays-content`): trang tự chọn cách co lại khi bàn phím hiện. Hiện Seelennah phải tự đo bằng `visualViewport` (`src/client/viewport.ts`), và nhiều PR tuần này xoay quanh bàn phím iPhone. Đề xuất 2.
- Fetch nhận luồng làm thân (`duplex`), service worker đọc được luồng tải lên. Hiện chưa cần.
- IndexedDB: sửa lỗi `put()` vi phạm chỉ mục unique thì **xóa luôn** bản ghi cũ. Đã `grep`: client không có `createIndex`/`unique`, nên không dính.
- Không có mục nào về passkey, Web Push hay WebSocket.

## 4. App tương tự

Tuần này không có tin rõ ràng. Các trang App Store không có ngày, nên không xác nhận được tính năng nào là mới.
- Loopn và twine (https://apps.apple.com/us/app/id6759703405) quảng cáo E2EE cho tin, ảnh, ghi âm và gọi. Đây chỉ là lời quảng cáo, không có tài liệu giao thức.
- Ngoài app cặp đôi: Meta nói (6/12) Messenger sẽ mã hóa đầu cuối mặc định, triển khai trong vài tháng. Nguồn: https://www.popsci.com/technology/facebook-messenger-encryption/ (bài bên thứ ba, chưa mở bản gốc của Meta).
- Không có ý tưởng nào vượt qua bước lọc. Tuần này app đã tự thêm câu hỏi mỗi ngày và ngày yêu, trùng hướng với đề xuất "đếm ngược" ở W50.

## 5. Đáng học tuần này: HEAD không phải là "GET không có thân"

Theo HTTP, HEAD phải trả đúng những header mà GET sẽ trả. Vì vậy nhiều framework chạy luôn handler GET cho HEAD rồi vứt thân đi. Lỗi nằm ở chữ "vứt": nếu thân là một luồng đang sống (SSE, luồng từ Durable Object, kết nối tới AI), vứt mà không `cancel()` thì đầu bên kia không bao giờ biết là không còn ai đọc. Kết quả là tài nguyên bị giữ lại, thứ mà kẻ tấn công nhân lên được.

Ba bài học rút ra:
1. **Mọi luồng phải có người chịu trách nhiệm hủy.** Ở Seelennah, `streamAi` đã nhận `signal: c.req.raw.signal` (`src/worker/ai.ts:313`), tức là đã nghĩ tới chuyện máy ngắt. Nhưng HEAD là một đường mà handler không biết mình đang bị gọi theo cách đó.
2. **`npm audit` = 0 vẫn có thể là thiếu tin.** GitHub ra advisory ngày 22/12, nhưng `npm audit` hôm nay vẫn im. Nên đọc cả release notes của dependency quan trọng.
3. **Bot nâng phiên bản có thể dừng ngay trước bản vá.** #76 mở ngày 24/12 nhưng chỉ lên 5.0.4, có lẽ vì nhóm đã được tạo trước 22/12 và chưa làm mới. Nhìn số phiên bản thì không thấy được chuyện này.

Phần "Thử phá" gợi ý: `curl -I` (HEAD) có cookie phiên tới `/api/ai/runs/<id>` của một lượt đang chạy, lặp 20 lần. Sau đó xem `AiRunDO` có còn giữ 20 người đọc không.

## 6. Đề xuất đã ghi vào backlog

1. **Nâng hono lên ≥ 5.0.5 vì GHSA-mw99-gmf7-9h45** → **Cần chủ dự án duyệt** (dependency). Kèm test tấn công HEAD. Công: nhỏ.
2. **Bàn phím iPhone theo cách nền tảng hỗ trợ (`interactive-widget`)** → **Đã duyệt**, cuối danh sách. Đây là mục tiêu UI, không đụng CSP hay dữ liệu. Phải giữ cách đo cũ cho iOS cũ. Công: vừa.
3. Ghi thêm cờ 2027-01-12/26 vào mục **Nâng `compatibility_date`** có sẵn (không tính là mục mới).

Không thêm gì khác. Các ý còn lại không qua được bước lọc.

## 7. Gợi ý bài học cho `docs/learning/` (chủ dự án tự viết)

- **HEAD và luồng không ai hủy** (mục 5): nên viết sau khi đề xuất 1 có test tấn công thật.
- **Server chọn câu hỏi mà không biết câu nào** (`45b1a59`): chọn câu bằng khóa cặp là một ví dụ hay về "server điều phối nhưng không hiểu". Có thể đã có trong bài 29. Nếu vậy, chỉ cần thêm phần "Thử phá".
- **Ed25519 bậc nhỏ** (từ W51): vẫn chờ. Còn 16 ngày nữa là tới 2027-01-12, ngày cờ `webcrypto_ed25519_spec_verify` thành mặc định, nhưng repo chỉ nhận cờ này khi nâng `compatibility_date`.

## 8. Nghi prompt injection

Không gặp trường hợp nào.

## Ghi chú về độ tin cậy

- Ngày phát hành của hono trên trang releases chỉ có ngày và tháng. Năm 2026 được suy ra từ thứ tự phiên bản và từ PR #76 (24/12, có 5.0.4).
- Chưa thử HEAD trên Workers thật hay trong vitest. Việc "có dính" ở mục 2 dựa trên đọc code và mô tả của advisory.
- Phần app tương tự chỉ dựa trên kết quả tìm kiếm và trang App Store, chưa mở từng trang.
