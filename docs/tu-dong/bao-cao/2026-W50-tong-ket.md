# Tổng kết tuần 2026-W50 (7–13/12/2026)

Task: Nghiên cứu + tổng kết (chủ nhật). Đây là báo cáo đầu tiên, nên chưa có tuần trước để so sánh.

## 1. Tuần qua trong repo

Dự án đi từ con số không tới app đầy đủ chỉ trong 4 ngày (10–12/12). Trong tuần có 30 PR được merge (#1–#30).

**Đã cải thiện**
- **Lõi bảo mật:** mã hóa đầu cuối, ghép cặp, phòng chat, CSP, kiểm tra cùng nguồn (10/12). Sửa theo review bảo mật, và tạo file bí mật theo kiểu nguyên tử (`7f14de7`, `d52ebb0`).
- **Đăng nhập và khóa app:** đăng nhập bằng passkey ngay màn đầu (#4). Face ID mở được tin ở máy mới (#5). Khóa app khi rời đi, và chỉ hỏi lại Face ID khi mở app lại từ đầu (#6, #14). Người mới tạo được tài khoản bằng passkey chỉ nằm trên chính máy đó (#24).
- **Không mất tin:** đổi mã khôi phục an toàn hơn (#8). Không mất tin, và luôn nói rõ trạng thái (#9). Máy đã bị đăng xuất không gửi được gì vào phòng nữa (#21).
- **Học tiếng Đức:** thẻ A1.1 (849 thẻ), ôn theo FSRS. Giọng đọc tải một lần để không lộ từ đang học. Chuỗi học chung được mã hóa, chỉ gửi ngày đầu và ngày cuối (#15, #16, #20, #22, #23).
- **Trải nghiệm iPhone:** vuốt mép để quay lại, bàn phím không làm giật, cuộn mượt, lần đầu dùng app đi từ link Zalo tới Home không bị kẹt (#17, #19, #25, #26, #27).
- **Quy trình:** CODEOWNERS (#11), CI nhanh hơn (#18), tự deploy khi merge (#7), sổ tay cho 4 task tự động (#28–#30).

**Còn mở**
- PR #31: chuyển backlog sang chế độ "duyệt sẵn", và thêm bảng theo dõi vào báo cáo chủ nhật. PR này sửa chính `backlog.md` và `nghien-cuu.md`, nên **có thể xung đột** với PR này. Báo cáo này làm theo sổ tay đang có trên `main`.
- PR #32 (Cải thiện): tách màn Ghép cặp ra khỏi gói chính, bớt khoảng 59 kB gzip.
- Không có issue nào đang mở.

**Việc Đã duyệt bị tắc:** không có, vì phần Đã duyệt đang trống.

**Số liệu gốc** (đo trên `main` lúc `5f1a5aa`, để tuần sau so sánh):

| Chỉ số | Giá trị |
|---|---|
| `npm test` | 36 file, 389 test, đạt |
| `npm run typecheck` | đạt |
| `npm audit` | 0 lỗ hổng (290 gói) |
| PR merge trong tuần | 30 |

## 2. Lỗ hổng và dependency

- **`npm audit`:** sạch.
- **hono:** đang dùng 5.0.1, bản mới là 5.0.2 (12/12, phát hành cùng ngày với 4.13.26). Release notes **không ghi GHSA hay CVE nào**. Bản này chỉ chặn route có regex mang named group hoặc backreference, chặn tham số tên `__proto__`, và sửa kiểu cho `jwtPayload`. Seelennah chỉ dùng tham số thường như `:id` (`src/worker/pairs.ts:68–141`), nên bản này không ảnh hưởng. Nâng lên là việc vặt, không gấp. Nguồn: https://github.com/honojs/hono/releases/tag/v5.0.2
- **Lỗ hổng cũ của hono** (đều đã vá trước 5.0.1, nhưng nên biết): CORS phản chiếu mọi Origin kèm credentials khi để mặc định wildcard (CVE-2026-54290, GHSA-88fw-hqm2-52qc). `serveStatic` giải mã đường dẫn hai lần nên vượt được middleware (GHSA-5r4p-p66f-jhc7). Nguồn: https://advisories.gitlab.com/npm/hono/CVE-2026-54290/ , https://advisories.gitlab.com/npm/hono/CVE-2026-111757/
- **@simplewebauthn/\*:** đang ở 14.2.0, đã là bản mới nhất (8/12).
- **wrangler:** đang ở 4.173.1, đã là bản mới nhất.
- **libsodium-wrappers:** đang ở 0.8.4, đã là bản mới nhất (4/2026).
- **Chưa kiểm được:** session này không gọi được API GitHub Advisory toàn cục (bị chặn vì phiên chỉ được dùng API của repo). Phần advisory dựa vào `npm audit`, release notes, và GitLab Advisory DB.

## 3. Nền tảng

**Cloudflare Durable Objects / Workers** (https://developers.cloudflare.com/changelog/product/durable-objects/)
- 19/11: DO ít bị reset hơn khi Cloudflare cập nhật runtime. Changelog nói cải thiện này giúp nhiều nhất cho object dùng **WebSocket hibernation** và ít khi ghi storage, đúng kiểu `RoomDO`. Cloudflare vẫn khuyên client tự kết nối lại khi socket đóng. Seelennah đã có phần này: `src/client/room.ts:126` tự kết nối lại, và `e2e/flow.spec.ts:167` cắt socket bằng mã 1011 để kiểm. Vì vậy không cần đề xuất gì thêm.
- 13/11: có giới hạn chi tiêu và email cảnh báo cho Workers/DO. Với gói miễn phí, đây chủ yếu là để biết khi sắp chạm hạn mức.
- 11/11: bớt vòng mạng khi request được chuyển tới DO ở data center khác.
- 3/12: chạy Workers + DO tự host trên cụm `workerd` (thử nghiệm). Không liên quan trực tiếp.
- Không thấy thay đổi nào về **hạn mức gói miễn phí** trong các mục gần đây.

**Safari trên iOS**
- Không tìm được thay đổi nào trong tuần này về Web Push, passkey, PWA hay WebSocket. Bản ghi chú beta 27.3 có từ 3/11. Một số bài tìm được lệch ngày với nhau (ngày phát hành 27.2), nên không dựa vào đó. Nguồn: https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes

## 4. App tương tự

- **Couples Relief** (https://www.producthunt.com/products/couples-relief): app riêng tư cho cặp đôi, mã hóa đầu cuối. Khóa được suy ra từ một "mã cặp" chỉ hai người biết, server chỉ giữ bản mã. Khôi phục được nếu còn mã cặp, mã dự phòng, **hoặc một máy đang đăng nhập**. Mất hết cả ba thì mất dữ liệu vĩnh viễn. Người dùng khen tính năng theo dõi tâm trạng (một nghi thức nhỏ mỗi ngày) và câu đố cho cặp đôi. Người dùng xin thêm **lịch đếm ngược tới ngày hẹn hoặc kỷ niệm**.
- **WhatsApp** (bản beta Android, không rõ ngày): hiện nhãn dưới tên cuộc trò chuyện để nói cuộc đó có mã hóa đầu cuối hay không. Nguồn: https://www.techradar.com/nz/computing/software/whatsapps-new-security-label-will-let-you-know-if-future-third-party-chats-are-safe
- Không tìm được tin tháng 12/2026 về tính năng mới của Signal hay WhatsApp. Kết quả tìm toàn là tin cũ.

## 5. Đáng học tuần này: passkey ít khi hỏng ở mật mã, mà hỏng ở chỗ cài đặt

Bài **"The State of Passkeys"** (USENIX Security '26, Distinguished Paper, Ruhr-Uni Bochum và cộng sự) xét 872 trang có passkey. Họ viết công cụ PASSKEYS-ATTACKER với 15 kiểu tấn công, trong đó 10 kiểu chưa ai mô tả. Trong 103 trang được thử, 53 trang dính ít nhất một lỗi nặng (phishing, session fixation). 18 trang dính lỗi mức nghiêm trọng: chiếm tài khoản, xóa passkey, hoặc khóa người dùng khỏi tài khoản. Nguồn: https://www.usenix.org/node/317888

Các nghiên cứu khác trong năm cũng đi cùng hướng: chữ ký passkey không bị phá, kẻ tấn công nhắm vào chỗ khác.
- Challenge không gắn với phiên hay người dùng nên bị dùng lại được (vụ Entra, CVE-2026-34348). Nguồn: https://thehackernews.com/2026/08/new-passkey-attacks-can-recover-synced.html
- Có trang yêu cầu xác minh người dùng (UV) nhưng không kiểm cờ đó khi nhận kết quả (Unit 42). Nguồn: https://unit42.paloaltonetworks.com/passwordless-authentication-security-risks/
- XSS hoặc extension độc chiếm API WebAuthn ngay trong trình duyệt (SquareX). Nguồn: https://www.securityweek.com/passkey-login-bypassed-via-webauthn-process-manipulation/amp/

**Seelennah đang ở đâu:** server đã bắt buộc UV khi đăng ký và đăng nhập (`src/worker/auth.ts:47,60,99,106,123`), và có `expectedChallenge`. CSP chặt cũng là lớp chặn chính trước kiểu tấn công qua XSS. Chưa ai đối chiếu các luồng **thêm/xóa passkey, khôi phục, và gắn challenge với phiên** với danh sách 15 kiểu tấn công kia. Xem đề xuất bên dưới.

## 6. Gợi ý bài học cho `docs/learning/` (chủ dự án tự viết)

- **Mã hóa đầu cuối cho dữ liệu "phụ"** (chuỗi học chỉ gửi ngày đầu và ngày cuối, giọng đọc tải trọn gói để không lộ từ đang học): một bài về chuyện siêu dữ liệu cũng làm lộ thông tin.
- **Máy đã bị đăng xuất không được gửi vào phòng nữa** (#21): thu hồi phiên phải chặn được cả kết nối WebSocket đang mở, không chỉ request HTTP mới.
- **Passkey hỏng ở chỗ cài đặt** (mục 5): có thể ghép vào `01-bai-hoc-bao-mat.md`, kèm phần "Thử phá" bằng cách gửi lại một assertion cũ.

## 7. Nghi prompt injection

Không gặp trường hợp nào.

## Ghi chú về độ tin cậy

Một vài tóm tắt từ công cụ tìm kiếm có ngày tháng tự mâu thuẫn, ví dụ một bản cập nhật Messenger mang URL năm 2022 nhưng được tóm tắt là "2026". Các mục đó **không** được dùng. Chỉ những gì đã mở được trang nguồn (release notes hono, changelog Cloudflare, Product Hunt, trang USENIX) mới được ghi là đã kiểm.
