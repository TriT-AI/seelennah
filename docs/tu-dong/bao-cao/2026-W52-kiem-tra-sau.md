# Kiểm tra sâu 2026-W52 (26/12/2026)

Tuần 52, 52 chia 4 dư 0, nên vùng tuần này là **`src/crypto` và `docs/protocol.md`**. Câu hỏi chính: code có làm đúng như protocol mô tả không, nonce có lặp không, khóa có bị giữ lâu hơn cần không, lỗi giải mã có bị nuốt không.

**Kết quả ngắn:** không tìm thấy lỗ hổng. Thêm 7 test tấn công (đều xanh) cho những đường trước đây chưa có test. Không đổi code trong `src/crypto`, nên không phải sửa `docs/protocol.md`.

## 1. Bản đồ vùng

| File | Làm gì | Dữ liệu nhạy cảm đi qua | Ai gọi |
|---|---|---|---|
| `encoding.ts` | base64url, UTF-8, HKDF, SHA-256, số ngẫu nhiên | mọi khóa | mọi file dưới đây |
| `aead.ts` | XChaCha20-Poly1305, nonce ngẫu nhiên 24 byte | mọi bản rõ phía máy | `message`, `backup`, `wrap`, `jobs` |
| `pairing.ts` | ghép cặp: cam kết, MAC BLAKE2b có khóa `s`, X25519, dẫn xuất `K` và emoji | `s`, khóa tạm, `K` | `src/client/screens/Pair.tsx` |
| `message.ts` | hộp tin, vị trí, tên, chuỗi học, ảnh (AAD = phòng, người gửi, id, loại) | tin, ảnh, tọa độ, tên | `src/client/room.ts`, `notice.ts` |
| `recovery.ts` | mã khôi phục 20 byte, `backupKey`, khóa ký Ed25519, chữ ký khôi phục | mã khôi phục | `src/client/account.ts` |
| `backup.ts` | bản sao khóa phòng và `jobKey` | mọi khóa phòng | `account.ts` |
| `wrap.ts` | bọc `backupKey` bằng PRF của passkey | `backupKey` | `account.ts` |
| `jobs.ts` | ô Tìm việc (tên ô băm bằng HKDF) | CV, câu trả lời, bản soạn | `src/client/jobs.ts` |
| `autoBox.ts` | chạy TRONG Worker: `sealed` của Tự động (AES-GCM, khóa từ `JOBS_KEK`), hộp ECIES cho "Việc mới" và lượt AI | token AI, hồ sơ gọn, kết quả chấm | `src/worker` |
| `jobsInbox.ts` | phía máy mở hộp ECIES | kết quả chấm, chữ AI | `src/client` |

Đối chiếu với `docs/protocol.md`: các mục Mã khôi phục, Bản sao khóa, Passkey, Ghép cặp (transcript, salt, info, cách chia emoji), Tin nhắn (AAD, đệm 256 byte), Ảnh (đệm 16 KB, AAD loại `photo`), Ô Tìm việc (AAD, đệm 1 KB), Tự động (HKDF info, AAD, đệm 8.192, salt ECIES) đều **khớp từng dòng** với code.

## 2. Mối đe dọa

