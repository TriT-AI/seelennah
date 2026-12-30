# Tin thoại trong chat

Chủ dự án duyệt ngày 2026-12-27: **chạm để ghi, chạm để dừng, nghe lại rồi gửi**. Không chọn "giữ để ghi" vì nhả tay là gửi, không nghe lại được, và bảng hỏi quyền micro cắt ngang cú giữ.

## Người dùng thấy gì

- Ô soạn trống thì chỗ nút Gửi là 🎤. Gõ chữ thì thành Gửi, cùng chỗ, ô nhập không nhảy.
- Chạm 🎤: thanh ghi gồm ✕ (bỏ), đồng hồ, sóng theo tiếng nói, ■ (dừng). Tối đa 2 phút, hết giờ thì tự dừng.
- Dừng xong: ✕ (bỏ), ▶ nghe lại, Gửi. Gửi hỏng thì bản ghi còn nguyên để gửi lại.
- Bong bóng: ▶, vạch chạy, độ dài. Mỗi lúc một tin phát. Trả lời, thả tim, thu hồi như mọi tin.
- Vừa gửi chữ xong mà ngón tay chạm lần nữa vào chỗ cũ thì **không** bắt đầu ghi.
- Máy không ghi được AAC thì không có 🎤, vẫn nghe được.

Không làm: chép lời, dấu "đã nghe", tốc độ 2x, tua, tải về.

## Mối đe dọa

| Ai | Làm gì | Chặn bằng |
|---|---|---|
| Chính app | Micro còn mở khi người dùng tưởng đã tắt: rời chat, ẩn app, bấm bỏ **trong lúc iPhone còn đang hỏi quyền** | Mọi đường ra đều dừng track; quyền tới sau khi đã bỏ thì tắt ngay |
| Server | Tráo bản ghi của người này vào tin người kia, hay đưa ảnh vào chỗ tin thoại | AAD có người gửi và loại `voice` riêng |
| Người cầm máy | Máy khóa mà loa vẫn đọc tin | Ẩn hay khóa app là dừng phát |
| Máy kia bị sửa | Đưa tệp lạ cho trình phát (danh sách phát HLS trỏ ra ngoài để lấy IP), độ dài bịa | Chỉ nhận MP4 (`ftyp`), `s` từ 1 đến 120, CSP `media-src 'self' blob:` |
| Máy kia bị sửa | Trỏ tin của họ vào mã bản ghi của **bạn**, để giọng bạn hiện như họ nói | Bộ nhớ đệm khóa theo cả người gửi, nên phải qua AAD |
| Trang bị chèn mã | Bật micro | CSP như cũ; `Permissions-Policy` chỉ mở micro cho chính app, iPhone vẫn hỏi và hiện chấm cam |

Còn lại: server đoán được độ dài (khối 16 KB, khoảng 4 giây) và phân biệt được với ảnh bằng cỡ. Người ấy ghi lại được bằng máy khác.

## Cách làm

Dùng lại đường của ảnh, server không đổi: cùng API, cùng hạn mức 60 tệp mỗi ngày.

- Định dạng: `audio/mp4;codecs=mp4a.40.2` (AAC), 32 kbps, một kênh. Chromium ghi WebM thì iPhone không phát được, còn MP4 Opus thì Safari từ chối. 2 phút khoảng 480 KB, dưới trần 688.000 byte. Máy ghi ở tốc độ cao hơn thì rút ngắn thời gian tối đa.
- `src/chat/media.ts`: `Voice = {id, s}`, `parseVoice`, `isMp4`, `clock`.
- `src/crypto/message.ts`: `sealFile`/`openFile` nhận loại `photo` hoặc `voice`.
- `src/client/recorder.ts`: lớp `Recorder`, giữ micro; không biết gì về React hay phòng chat.
- `src/client/screens/ChatVoice.tsx`: thanh ghi, trình phát, bong bóng.

## Kiểm

Đơn vị (khuôn, AAD, đệm, micro tắt ở mọi đường), e2e hai máy với micro giả, iPhone giả lập (ghi thật bằng AAC của iOS, máy kia nghe được và ngược lại).
