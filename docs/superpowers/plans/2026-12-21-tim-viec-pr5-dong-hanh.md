# Tìm việc PR 5: Người ấy đồng hành, kế hoạch

> Dành cho người thực thi: dùng `fast-quality-delivery` (gom theo mức rủi ro, một agent hạng cao tại một thời điểm). Viết test tấn công trước và **thấy nó hỏng** rồi mới viết code.

**Mục tiêu:** người dùng đã ghép cặp có thể chủ động gửi cho người ấy (1) bản nháp thư hoặc CV để góp ý, (2) tin vui "hôm nay đã nộp N đơn", và người ấy có thể (3) gửi lời động viên. Mọi thứ đi như tin nhắn thường trong phòng, mã hóa bằng khóa phòng.

**Kiến trúc:** không đổi server và không đổi khóa. Thêm ba trường tùy chọn vào nội dung của tin `msg` (cùng chỗ với `miss` và `far`): `draft`, `win`, `cheer`. Máy nhận coi cả ba là dữ liệu không đáng tin: một hàm kiểm khuôn nghiêm cho mỗi trường (`src/jobs/share.ts`), hiện bằng văn bản thuần, bỏ trường lạ. Tin có trường hỏng vẫn hiện như tin chữ thường, không hiện thẻ.

**Spec:** `docs/superpowers/specs/2026-12-18-tim-viec-viet-va-dong-hanh-design.md` mục 6 và 8 (binding). Luật dự án: `CLAUDE.md`.

## Ràng buộc chung

- Chỉ có khi đã ghép cặp (`JobsScreen` được mở từ `ChatScreen`, nên `companion` chỉ có khi có phòng).
- **Không tự chia sẻ**: không công tắc "luôn gửi", không gửi ngầm khi mở màn. Mỗi lần gửi là một lần bấm, sau một màn xác nhận nói rõ người ấy sẽ đọc được gì và có thể chép đi.
- Bản nháp gửi **không kèm thông tin liên hệ** (tên, địa chỉ, email, điện thoại): chỉ các đoạn thư hoặc nội dung CV.
- Tin vui chỉ có ngày, số đơn, số ngày chăm chỉ. Không có tên công ty, tên vị trí hay link.
- Không `dangerouslySetInnerHTML`, không nới CSP, không đổi server (`RoomDO`), không đổi thông báo đẩy (vẫn "Bạn có tin nhắn mới").
- Trần kích thước: server nhận hộp tối đa 12.000 ký tự (`BOX` trong `src/worker/RoomDO.ts`). `body` của bản nháp tối đa **7.000 byte** UTF-8, tức hộp khoảng 9.500 ký tự, vẫn lọt. Vượt thì không gửi và báo rõ cho người dùng.
- Giao diện tiếng Việt, vừa 375–440 px.

## Đe dọa

| # | Ai, muốn gì | Cách | Chặn bằng |
|---|---|---|---|
| T1 | Máy người kia (bị sửa hay bản cũ) làm hại máy nhận | `draft` quá dài, chứa HTML, ký tự điều khiển hay ký tự đảo chiều, trường lạ, kiểu sai | `parseDraftShare` / `parseWin` / `parseCheer` nghiêm; hiện bằng văn bản thuần; hỏng thì tin hiện như chữ thường |
| T2 | Server | đọc bản nháp | nằm trong bản mã `msg` của phòng; test: bản nháp không xuất hiện ở dạng đọc được trong khung gửi lên server |
| T3 | Chính người dùng lỡ tay | bản nháp hay tiến độ tới người ấy khi chưa chủ động gửi | không có đường tự gửi; test: mở Soạn hồ sơ, Xuất, Theo dõi không tạo khung `msg` nào |
| T4 | Lộ qua tin vui | tên công ty, vị trí trong tin vui | tin vui dựng chỉ từ số; test với công ty tên lạ không xuất hiện trong nội dung hộp |
| T5 | Lộ liên hệ | địa chỉ, điện thoại đi theo thư | `buildDraftShare` không đọc `Contact`; test |
| T6 | Tin vui giả hay tin lạm dụng | số đơn khổng lồ, ngày giả, cheer dài | `win.count` 1..99, `day` đúng khuôn và không quá ngày mai, cheer chữ qua `cleanPhrase` (60 ký tự) |
| T7 | Làm đầy phòng | gửi nhiều bản nháp liên tục | trần 7.000 byte và không thêm đường mới. LƯU Ý: giới hạn của `RoomDO` đã có KHÔNG đủ giữ hạn mức gói miễn phí (duyệt cuối tìm ra); ghi vào `docs/protocol.md` "Giới hạn đã biết", đóng ở PR server riêng |

