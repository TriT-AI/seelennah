# Thiết kế: đăng nhập lại dễ hơn và khóa app

- Ngày: 2026-12-11
- Trạng thái: chờ duyệt

**[Chủ dự án]** là điều chủ dự án đã quyết. Phần còn lại là đề xuất, có thể đổi khi duyệt.

## 1. Mục đích

- Người đã có tài khoản vào lại đúng tài khoản cũ, không lỡ tạo tài khoản thứ hai. [Chủ dự án]
- iPhone mới chỉ cần Face ID là đọc được tin cũ. [Chủ dự án]
- Tắt hẳn app rồi mở lại thì phải quét Face ID hoặc nhập mật khẩu điện thoại; chỉ chuyển app thì không. [Chủ dự án, đổi ngày 2026-12-11]

### Không làm

- Ép cứng một Apple ID một tài khoản, hay đăng nhập bằng Apple/Google/Microsoft.
- Mật khẩu riêng cho app, nhiều thiết bị cùng lúc.
- Bảo đảm Face ID mở được tin trên mọi máy Windows.

### Coi là thất bại nếu

- Khóa do passkey tạo ra lọt lên server hoặc vào log.
- Vượt được màn khóa bằng passkey của tài khoản khác.
- Người dùng mất tin đang soạn hoặc lời mời đang gửi chỉ vì app bị khóa.

## 2. Các cách đã cân nhắc

| Việc | Các cách | Chọn |
|---|---|---|
| Tránh trùng tài khoản | Thử passkey cũ trước khi tạo; hoặc đăng nhập Apple/Google | **Thử passkey cũ.** Miễn phí, không lộ danh tính [Chủ dự án] |
| Mở tin bằng Face ID | PRF; cất mã khôi phục trên server; lưu mã như mật khẩu iCloud | **PRF.** Cách hai phá mã hóa đầu cuối, cách ba vẫn phải điền [Chủ dự án] |
| Khóa app | A: màn khóa; B: mã hóa dữ liệu trên máy bằng PRF | **A.** B làm lời nhớ chỉ còn hiện câu chung chung [Chủ dự án] |

## 3. Mối đe dọa

| Ai | Làm gì | Kết quả |
|---|---|---|
| Server tò mò | Đọc kết quả PRF kèm trong câu trả lời đăng nhập | Chặn: máy xóa phần này trước khi gửi |
| Server gian | Trả khóa bọc giả hoặc cũ | Không mở được, app quay về hỏi mã khôi phục |
| Người cầm máy đang mở, app đã tắt hẳn | Mở app, tải lại trang | Chặn bằng màn khóa |
| **Người cầm máy đang mở, app còn chạy nền** | Chuyển sang app | **Đọc được hết. Đã chấp nhận để đỡ phiền** [Chủ dự án] |
| Người đó, có passkey Seelennah trên máy mình | Chọn "dùng thiết bị khác", quét QR để qua màn khóa | Chặn: chỉ nhận passkey của đúng tài khoản, và phải có xác minh người dùng |
| Kẻ lấy được phiên đăng nhập | Ghi đè khóa bọc | Chặn: phải vừa xác nhận Face ID |
| **Người chiếm được iCloud và passkey** | Đăng nhập | **Đọc được hết. Đã chấp nhận** [Chủ dự án] |
| **Người rút được dữ liệu từ máy** | Đọc bộ nhớ | **Không chặn. Giới hạn của cách A** [Chủ dự án] |

## 4. PR 1: màn hình đăng nhập

> Phần "Tạo tài khoản mới" đã được thay bằng `2026-12-11-passkey-signup-design.md`.

```
          Seelennah
 [   Đăng nhập bằng Face ID   ]
 [     Dùng mã khôi phục      ]
       Tạo tài khoản mới
```

- Bấm "Tạo tài khoản mới": hiện "Kiểm tra bạn đã có tài khoản chưa…" rồi thử passkey.
  - Có: đăng nhập luôn vào tài khoản cũ.
  - Hủy, không có, hoặc tài khoản đã bị xóa: sang màn nhập tên để tạo mới. Trình duyệt không cho biết là "hủy" hay "không có".
  - Mất mạng hoặc bị giới hạn tần suất: báo lỗi, không sang màn tạo mới.
- Màn tạo tài khoản vẫn giữ cảnh báo khi máy đang có khóa của tài khoản khác.
- iPhone chưa cài app: thêm một dòng "Đã có tài khoản? Cài app xong, đăng nhập bằng Face ID."

## 5. PR 2: Face ID mở được tin nhắn

### Cách hoạt động

`backupKey` là khóa mở bản sao, hiện chỉ suy ra được từ mã khôi phục. Ta cất thêm một bản `backupKey` đã khóa bằng passkey.

- Đầu vào PRF: chuỗi cố định `seelennah/prf/v1`.
- `wrapKey` = HKDF-SHA256(kết quả PRF, info `seelennah/passkey-wrap/v1`), 32 byte.
- `wrappedKey` = XChaCha20-Poly1305(`backupKey`) bằng `wrapKey`, AAD là JSON `["seelennah/passkey-wrap/v1", userId, credentialId]`. Đúng 72 byte, tức 96 ký tự base64url.
- Server chỉ giữ `wrappedKey`. Sửa `docs/protocol.md` trước khi viết code.
- Máy luôn tự đặt đầu vào PRF, không lấy từ server, và xóa `clientExtensionResults.prf` trước khi gửi.

### Server

