# Seelennah

App chat mã hóa đầu cuối cho cặp đôi. Chủ dự án làm để **học security**: giải thích vì sao, đừng chỉ đưa code.

## Lệnh

- `npm test`: đơn vị + tấn công server. `npm run e2e`: toàn bộ hành trình. `npm run typecheck`.
- `npm run e2e:lap -- --project=chromium <tên file>`: chạy lặp 5 lần qua mạng chậm, để tìm test chập chờn.
- iPhone giả lập: `npm run iphone`, chỉ trên Mac có Xcode, không chạy trên GitHub. Xem ảnh theo `docs/tu-dong/iphone.md`.
- `npm run dev`: chạy tại http://localhost:4173.

## Bố cục

- `src/crypto`: mã hóa thuần, không đụng giao diện hay mạng. Đổi gì phải sửa `docs/protocol.md` trước.
- `src/worker`: API Hono, `InviteDO` (ghép cặp), `RoomDO` (phòng chat). `src/client`: React.

## Luật không được phá

- Tin nhắn, ảnh, tên, tọa độ, khóa, mã khôi phục, CV đầy đủ, câu trả lời hồ sơ, bản ứng tuyển, token AI, kết quả chấm tin không bao giờ tới server hay log ở dạng đọc được.
- Năm ngoại lệ. Hai cái đầu chỉ trong bộ nhớ, không ghi, không log:
  - `POST /api/ai` giữ nội dung và token tạm trên đường tới AI của người dùng. Có `run` thì giữ tới khi lượt xong (tối đa 4 phút) dù máy đã ngắt.
  - `POST /api/jobs/search` giữ chức danh, nơi và cờ từ xa tạm để lọc tin, và không gắn chúng với người dùng trong đệm.
  - Cái thứ ba (Tự động, chỉ khi người dùng bật) có ghi xuống D1, nhưng **chỉ dạng bản mã**: token AI, URL AI và hồ sơ gọn nằm trong `sealed`, mã hóa bằng khóa dẫn xuất từ Worker secret `JOBS_KEK`. Dạng đọc được chỉ có trong bộ nhớ lúc `PUT /api/jobs/auto` niêm phong và lúc báo thức chạy, không bao giờ ghi, không log, không chép vào lỗi (chỉ `err.name`; `last_error` là mã cố định). Kết quả chấm chỉ tồn tại thành hộp niêm phong bằng khóa công khai của người dùng, server không mở lại được. Xóa hết khi tắt hay xóa tài khoản.
  - Cái thứ tư (giữ hộ lượt AI, `AiRunDO`): kết quả đã xong được ghi xuống kho của Durable Object, **chỉ dạng hộp niêm phong** bằng khóa công khai của người dùng, tối đa một giờ. Yêu cầu, token và chữ đang viết dở không bao giờ xuống đĩa, kể cả để chạy lại.
  - Cái thứ năm (xem trước link, chỉ khi người gửi đã bật): `POST /api/link` và `/api/link/image` thấy link đầu tiên trong tin, chỉ trong bộ nhớ, không ghi, không log. Máy **người nhận** không bao giờ được gọi ra ngoài vì một tin nhắn.
- API mới mặc định phải đăng nhập (`requireUser`), và kiểm tra người gọi thuộc đúng cặp.
- Không `dangerouslySetInnerHTML`, không nới CSP, không thêm script bên thứ ba.
- Không tự viết thuật toán mã hóa.
- Mọi thứ phải chạy được trên gói Cloudflare miễn phí.
- Giao diện tiếng Việt, vừa iPhone 375–440 px.

## Cách làm

1. Nêu mối đe dọa: ai, muốn gì, làm cách nào.
2. Viết test tấn công, chạy để thấy nó **hỏng**.
3. Viết code chặn, chạy lại toàn bộ test.
4. Trước khi push: spec e2e mới hoặc vừa sửa phải xanh với `e2e:lap` (WebKit thì `--project=webkit`). Test đỏ thì tìm nguyên nhân, không bật `retries`.
   - Chờ điều app hiện ra rồi mới bấm hoặc đo; không đo ngay sau `goto`, không chờ bằng số giây.
   - Không tìm chuỗi ngắn trong dữ liệu ngẫu nhiên (khóa, chữ ký, bản mã): sẽ có lúc trùng.
   - Token giả phải có chữ `SEELENNAH-FAKE`, ví dụ `sk-test-SEELENNAH-FAKE-1234`, để gitleaks không báo nhầm.
   - Test chống treo máy dùng `expectFast` (`test/unit/fast.ts`), không tự đo bằng đồng hồ.
5. Nhánh nhỏ, PR nhỏ. Ghi bài học vào `docs/learning/`.