| # | Ai / muốn gì / cách nào | Trạng thái | Test |
|---|---|---|---|
| 1 | Server muốn đọc tin: tráo hộp sang phòng, người gửi, id, loại khác | đã chặn | `message.test.ts` ("server đổi %s") |
| 2 | Server muốn đưa ảnh ra như tin (hay ngược lại) vì cả hai dùng cùng `K` và cùng `id` | **mới có test**, đã chặn (loại nằm trong AAD) | `message.test.ts` (2 test mới) |
| 3 | Server muốn gán ảnh của người kia vào tin của mình (hay ngược lại) | **mới có test**, đã chặn (AAD có người gửi) | `message.test.ts` |
| 4 | Kẻ thấy mã QR (người đứng sau, ảnh chụp màn hình) muốn biết `K` mà không cần đứng giữa: gửi khóa bậc thấp để X25519 ra toàn 0, khi đó `K` chỉ còn phụ thuộc `s` | **mới có test** cho cả 7 điểm bậc thấp (trước chỉ có điểm 0) và cả hai chiều (B gửi cho A, A đã sửa app gửi cho B). Đã chặn: `crypto_scalarmult` của libsodium ném khi kết quả toàn 0 | `pairing.test.ts` (2 test mới) |
| 5 | Server muốn dùng lại bước 2 hay 3 của một lời mời cho lời mời khác | **mới có test**, đã chặn (`id` nằm trong cả hai MAC) | `pairing.test.ts` |
| 6 | Server không có `s` muốn tráo khóa A hay B; kẻ có `s` muốn đổi khóa sau khi đã cam kết | đã chặn | `pairing.test.ts` (có từ trước) |
| 7 | Kẻ thấy một chữ ký khôi phục (log proxy) muốn dùng nó cho challenge khác, hay cho tài khoản khác | **mới có test**, đã chặn | `recovery.test.ts` (2 test mới) |
| 8 | Server tráo `wrappedKey` sang người khác hay passkey khác | đã chặn | `wrap.test.ts` |
| 9 | Server tráo ô Tìm việc giữa người hay giữa ô | đã chặn | `jobs.test.ts` |
| 10 | Kẻ chỉ có quyền ghi D1 đổi `box_public_key` hay tráo `sealed` | đã chặn | `auto-box.test.ts`, test worker |
| 11 | Server đưa lại bản cũ hợp lệ (phát lại) của ô, `streak`, `loc`, bản sao | còn hở, **đã biết**: AEAD không có tính mới. Ô có kiểm `version` trong một phiên (`src/client/jobs.ts:145`), `loc` và `streak` kiểm `t`, phần còn lại ghi ở "Giới hạn đã biết" | không áp dụng |
| 12 | Lặp nonce | không thấy: XChaCha dùng nonce ngẫu nhiên 24 byte; AES-GCM ngẫu nhiên 12 byte nhưng khóa riêng cho từng (người, phiên bản KEK) và chỉ niêm phong khi `PUT`; hộp ECIES dùng khóa tạm mới mỗi hộp | không áp dụng |
| 13 | Lỗi giải mã bị nuốt | có chủ đích: tin hỏng vẫn hiện là "bị sửa" (`room.ts:400`), blob hỏng bị bỏ qua (`room.ts:418`, comment ghi rõ), ô hỏng vào `unreadable`, `openAuto` thay lỗi JSON bằng mã cố định để không chép token vào lỗi | có từ trước |

## 3. Những thứ trông như lỗi nhưng không phải

- **A bị khóa vào khóa bậc thấp dù chưa lộ khóa.** `revealInvite` ghi `invite.revealedTo` trước khi tính X25519 (`src/crypto/pairing.ts:96`), nên nếu `derive` ném vì khóa bậc thấp thì B thật cũng bị từ chối sau đó. Test thử đã đỏ. Nhưng kẻ làm được việc này phải có `s`, và kẻ có `s` đã chặn được ghép cặp bằng một khóa bình thường. Hơn nữa `Pair.tsx:91` hủy lời mời ngay khi `revealInvite` ném. Không thêm quyền gì cho kẻ tấn công, nên không sửa và không ghi backlog.
- **`fromBase64Url` nhận cách viết không chuẩn** (2 bit thừa ở ký tự cuối của 32 byte không bị bắt là 0). Hai chỗ so chuỗi base64 (`pairing.ts:95`, `src/client/jobs.ts:267`) đều hỏng theo hướng an toàn: server viết lại chuỗi thì chỉ làm báo "bị tráo" hay ghi lại, tức là server tự chặn chính nó. Server vốn đã chặn được mọi thứ. Không sửa.
- **Khóa tạm của lời mời** còn trong state React của `Pair.tsx` tới khi rời màn. Đó là khóa dùng một lần, `K` đã dẫn xuất xong và cũng nằm trên máy, nên giữ lâu hơn không lộ thêm gì.

## 4. Kiểm chứng

- `npm run typecheck`: đạt.
- `npm test`: 112 file, 2827 test đạt (thêm 7 test, đều xanh ngay; đây là test khẳng định phòng thủ đang có).
- `npm run e2e`: Chromium 155 đạt (phải chạy `npx playwright install chromium` trước). WebKit không chạy được trên cloud vì không có trình duyệt (126 test không chạy), như các lần trước.

## 5. Chưa kịp xem

- Phía worker dùng các hàm này: kiểm chữ ký khôi phục (`src/worker/auth.ts`), challenge một lần. Đã có mục Ed25519 bậc nhỏ trong backlog, phần Cần chủ dự án duyệt.
- Đo bằng mutation: tắt từng phần AAD trong code rồi xem test nào đỏ. Làm sẽ cho biết test nào thật sự bảo vệ điều nó nói.
- Thứ tự gộp bản sao trong `account.ts` khi server đưa bản sao cũ (phát lại giữa hai phiên).
