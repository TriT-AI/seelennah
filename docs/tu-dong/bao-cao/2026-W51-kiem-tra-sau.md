# Kiểm tra sâu 2026-W51 (19/12/2026)

Tuần 51, 51 chia 4 dư 3, nên vùng tuần này là **hiệu năng và độ bền từ FE đến BE**. Câu hỏi chính: mạng chập chờn có làm mất hay lặp tin không, và có gì vượt giới hạn gói Cloudflare miễn phí không.

Kết luận ngắn: **không tìm ra lỗ hổng nào sửa gọn được trong một PR.** Đường gửi và nhận tin đã có nhiều test tốt. PR này thêm 4 test (đều xanh, trước đó chưa có) và ghi hai việc cần chủ dự án quyết vào backlog.

## 1. Bản đồ vùng

| Lớp | File | Điểm vào | Dữ liệu nhạy cảm đi qua |
|---|---|---|---|
| Máy khách | `src/client/room.ts` | `Room.connect`, `sendText`, `retry`, `restore`, `handle` (page/msg/ack/error) | Bản mã tin, khóa phòng (chỉ trong bộ nhớ), hàng đợi tin chưa gửi (lưu trong vault đã mã hóa) |
| Máy khách | `src/client/screens/Chat.tsx` | Ô nhập bị khóa tới khi `ready` | Chữ đã giải mã |
| Máy khách | `src/client/sw.ts` | Sự kiện `push`: gọi `/api/room/last`, giải mã trong máy | Tin mới nhất (bản mã) |
| Worker | `src/worker/pairs.ts` | `GET /api/room/ws`, `GET /api/room/last` | Mã người dùng, mã phòng |
| Worker | `src/worker/security.ts`, `wrangler.jsonc` | `API_LIMIT` 120 lần/phút mỗi IP, `AUTH_LIMIT` 20 lần/phút | IP (không lưu) |
| Durable Object | `src/worker/RoomDO.ts` | `webSocketMessage`: `sync`, `msg`, `got`, `loc`, `locoff`, `profile`, `streak` | Bản mã, thời điểm, người gửi |
| Tài nguyên tĩnh | `src/study/decks/de.bin` (20,3 MB), `dist/assets/index-*.js` (795 kB, 267 kB gzip), `dist/sw.js` (435 kB) | Tải khi mở app hoặc khi học | Không (cả gói được tải một lần, nên server không biết từ nào đang học) |

Cơ chế chống mất và lặp tin (đọc từng dòng):

- Mỗi tin có `id` do máy gửi tạo. Server có `UNIQUE (sender, id)` (`RoomDO.ts:33`), nên gửi lại cùng id thì nhận lại đúng `seq` cũ (`RoomDO.ts:114`).
- Máy gửi từng tin một (`room.ts`, `pump`). Chờ hồi âm 10 giây, không thấy thì nối lại và gửi lại cùng id.
- Nối lại thì xin `sync after: cursor`. `cursor` chỉ tăng khi đã đuổi kịp (`synced`), nên tin đến trực tiếp lúc đang tải bù không làm nhảy cóc.
- Mỗi người tự đánh số `n` trong bản mã. `hasGap` báo động nếu server giấu, lặp hay đảo tin.

## 2. Mối đe dọa