## Định dạng (viết vào `docs/protocol.md` trước khi code)

Nội dung tin `msg` (trước khi niêm phong) là `{n, text, miss?, far?, draft?, win?, cheer?}`. Mỗi tin chỉ mang **một** trong `miss`, `draft`, `win`, `cheer`; tin mang hai thứ thì máy nhận bỏ cả hai và hiện `text`.

- `draft`: `{kind: "letter" | "cv", role: string (≤80 ký tự), body: string (≤7.000 byte)}`. `body` là chữ thuần, xuống dòng bằng `\n`, không ký tự điều khiển khác.
- `win`: `{day: "YYYY-MM-DD", count: 1..99, streak: 1..999}`. `streak` là số ngày liền có nộp đơn tính tới `day`.
- `cheer`: `{kind: "tiepluc" | "tuhao" | "ancung" | "rieng", day: "YYYY-MM-DD"}`. Câu chữ của `rieng` nằm ở `text`, qua `cleanPhrase`. Câu chọn sẵn thì máy nhận tự dựng chữ từ `kind`, bỏ qua `text`.
- `text` luôn có (tin cũ và máy cũ vẫn hiện được). Với `win` và `cheer` chọn sẵn, máy nhận **dựng chữ từ trường có cấu trúc, không dùng `text`**.

## Task 1: Định dạng và kiểm khuôn (rủi ro cao)

**Files:** sửa `docs/protocol.md` (trước); tạo `src/jobs/share.ts`; test `test/unit/jobs/share.test.ts`.

**Interfaces, sản phẩm cho các task sau:**
- `type DraftShare = { kind: "letter" | "cv"; role: string; body: string }`, `type Win = { day: string; count: number; streak: number }`, `type CheerKind = "tiepluc" | "tuhao" | "ancung" | "rieng"`, `type Cheer = { kind: CheerKind; day: string }`.
- `MAX_SHARE_BODY = 7_000`, `CHEERS: Record<Exclude<CheerKind,"rieng">, string>` (câu chọn sẵn tiếng Việt, ngắn).
- `parseDraftShare(value: unknown): DraftShare | null`, `parseWin(value: unknown, today: string): Win | null`, `parseCheer(value: unknown, today: string): Cheer | null`: trả `null` nếu không phải đối tượng thuần, có khóa lạ, sai kiểu, quá trần, có ký tự điều khiển (trừ `\n` trong `body`), ký tự đảo chiều (U+202A–202E, U+2066–2069), ký tự rộng bằng không (U+200B–200F, U+FEFF); đếm theo code point; dùng `cleanChars` và `isPlainObject` của `src/jobs/frame.ts`. Ngày dùng cùng kiểu kiểm như `parseRun` trong `src/study/days.ts` (không quá ngày mai).
- `buildDraftShare(draft: Draft, kind: "letter" | "cv"): DraftShare | { error: "too_long" | "empty" }`: dựng `body` từ đoạn thư (`draft.letter.paragraphs`) hoặc CV (`draft.cv`) bằng chữ thuần; **không nhận `Contact`**. `empty` khi chưa có thư hay CV.
- `buildWin(tracker: Tracker, today: string): Win | null`: đếm mục `status === "applied"` có `at === today` (`count`) và số ngày liền có nộp đơn tính tới `today` (`streak`, dùng `runOf` và `lengthOf` của `src/study/days.ts`). `null` nếu hôm nay chưa nộp đơn nào. Số đơn tối đa 99 (trên đó cắt về 99).
- `winText(win: Win): string` và `cheerText(cheer: Cheer, custom: string): string`: chữ hiển thị dựng từ trường có cấu trúc.

