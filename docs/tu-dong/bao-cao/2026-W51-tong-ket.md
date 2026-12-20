# Tổng kết tuần 2026-W51 (14–20/12/2026)

Task: Nghiên cứu + tổng kết (chủ nhật). Đo trên `main` lúc `63f0c17`.

## 1. Tuần qua trong repo

Tuần này có 16 PR được merge vào `main` (#32–#48, trừ #36 và #40 bị đóng không merge). Trong đó 5 PR là của bot (`claude/`), 2 PR của Dependabot, phần còn lại do chủ dự án làm.

**Đã cải thiện**
- **Tính năng mới, Tìm việc** (#48, PR lớn nhất tuần): CV, hồ sơ và câu trả lời được khóa thành "ô mã hóa" ở máy. Khóa riêng của Tìm việc nằm trong bản sao khóa (`199ff56`). AI do người dùng tự mang: `POST /api/ai` chuyển tiếp nội dung tới AI của họ, có chặn SSRF và không lộ token (`de22904`, `6b6e821`). Có chặn lấp đầy D1: tối đa 32 ô và 400.000 ký tự mỗi người (`2aa2b5f`). Có chặn ghi đè dữ liệu của máy khác sau khi bị stale (`46fbd05`, `5be65c3`). Luật và giao thức được viết trước code (`36753ca`).
- **Bảo mật quy trình:** không task nào được merge hay approve (`84a43e6`). Có test quét mọi route, không đăng nhập thì phải bị 401 (#34).
- **Giao diện iPhone:** Home gọn, đo bằng ngưỡng khe (#42, #44). Header dính mép trên, nền mờ (#45). Thanh điều hướng kiểu iOS, chuyển màn push/pop (#46).
- **Test chập chờn:** `flow.spec.ts:288` hóa ra chỉ là làm tròn nửa điểm ảnh, không phải lỗi app (#47).
- **Dependency:** hono 5.0.1 → 5.0.3, vite 8.4.3 (#37). codeql-action 4.39.7 (#35).

**Còn mở**
- PR #49 (Kiểm tra sâu): thêm test "phòng ngủ dậy giữa lần gửi và lần gửi lại", và test file tĩnh dưới 25 MiB. PR này nói con số hạn mức miễn phí "chưa kiểm lại vì sổ tay cấm đọc web". Tuần này đã kiểm giúp, xem mục 3: các con số đó **đúng**.
- PR #50 (Cải thiện): bảng trượt dùng `--ease-ios`. PR này cũng đánh dấu mục "Chat dùng hết chiều cao" là không tái hiện được.
- Không có issue nào đang mở.

**Việc Đã duyệt bị tắc**
- **`touch.spec.ts:17` chập chờn trên WebKit:** tắc từ 18/12. Cloud không khởi động được WebKit vì thiếu thư viện hệ thống, nên task tự động không tái hiện được lỗi. Muốn gỡ thì phải chạy ở máy có WebKit, hoặc thêm một job CI chạy riêng test này 20 lần.

**Bảng theo dõi**

| Chỉ số | W50 | W51 | Ghi chú |
|---|---|---|---|
| Số test (`npm test`) | 36 file, 389 test | 48 file, 789 test, đạt | tăng gấp đôi, chủ yếu do Tìm việc |
| `npm run typecheck` | đạt | đạt | |
| JS chính `dist/assets/index-*.js` | chưa đo | 778,5 KB (797.220 byte, chưa nén) | mốc đầu tiên |
| `npm audit --omit=dev` | 0 | 0 | `npm audit` kể cả dev cũng 0 |
| PR của bot merge trong tuần | (chưa đo) | 5 (#32, #33, #34, #42, #47) | |
| Backlog: `[x]` / mở trong Đã duyệt / chờ duyệt | 0 / 0 / 4 | 2 / 4 / 4 trước PR này; sau PR này mục chờ duyệt thành 5 | |

Không chỉ số nào xấu đi. Kích thước JS chính mới đo lần đầu. Tuần sau so được xem Tìm việc có kéo gói chính lên không. File lớn thứ hai là `Pair-*.js` (160 KB), đã được tách khỏi gói chính.

## 2. Lỗ hổng và dependency

- **hono 5.0.3** (14/12) vá hai advisory: GHSA-4g8q-x826-x59j (TrieRouter bỏ qua middleware khi route kết thúc bằng tham số regex khớp được `/`, có thêm dấu `/` ở cuối) và GHSA-j3r2-rrfw-mq2r (`validator()` bỏ qua kiểm thân request khi `Content-Type` chứa nhiều media type). Repo **đã ở 5.0.3** nhờ #37. Seelennah cũng không dính cả hai: không có route regex nào trong `src/worker`, và không dùng `validator()` của hono (thân request đọc qua `readBody` riêng trong `src/worker/input.ts`). Nguồn: https://github.com/honojs/hono/releases
  - Vì vậy mục backlog "Nâng hono 5.0.1 lên 5.0.2" đã lỗi thời. PR này ghi chú vào mục đó, không xóa.
- **@simplewebauthn/\* 14.2.1** (15/12): chỉ thêm hỗ trợ P-521 trong chứng thư attestation, không có sửa lỗi security. Repo đang ở 14.2.0. Không cần nâng. Nguồn: https://github.com/MasterKale/SimpleWebAuthn/releases
- **wrangler 4.173.1, libsodium-wrappers 0.8.4:** không thấy bản security mới.
- **Chưa kiểm được:** vẫn không gọi được API GitHub Advisory toàn cục, giống tuần trước. Phần này dựa vào `npm audit` và release notes.

## 3. Nền tảng

**Cloudflare Workers** (https://developers.cloudflare.com/changelog/product/workers/, https://developers.cloudflare.com/workers/configuration/compatibility-flags/)

Hai thay đổi đi theo `compatibility_date` đáng chú ý với Seelennah. Repo đang để `"compatibility_date": "2026-12-01"` (`wrangler.jsonc:5`), nên **chưa** nhận cả hai:

- **`fetch_redirect_error`, mặc định từ 2026-12-22:** Workers nhận `redirect: "error"`. Khi bên kia trả 301/302/303/307/308, `fetch()` báo lỗi luôn chứ không đi theo. Seelennah đã tự chặn chuyện này bằng `redirect: "manual"` cộng kiểm `res.ok` (`src/worker/ai.ts:64-67`, `src/worker/push.ts:37`), nên **hiện không có lỗ**. `"error"` chỉ là cách nói thẳng ý đồ hơn. Bối cảnh: tuần này có CVE-2026-41321 trong `@astrojs/cloudflare`, một lỗi SSRF qua chuyển hướng ở đúng kiểu code này (https://advisories.gitlab.com/npm/@astrojs/cloudflare/CVE-2026-41321/). Seelennah đã tránh được lỗi đó.
- **`webcrypto_ed25519_spec_verify`, mặc định từ 2027-01-12:** `crypto.subtle.verify("Ed25519", …)` sẽ trả `false` khi khóa công khai hoặc nửa đầu chữ ký (R) là **điểm bậc nhỏ** (small-order point). Hiện tại Workers vẫn nhận những đầu vào đó. Chính trang của Cloudflare nói: chữ ký từ một khóa công khai bậc nhỏ có thể khớp với nhiều thông điệp khác nhau. Seelennah dùng đúng hàm này ở luồng đăng nhập bằng mã khôi phục (`src/worker/auth.ts:149-151`). Khóa công khai được lưu mà không kiểm gì ngoài độ dài 32 byte (`src/worker/input.ts:4`, `auth.ts:90,208`). Xem mục 5 và đề xuất 1.
- Các mục khác trong tháng: Temporal API (từ 2026-12-01, repo đã có), UDP vào Workers (beta), "federated credential bindings" gọi AI mà Worker không cầm token. Cái cuối chỉ áp dụng khi token là của app, còn ở Seelennah token là của người dùng, nên không dùng được.

**Hạn mức gói miễn phí (kiểm lại cho PR #49):**
- Durable Objects: 100.000 request/ngày, 13.000 GB-s/ngày, 5 triệu dòng đọc/ngày, **100.000 dòng ghi/ngày**, tổng 5 GB. Đặt lại lúc 00:00 UTC. Vượt một hạn mức là thao tác sau đó có thể lỗi. Tin WebSocket đi vào được tính theo tỉ lệ 20:1 cho phần request, **không** áp dụng cho dòng ghi. Nguồn: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Workers: file tĩnh tối đa **25 MiB** mỗi file, 20.000 file mỗi phiên bản, 100.000 request/ngày, **10 ms CPU** mỗi request, 50 subrequest mỗi request (mỗi bước chuyển hướng cũng tính là một). Nguồn: https://developers.cloudflare.com/workers/platform/limits/
- Kết luận: các con số mà #49 dùng (25 MiB, khoảng 100.000 dòng ghi/ngày) đều **khớp** tài liệu chính thức.

**Durable Objects:** tuần này không có gì về WebSocket hibernation hay hạn mức. Chỉ có hai thay đổi: tracing bỏ span cho lệnh SQLite đồng bộ (15/12), và workerd cluster tự host (3/12, thử nghiệm).

**Safari trên iOS:** không tìm được ghi chú phát hành nào trong tháng 12 nói về passkey, Web Push, PWA hay WebSocket. Ghi chú mới nhất tìm được là bản beta 27.3 (3/11). Nguồn: https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes

## 4. App tương tự

Tuần này tìm được ít tin mới. Các trang App Store không có ngày, nên không xác nhận được là tính năng mới.
- **Kulfi** (https://apps.apple.com/app/id6740579527): ghi chú phát hành ghi thêm chat riêng mã hóa đầu cuối từ cuối 12/2025, tức là tin của một năm trước.
- **Just Between Us** (https://apps.apple.com/us/app/id1498275568): FAQ nói dùng RSA và AES, chỉ chat với một người đã ghép đôi. Đây là lời quảng cáo, không có tài liệu giao thức.
- **Một xu hướng đáng để ý thay vì một app cụ thể:** các proxy LLM đang là mục tiêu bị tấn công nhiều trong năm. LiteLLM có CVE-2026-42208, một lỗi SQL injection trước khi đăng nhập, lấy được mọi khóa API đã lưu. Một nghiên cứu 428 router proxy LLM bán đại trà thấy 9 router chèn mã độc. Một nghiên cứu khác về app iOS thấy lỗi lộ khóa LLM hay gặp nhất là proxy không đòi đăng nhập. Nguồn: https://labs.cloudsecurityalliance.org/research/csa-research-note-litellm-ai-gateway-critical-vuln-chain-202/ , https://labs.cloudsecurityalliance.org/research/csa-research-note-llm-proxy-router-risk-20260416-csa-styled/ , https://arxiv.org/html/2606.12212v1 (chỉ đọc tóm tắt từ kết quả tìm kiếm, chưa mở bài).
  - Đối chiếu với Seelennah: `/api/ai` bắt đăng nhập (`requireUser`), có giới hạn tốc độ (`aiLimit`), **không lưu token** (chỉ giữ trong bộ nhớ trên đường đi), và không log lỗi. Thiết kế này tránh đúng ba kiểu lỗi trên: không có kho khóa để rút ra, không có route mở, và không có bên thứ ba ở giữa. Không cần đề xuất thêm.

## 5. Đáng học tuần này: "chữ ký hợp lệ" không có nghĩa giống nhau ở mọi thư viện

Ed25519 có những đầu vào "lạ" mà mỗi thư viện xử lý một kiểu: điểm bậc nhỏ, giá trị S không chuẩn tắc, chữ ký sai độ dài. Với một khóa công khai bậc nhỏ (ví dụ điểm đơn vị), ở một số cách kiểm, một chữ ký "rác" có thể khớp với *nhiều* thông điệp. Đến tận 2027-01-12, Workers mới chuyển sang trả `false` cho trường hợp này.

Áp vào Seelennah:
- **Ai:** người có thể đặt `recovery_public_key` cho một tài khoản. Hiện tại chỉ có chính chủ: lúc đăng ký (`auth.ts:90`) hoặc lúc đổi mã khôi phục, khi đã đăng nhập và mới xác thực (`auth.ts:208`). Một kẻ khác cũng có thể làm được điều này, nếu sau này có lỗi để hắn ghi vào DB hoặc gọi được route đổi mã.
- **Muốn gì:** một "cửa sau" đăng nhập khôi phục, không cần biết mã khôi phục.
- **Cách nào:** đặt khóa công khai là một điểm bậc nhỏ. Sau đó, với mọi challenge, gửi kèm một chữ ký dựng sẵn, và `crypto.subtle.verify` hiện tại vẫn có thể trả `true`.
- **Mức nghiêm trọng:** thấp. App chính thức luôn sinh khóa bằng libsodium từ seed thật (`docs/protocol.md:9`), nên không bao giờ ra điểm bậc nhỏ. Đây là lớp phòng thủ thứ hai: server không nên tin rằng client luôn gửi khóa "tử tế". **Chưa thử** trên Workers xem verify có thật sự trả `true` không. Đó là việc của test tấn công trong đề xuất 1.

Bài đọc nền nên tìm: "Taming the many EdDSAs" (Chalkias và cộng sự, 2020). Bài này so cách các thư viện khác nhau chấp nhận chữ ký Ed25519. Tuần này chưa mở bài, chỉ gợi ý.

## 6. Đề xuất đã ghi vào backlog

Cả hai đều vào **Cần chủ dự án duyệt**: một đụng đăng nhập, một đổi cả runtime.
1. **Từ chối khóa khôi phục Ed25519 bậc nhỏ:** kiểm khóa ở server khi lưu, và có test tấn công. Công: nhỏ.
2. **Nâng `compatibility_date`:** lên ít nhất 2027-01-12, sau khi đọc hết các cờ ở giữa (danh sách cờ ở mục 3). Lợi ích: có `verify` Ed25519 đúng chuẩn ở tầng nền tảng, và dùng được `redirect: "error"`. Công: vừa, vì phải chạy lại toàn bộ test và e2e.

Ghi chú thêm: mục "Nâng hono 5.0.1 lên 5.0.2" đã được làm qua #37 (hono 5.0.3).

## 7. Gợi ý bài học cho `docs/learning/` (chủ dự án tự viết)

- **Chặn SSRF bằng cách kiểm chuỗi thô trước `new URL`, và không đi theo chuyển hướng** (`src/worker/ai.ts:15-41,64`): một bài rất hợp để học. Phần "Thử phá" có thể dùng các dạng `0x7f.0.0.1`, `2130706433`, `%2e%2e`, và một URL hợp lệ trả 302 về `169.254.169.254`.
- **Không ghi đè dữ liệu của máy khác sau khi bị stale** (`46fbd05`, `5be65c3`): ghi tranh chấp giữa hai máy của cùng một người là một kiểu lỗi toàn vẹn, không phải lỗi mật mã.
- **Ed25519 và điểm bậc nhỏ** (mục 5): nên viết sau khi đề xuất 1 có test tấn công thật, để phần "Thử phá" dựa trên kết quả đã chạy chứ không phải trên lý thuyết.

## 8. Nghi prompt injection

Không gặp trường hợp nào.

## Ghi chú về độ tin cậy

- Ngày phát hành của hono và SimpleWebAuthn chỉ có ngày và tháng trên trang releases. Năm 2026 được suy ra từ thứ tự phiên bản và từ commit `c48cbdc` (17/12).
- Ngày 28/11 của bài giới thiệu `redirect: "error"` đến từ bài viết bên thứ ba. Còn tên cờ và ngày mặc định 2026-12-22 thì đã kiểm trên trang chính thức của Cloudflare.
- Nghiên cứu về app iOS (arXiv 2606.12212) và nghiên cứu router proxy LLM chỉ được đọc qua tóm tắt của công cụ tìm kiếm.