| # | Ai | Muốn gì | Cách nào | Trạng thái |
|---|---|---|---|---|
| 1 | Mạng chập chờn (thang máy, tàu điện) | Làm tin bị gửi hai lần | Mất hồi âm, máy gửi lại | **Đã chặn**: `test/worker/room.test.ts` "gửi lại cùng id không tạo tin đôi"; **mới thêm** test máy khách nối lại 3 lần vẫn chỉ dùng một id |
| 2 | Cloudflare cho phòng ngủ (hibernation) hoặc khởi động lại | Mất bộ nhớ của phòng, làm hỏng chống lặp | Phòng bị đuổi khỏi bộ nhớ giữa lúc gửi và lúc gửi lại | **Mới thêm test, xanh**: chống lặp nằm trong SQLite nên sống sót; máy kia vẫn tải đủ tin |
| 3 | Mạng chập chờn | Mất tin khi đang tải bù | Tin mới chen giữa lúc lật trang | **Đã chặn**: `test/unit/room.test.ts` "lỡ hơn 50 tin, lại có tin mới chen giữa" |
| 4 | App bị tắt giữa chừng | Mất tin đã gõ | Tắt app trước khi có hồi âm | **Đã chặn**: các test "tin chưa gửi được cất lại", "app bị tắt giữa chừng", "server đã nhận tin kẹt từ trước" |
| 5 | Kẻ gửi nhanh | Vượt giới hạn 60 lệnh/10 giây | Chờ phòng ngủ để bộ đếm trong bộ nhớ (`recent`, `RoomDO.ts:19`) bị xóa | **Thử phá được trong test, nhưng không khai thác được thật.** Test tạm (đã xóa) cho thấy sau `evictDurableObject` bộ đếm về 0. Nhưng phòng chỉ ngủ khi không có sự kiện nào khoảng 10 giây, tức là cửa sổ 10 giây đã trôi qua. Kẻ tấn công không tự đuổi phòng được. Không sửa, vì muốn sửa phải ghi bộ đếm xuống SQLite, tốn thêm dòng ghi cho mọi lệnh |
| 6 | Người có tài khoản và đã ghép cặp (có thể tự ghép hai tài khoản của mình) | Làm sập app cho **mọi cặp** | Gửi liên tục 60 tin/10 giây để đốt hạn mức ghi SQLite của cả tài khoản Cloudflare | **Còn hở, là rủi ro đã chấp nhận** (spec `2026-12-10-couple-app-design.md` §4). Nhưng rẻ hơn mức có thể đã nghĩ, xem mục 3 |
| 7 | Người kia trong cặp | Làm máy mình rung liên tục, và làm IP của mình bị chặn API | Gửi dồn dập lúc mình không mở app: mỗi tin một thông báo đẩy (`RoomDO.ts:123`), mỗi thông báo service worker gọi `/api/room/last` | **Còn hở, mức thấp.** 60 tin trong 10 giây là 60 lần rung và 60 request từ máy người nhận, tức nửa hạn mức `API_LIMIT` của IP đó. Hai cặp ở chung một Wi-Fi thì chung IP |
| 8 | Chính nhóm phát triển | Deploy hỏng mà không biết vì sao | Thêm từ vào bộ thẻ làm `de.bin` vượt 25 MiB, giới hạn file tĩnh của Workers | **Mới chặn bằng test**: `test/unit/asset-size.test.ts`. Hiện đã ở mức 77% của trần |
| 9 | Server bị chiếm | Bắt máy khách quay vòng mãi | Trả `page` `dir: "after", more: true` rỗng, lặp đi lặp lại | **Còn hở, chấp nhận được**: chỉ tốn pin; server bị chiếm vốn đã giấu được tin (và `hasGap` sẽ báo) |

## 3. Hạn mức miễn phí: rẻ tới mức nào

Không đọc web (sổ tay cấm), nên các con số dưới đây theo hiểu biết của bot về gói Workers Free, **chưa kiểm lại**: Durable Object SQLite khoảng 100.000 dòng ghi mỗi ngày và 5 GB lưu trữ cho cả tài khoản.

- Mỗi tin là một `INSERT` vào bảng có khóa chính và một chỉ mục `UNIQUE`, nên ít nhất 2 dòng ghi.
- `BURST = 60` mỗi 10 giây (`RoomDO.ts:10`) cho phép một người gửi tới khoảng 518.000 tin mỗi ngày.
- Như vậy một kẻ tấn công có thể đốt hết hạn mức ghi của **cả app** trong khoảng 1 đến 2 giờ. Sau đó mọi cặp đều không gửi được tin tới khi hạn mức đặt lại.
- Dung lượng: `MAX_MESSAGES = 100_000` tin × tối đa 12.000 ký tự mỗi tin là khoảng 1,2 GB một phòng. Chỉ cần 4 phòng như vậy là đầy 5 GB.
- `DAILY_SIGNUPS = 50` giới hạn số tài khoản mới mỗi ngày, nhưng chỉ cần một cặp là đủ.

Hướng chặn rẻ (để chủ dự án quyết, đã ghi vào backlog): giới hạn số tin mỗi phòng trong 24 giờ. Kiểm được bằng một lần đọc theo khóa chính: lấy `at` của tin cách tin mới nhất N số; nếu nó còn trong 24 giờ thì từ chối. Không tốn thêm dòng ghi nào.

## 4. Kiểm chứng

- `npm run typecheck`: đạt.
- `npm test`: đạt, 38 file, 424 test (thêm 4 test mới, đều xanh; test tấn công mới đỏ trước khi sửa: không áp dụng, vì không có sửa code).
- `npm run e2e`: Chromium đạt 54/54 (sau `npx playwright install chromium`). WebKit **không chạy được**, vì `npx playwright install webkit` lỗi trên cloud.

## 5. Chưa kịp xem

- Phòng bị khởi động lại đúng trong 5 giây chờ xác nhận (`alertUnlessGot`): thông báo đẩy có thể bị mất. Trong test, `evictDurableObject` chờ hẹn giờ chạy xong nên không tái hiện được.
- Thời gian Durable Object thức (GB-giây): mỗi tin giữ phòng thức thêm 5 giây. Chưa đo với nhiều cặp cùng lúc.
- Đo thật trên iPhone: thời gian tải 795 kB JavaScript và 20 MB giọng đọc qua 4G.
- `InviteDO` dưới mạng chập chờn (bấm xác nhận hai lần, mất hồi âm giữa chừng).