**Tests tấn công (viết trước, thấy hỏng):**
- `parseDraftShare` từ chối: khóa lạ, `body` 7.001 byte, `role` 81 ký tự, `kind` lạ, `body` có `\u0000`, `\u202E`, `\u200B`; nhận `body` 7.000 byte; nhận `<script>` nhưng giữ nguyên là chữ (không lọc, vì hiện bằng văn bản thuần); chữ ä ö ü ß nguyên vẹn; đối tượng có `__proto__`, mảng, `null`.
- `parseWin`: `count` 0, 100, 1.5, `"3"`; `day` giả (`2026-13-40`), quá ngày mai; khóa lạ (ví dụ `company`).
- `parseCheer`: `kind` lạ; khóa lạ.
- `buildDraftShare` với bản nháp có `Contact` đầy đủ: kết quả không chứa tên, đường, email, điện thoại của liên hệ (T5). CV dài quá trần trả `too_long`. Bản nháp rỗng trả `empty`.
- `buildWin` với công ty tên `ZZZ-Firma-Geheim` đã nộp hôm nay: `JSON.stringify(win)` không chứa tên đó (T4). Hôm nay không có đơn thì `null`. Chuỗi ngày: nộp 3 ngày liền thì `streak 3`; đứt một ngày thì tính lại.
- Biên kích thước (T7): `buildDraftShare` ở đúng 7.000 byte, niêm phong bằng `sealBox` (khóa thử), chiều dài chuỗi hộp ≤ 12.000 và khớp `/^[\w-]{4,12000}$/`.

## Task 2: Đường nhận và gửi trong `room.ts` (rủi ro cao)

**Files:** sửa `src/client/room.ts`, test `test/unit/room.test.ts`.

**Interfaces:**
- `Message` thêm `draft?: DraftShare`, `win?: Win`, `cheer?: Cheer` (đã qua kiểm khuôn).
- `accept()` đọc `content.draft | win | cheer` bằng `parseDraftShare` / `parseWin` / `parseCheer`; chỉ giữ trường đã qua kiểm; tin mang hơn một trong bốn trường (`miss`, `draft`, `win`, `cheer`) thì bỏ cả; trường hỏng thì tin vẫn hiện bằng `text` như tin thường.
- `sendText(text, extra)`: `extra` mở rộng thành `{ miss?; far?; draft?; win?; cheer? }`. `restore()` (gửi lại tin kẹt) phải giữ nguyên các trường này.
- Tin của chính mình (`from === userId`) khi đọc lại từ server cũng đi qua cùng bộ kiểm.

**Tests tấn công:** gửi `draft` quá dài, có HTML, có khóa lạ, hai trường cùng lúc từ "máy người kia": tin vẫn hiện, không có `draft`/`win`/`cheer` trong `Message` khi hỏng, `text` hiển thị đúng như gửi; `win` hợp lệ giữ nguyên; tin kẹt có `draft` được gửi lại còn nguyên `draft` (outbox); tin cũ không có trường nào chạy như trước (toàn bộ test hiện có vẫn xanh).

## Task 3: Giao diện (rủi ro vừa)

**Files:** sửa `src/client/screens/Chat.tsx` (hiện thẻ), `src/client/screens/Jobs.tsx` và `JobsDrafts.tsx` và `JobsExport.tsx` (nút gửi bản nháp), `src/client/screens/JobsTracker.tsx` (báo tin vui), styles trong `src/client/styles/`; test `test/unit/jobs-share-ui.test.ts` nếu có logic thuần mới.