- Migration mới: `ALTER TABLE passkeys ADD COLUMN wrapped_key TEXT`. Xóa passkey thì khóa bọc mất theo.
- `deploy` hiện đưa code lên trước rồi mới sửa database. Phải đảo lại, nếu không code mới sẽ lỗi vì chưa có cột.
- `POST /auth/login/verify` trả thêm `wrappedKey` của passkey vừa dùng.
- `GET /me` trả thêm `passkeys: [{ id, hasKey }]`.
- `PUT /passkeys/key` nhận `{ id, wrappedKey, version }`. Cần `requireUser`, `requireRecent`, passkey thuộc người gọi, và `version` khớp `backup_version`; lệch thì trả `stale`.
- `PUT /recovery` xóa mọi khóa bọc của người đó trong cùng một batch, vì `backupKey` đã đổi.

### Người dùng thấy gì

- **Bật:** ngay sau "Tôi đã lưu mã" có màn "Bật Face ID cho máy mới", kèm câu nói rõ ai vào được iCloud và passkey sẽ đọc được tin. Bỏ qua được.
- Người dùng cũ, hoặc vừa đổi mã hay đặt lại Face ID: lời nhắc bỏ qua được, và một nút trong Cài đặt.
- **Máy mới:** Face ID → vào thẳng phòng chat.
- Không có PRF hoặc khóa bọc không mở được: về màn nhập mã như hiện nay. Màn này có thêm nút "Mở bằng Face ID" khi tài khoản đã bật.
- Máy đang giữ khóa của tài khoản khác: không tự ghi đè, vẫn qua màn có cảnh báo.
- Sửa câu chữ ở nút Đăng xuất: đã bật thì lần sau chỉ cần Face ID.
- Bật xong phải đăng ký lại thông báo, vì xác nhận Face ID tạo phiên mới và xóa đăng ký cũ.

Passkey mới tạo phải xin sẵn PRF, vì một số máy chỉ bật được lúc tạo.

## 6. PR 3: màn khóa

### Khi nào khóa

- Mở app từ đầu hoặc tải lại trang. Chuyển sang app khác hay tắt màn hình thì không khóa [Chủ dự án]. Cách khác đã cân nhắc: khóa ngay khi ẩn (quá phiền), khóa sau vài phút.
- Không ghi trạng thái mở khóa ra đĩa. iOS tự tắt app chạy nền thì cũng phải quét lại.
- Chỉ màn có nội dung riêng mới cần khóa, gồm cả màn hiện mã khôi phục. Màn chào và màn nhập mã thì không.
- Vừa đăng nhập, tạo tài khoản hay nhập đúng mã thì không hỏi lại.
- Hộp thoại Face ID có thể làm app bị coi là ẩn. Ẩn trong lúc đó thì màn khóa không tự hỏi lại, để không lặp mãi.

### Mở khóa

```
          Seelennah đang khóa
 [      Mở bằng Face ID      ]
       Dùng mã khôi phục
```

- Tự hiện Face ID một lần; trình duyệt chặn thì người dùng bấm nút. Điện thoại tự cho nhập mật khẩu máy.
- Gọi passkey ngay trên máy với `userVerification: "required"`, chỉ nhận các id trong `/me`. Kiểm lại id trả về và cờ xác minh người dùng (UV).
- Không gọi server, vì đăng nhập lại sẽ tạo phiên mới và xóa đăng ký thông báo.
- Mã khôi phục được kiểm ngay trên máy bằng cách so `backupKey`. Cách này dành cho máy không có passkey.
- Mất cả passkey lẫn mã thì không qua được màn khóa. Không có cửa sau.

### Trong lúc khóa

- Nội dung bị ẩn và không thao tác được, nhưng giữ nguyên trạng thái. Tắt hẳn màn hình sẽ làm mất tin đang soạn và hỏng việc ghép cặp, vì gửi lời mời phải rời app.
- Ngắt WebSocket, không báo đã nhận tin, không gửi vị trí. Nhờ vậy người dùng vẫn nhận thông báo.
- "Đang dùng app" giờ nghĩa là app đang hiện **và** đã mở khóa. Gom vào một chỗ, thay cho các chỗ tự kiểm tra `visibilityState` trong `room.ts` và `Chat.tsx`.
- Che ngay khi nhận sự kiện ẩn, không chờ React. Vẫn không bảo đảm kịp ảnh thu nhỏ của iOS.

## 7. Kiểm thử

Viết test tấn công trước và thấy nó hỏng, như quy trình của dự án.

- **Mã hóa:** sai PRF, sai người dùng, sai passkey, dữ liệu bị sửa đều không mở được.
- **Server:** chưa đăng nhập, phiên cũ, passkey của người khác, phiên bản cũ đều không ghi được khóa bọc; đổi mã thì khóa bọc bị xóa; chỉ xác nhận passkey đúng mới nhận được khóa bọc.
- **Máy:** kết quả PRF không có trong dữ liệu gửi đi; màn khóa từ chối passkey lạ và passkey thiếu UV; lúc khóa thì không kết nối và không gửi vị trí.
- **E2E:** máy ảo có PRF; xóa cookie và IndexedDB để giả máy mới, rồi đọc tin cũ chỉ bằng Face ID. Tải lại thì phải mở khóa. Ẩn rồi hiện thì không hỏi, và vẫn còn tin đang soạn. "Tạo tài khoản mới" khi có passkey thì vào tài khoản cũ.
- **iPhone thật, trước khi merge PR 2 và 3:** PRF trong app trên màn hình chính; tự hiện Face ID; nhập mật khẩu máy; xin quyền camera, vị trí, thông báo có làm app khóa nhầm không; ảnh thu nhỏ khi chuyển app.

Mỗi PR kèm một bài học trong `docs/learning/`. Cập nhật mục 6 của bản thiết kế gốc khi PR 2 xong.

## 8. Để người làm tự quyết

Tên hàm và file, câu chữ phụ, kiểu dáng màn khóa theo giao diện sẵn có.