**Interfaces:**
- `type Companion = { partnerName: string; send: (text: string, extra: { draft?: DraftShare; win?: Win; cheer?: Cheer }) => Promise<void> }`. `ChatScreen` tạo từ `connection.sendText` và truyền `companion` cho `JobsScreen` (prop tùy chọn, `null` khi không có). `JobsScreen` chuyển xuống các màn cần.
- **Gửi bản nháp:** trong màn xuất (`JobsExport`) có nút "Gửi cho {tên} đọc", chỉ hiện khi `companion` có và bản nháp có thư hoặc CV. Bấm mở một màn xác nhận: ghi rõ "{tên} sẽ đọc được toàn bộ nội dung dưới đây và có thể chép đi. Thông tin liên hệ của bạn không được gửi", hiện nguyên chữ sẽ gửi, nút "Gửi" và "Không gửi". `too_long` thì báo "Bản này dài quá để gửi, hãy gửi thư và CV riêng" (không cắt âm thầm).
- **Tin vui:** trong màn Theo dõi, khi hôm nay có đơn đã nộp, nút "Báo tin vui cho {tên}". Xác nhận hiện đúng chữ sẽ gửi (`winText`). Ngày lấy bằng `dayOf(new Date())` của `src/study/days.ts`.
- **Thẻ trong chat:** `draft` hiện thẻ có tiêu đề ("Bản nháp thư" hoặc "Bản nháp CV", `role`) và phần chữ có thể mở ra (văn bản thuần trong `<p>`, `white-space: pre-wrap`), kèm nút "Góp ý" đưa chữ vào ô soạn tin thường. `win` hiện dòng ấm áp từ `winText` và nút "Động viên". `cheer` hiện bằng `cheerText`. Không `dangerouslySetInnerHTML`.
- **Động viên:** nút mở một sheet giống sheet "Lời nhớ" (câu chọn sẵn `CHEERS` và một ô tự viết, `cleanPhrase`). Gửi tin có `cheer: {kind, day: win.day}`.
- Người chưa ghép cặp không thấy phần nào (T-điều kiện chung).

**Tests:** logic thuần (nếu có) bằng unit; các hành vi giao diện ở Task 4.

## Task 4: e2e, tài liệu, bài học

**Files:** tạo `e2e/jobs-companion.spec.ts` (chỉ chromium như các spec `jobs*`); sửa `docs/protocol.md` ("Giới hạn đã biết"); tạo `docs/learning/10-nguoi-ay-dong-hanh.md`.

**e2e (hai trình duyệt, một cặp, AI giả như `e2e/jobs.spec.ts`):**
- Có bản nháp thư: bấm "Gửi cho người ấy đọc", xác nhận; người kia thấy thẻ với đúng `role` và đoạn thư; thông tin liên hệ không có trong thẻ.
- Không bấm gì thì người kia không nhận gì: mở Soạn hồ sơ, Xuất, Theo dõi, rồi kiểm chat bên kia trống (T3). Kiểm khung WebSocket `msg` đi ra: không có khung nào.
- Server không đọc được `draft` (T2): bắt các khung gửi lên và đối chiếu: đoạn thư mẫu không xuất hiện ở dạng đọc được.
- Tin vui không chứa tên công ty (T4); người kia bấm "Động viên", chọn một câu; bên gửi thấy lời động viên.
- Máy người kia gửi tin có `draft` hỏng (bơm khung đã niêm phong bằng khóa phòng của test): vẫn hiện an toàn, không thẻ, không script chạy.
- Tin vui chỉ hiện khi hôm nay có đơn "đã nộp".
- Bố cục 375 px: thẻ bản nháp không tràn ngang.

**Bài học 10:** vì sao "chỉ gửi khi chủ động" là một ràng buộc kiểm thử được chứ không chỉ là ý định; vì sao máy nhận dựng chữ từ trường có cấu trúc thay vì tin `text` của máy kia; vì sao thư gửi đi không mang thông tin liên hệ; điều server vẫn thấy (tin lớn hơn bình thường, giờ gửi).

**Giới hạn đã biết (thêm vào `docs/protocol.md`):** người ấy đọc được và chép được bản nháp đã gửi; server thấy tin kích thước lớn hơn bình thường khi gửi bản nháp; "chuỗi ngày chăm chỉ" tính từ bảng theo dõi trên máy gửi nên đổi ngày trên máy gửi thì đổi số; thông báo đẩy vẫn chỉ nói "Bạn có tin nhắn mới".

## Quy trình thực thi

| Lô | Nội dung | Mô hình thực thi | Duyệt |
|---|---|---|---|
| 1 | Task 1 và Task 2 (rủi ro cao) | tầm trung | duyệt đe dọa bằng mô hình hạng cao, chỉ đọc |
| 2 | Task 3 (giao diện) | tầm trung | duyệt tầm trung |
| 3 | Task 4 | tầm trung | duyệt tầm trung cho bài học; một lần e2e đầy đủ |
| Cuối | cả nhánh | mô hình hạng cao, một chỗ | e2e đầy đủ chạy song song |

Trước mỗi commit: `npm run typecheck` và `npm test`. Không gộp PR: chờ lệnh của chủ dự án.
