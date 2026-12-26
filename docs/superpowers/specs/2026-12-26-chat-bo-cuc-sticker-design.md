# Chat: dọn vị trí nút và sticker động

Ngày: 2026-12-26. Trạng thái: **đã duyệt**. Hai PR: PR 1 dọn vị trí, PR 2 sticker động.

## Vì sao

Người dùng thật nói hai điều: icon ở vị trí không chuẩn nên khó dùng, và chat thiếu thứ các app khác đều có, như gõ "vui" là hiện emoji động để gửi (Zalo).

Chạy thử trên iPhone giả lập (iOS 27.3, hai máy ghép cặp thật) xác nhận cả hai:

| Thấy gì | Vì sao khó dùng |
|---|---|
| 💗 nằm ở chỗ quen của nút "+", từ lần thứ hai chạm là gửi ngay | Lượt thử ra hai tin "Nhớ bạn quá" liền nhau, không rút lại được |
| Chân mèo ở góc trên bên trái | Chỗ quen của nút Quay lại, và hình không nói nó làm gì |
| Tab Chat là hình trái tim, ngay dưới 💗 | Hai trái tim, hai nghĩa |
| Nút ảnh biến mất khi bắt đầu gõ | Ô nhập nhảy từ 204 lên 262 pt |
| Mẹo "Nhấn giữ 💗 để đổi câu" nằm lì tới khi bấm "Đã hiểu" | Chiếm chỗ cả lúc đang gõ |
| Chạm tên người ấy thì mở phần khoảng cách | Người dùng không định bật vị trí |
| Cài đặt trông như bộ lọc | Phải đoán |
| Gõ "vui" không có gợi ý; một emoji hiện bé như chữ | Thiếu so với Zalo |

## Mục tiêu

- Người quen Zalo hay Messenger tìm được ảnh, sticker, cài đặt mà không phải thử từng nút.
- Không có nút nào chạm nhầm là gửi đi thứ không rút lại được.
- Gõ "vui", "buồn", "haha", "sad" thì hiện sticker động, một chạm là gửi.
- Server không biết thêm gì so với hôm nay.

**Không làm ở đây:** GIF từ máy, tìm GIF, thả tim, trả lời, thu hồi tin, "đã xem", "đang gõ", câu hỏi mỗi ngày. Chúng thuộc các PR sau.

**Coi là hỏng dù chạy được:**

- Gợi ý sai tâm trạng, như "không vui" ra mặt cười.
- Gợi ý chen vào làm bàn phím đóng hay ô nhập nhảy.
- Server đoán được cảm xúc qua file được tải.

## PR 1: dọn vị trí

```
 (T)··(B)  Bình                     ⚙
           2,3 km
 ─────────────────────────────────────
 ...tin nhắn...
 ─────────────────────────────────────
 Sắp gửi “Nhớ bạn quá 💗”      Hoàn tác    ← chỉ hiện 4 giây
 (+)  [ Nhắn gì đó…              ]  (↑)
 ─────────────────────────────────────
  💬 Chat        🎓 Học        💼 Việc

 Bảng "+":
   🖼  Ảnh
   💗  Lời nhớ: Nhớ bạn quá          Đổi
   🐾  Quậy máy Bình
```

### Header

- Bỏ nút chân mèo. Hai vòng tròn sang trái, tên và khoảng cách xếp hai dòng bên cạnh. Giữ cả hai vòng vì chúng cho thấy gần hay xa, và là chỗ 💗 bay qua.
- Chỉ nhãn khoảng cách bấm được, không còn cả vùng giữa. Vùng chạm vẫn cao ít nhất 44 pt.
- Tên dài thì cắt bằng "…", không đẩy nhãn khoảng cách ra ngoài ở 375 pt.
- Cài đặt dùng hình bánh răng. Tab Chat dùng bong bóng thoại.

### Ô soạn và bảng "+"

- Ô soạn có đúng hai nút: "+" và Gửi. Bắt đầu gõ thì không nút nào biến mất.
- "+" mở bảng trượt có sẵn (`Sheet`) với ba dòng có chữ: Ảnh, Lời nhớ, Quậy. Chữ đang soạn vẫn còn khi đóng bảng.
- **Lời nhớ** ghi sẵn câu sẽ gửi. Chưa chọn câu thì mở bảng chọn như hiện nay. Nút "Đổi" thay cho nhấn giữ, nên **bỏ luôn** cử chỉ nhấn giữ và dòng mẹo. Cài đặt vẫn có dòng Lời nhớ.

**Cái giá:** gửi lời nhớ tốn thêm một chạm ("+" rồi "Lời nhớ"). Đổi lại, không còn gửi nhầm.

### Hoàn tác lời nhớ

Bấm Lời nhớ thì máy **giữ tin lại 4 giây rồi mới gửi**, kèm nút Hoàn tác.

- Bấm Hoàn tác: chưa có gì rời máy, server không hề biết.
- Trong 4 giây mà app bị ẩn, bị khóa, chuyển sang tab khác, hoặc người dùng gửi tin khác: gửi lời nhớ ngay, trước tin kia. Không được làm mất tin.
- Đang chờ thì dòng Lời nhớ trong bảng "+" bị khóa, thay cho cách chặn bấm liền tay 3 giây hiện nay.

### Emoji to

Tin chỉ gồm 1 đến 3 emoji thì hiện to, không có bong bóng. Tin có chữ, số, link hay thẻ thì như cũ.

## PR 2: sticker động

```
 [😄] [🥳] [💃] [🤣]            ← hiện khi gõ "vui", đang chuyển động
 (+)  [ hôm nay vui quá       ☺ ]  (↑)
```

### Người dùng thấy gì

- Gõ một từ có trong bảng thì hiện dải tối đa 5 sticker trên ô soạn. Chạm là gửi ngay. Bàn phím vẫn mở.
- Kéo dài cho vui vẫn khớp: "hahaha", "kkkk", "vuiiii" (thêm lúc làm PR 2).
- Ô soạn chỉ có đúng từ khóa đó thì gửi xong xóa chữ. Có chữ khác thì giữ nguyên để người dùng gửi tiếp.
- Gửi xong dải ẩn đi, tới khi chữ trong ô thay đổi.
- Nút ☺ trong ô soạn mở bảng đủ 27 sticker, dạng hình đứng yên.
- Cài đặt có công tắc "Gợi ý sticker", mặc định bật, chỉ lưu trên máy. Tắt thì vẫn gửi được qua ☺ và vẫn xem được sticker nhận về.
- Đang có thẻ xem trước link thì ưu tiên thẻ đó, không chồng hai dải.
- iPhone bật Giảm chuyển động: mọi sticker đứng yên.

### Sticker là gì trong tin nhắn

**Một tin chỉ gồm đúng một emoji có trong bảng.** Máy nhận tự vẽ thành hình động, như Telegram.

- Không thêm trường vào giao thức. Máy chạy app cũ thấy emoji thường.
- Emoji gõ từ bàn phím iPhone cũng tự thành sticker.
- Hộp mã hóa có cùng độ dài với tin ngắn, nên server không phân biệt được.
- Màn hình khóa vẫn chỉ hiện "Bạn có tin nhắn mới".

### Khớp từ khóa

| Gõ | Gợi ý |
|---|---|
| vui, vui vẻ, vui ve, happy, yay | 😄 🥳 💃 🤣 |
| haha, hihi, hehe, kkk, cười, cuoi, lol | 😂 🤣 😄 |
| buồn, buon, sad, hic, huhu | 😢 😭 🥺 |
| khóc, khoc, cry | 😭 😢 |
| nhớ, nho em, nho anh, miss | 🥺 🥰 😘 |
| yêu, yeu, iu, thương, love | 🥰 ❤️ 😘 🤗 |
| hôn, moa, kiss | 😘 ❤️ |
| ôm, hug | 🤗 🥰 |
| giận, dỗi, tức, bực, angry | 😡 😤 |
| ngủ, ngủ ngon, ngu ngon, buồn ngủ, buon ngu, g9, sleepy | 😴 🥱 |
| mệt, met, tired | 🥱 😴 |
| đói, ngon, hungry | 😋 |
| sốc, sợ, trời ơi, troi oi, omg | 😱 |
| ngại, ngượng, shy | 😳 |
| ok, oke, okie | 👍 |
| cảm ơn, cám ơn, cam on, thanks | 🙏 🥰 |
| xin lỗi, xin loi, sorry | 🙏 🥺 |
| chúc mừng, chuc mung, congrats | 🎉 🥳 |
| cố lên, co len, fighting | 💪 🔥 |
| sinh nhật, sinh nhat, birthday | 🎂 🎉 🥳 |
| chào, hello, hi, bye, tạm biệt, tam biet | 👋 |
| đỉnh, xịn, ngầu, cool | 😎 🔥 |

Luật khớp:

1. **Khớp nguyên từ**, không phân biệt hoa thường. "vuitton" không khớp "vui".
2. **Không tự bỏ dấu.** Trong tiếng Việt, bỏ dấu là đổi nghĩa: "ngu" không phải "ngủ", "hơn" không phải "hôn", "nhỏ" không phải "nhớ". Dạng không dấu chỉ khớp khi có ghi trong bảng, và chỉ ghi những từ ít nhầm.
3. **Cụm dài thắng từ ngắn.** "buồn ngủ" ra 😴, không ra 😢.
4. **Có từ phủ định đứng ngay trước thì không gợi ý:** không, ko, k, hông, chẳng, chả, đừng, chưa, hết, not, don't, và dạng không dấu của chúng.
5. Chỉ xét 6 từ cuối. Có nhiều từ khớp thì từ gõ sau cùng đứng trước.

### Gói hình

- 27 hình từ [Noto Emoji Animation](https://googlefonts.github.io/noto-emoji-animation/) của Google, giấy phép CC BY 4.0. Phải ghi nguồn và ghi là đã chỉnh sửa: một dòng trong phần Quyền riêng tư ở Cài đặt, và trong repo.
- Script `scripts/make-stickers.py` tải, thu về 160 px, bớt khung hình, rồi gộp thành **một file** theo đúng dạng gói giọng đọc đang dùng (`unpackAudio`). File gói nằm trong repo, nên build không gọi Google.
- Đo thử 26 hình (chưa có 💃): **1,9 MB**, nhìn vẫn rõ. Trần cho cả gói là 2,5 MB, có test giữ.
- Mỗi hình kèm một khung đứng yên, dùng cho bảng ☺, tin cũ và chế độ Giảm chuyển động.
- Hình đưa vào thẻ `<img>` bằng `data:`, đã được CSP cho phép. Không nới CSP.
- Gói chưa tải xong hoặc tải hỏng: hiện emoji to như ở PR 1. Tin không bao giờ bị trống.

## Mối đe dọa

| Ai | Muốn gì | Cách nào | Chặn |
|---|---|---|---|
| Người giữ server | Biết tâm trạng hai người | Xem file nào được tải: gõ "buồn" mới tải `buon.webp` là lộ, dù tin đã mã hóa | Một file cho cả bộ, tải khi mở màn chat, dù có dùng sticker hay không |
| Người giữ server | Đếm lần gửi sticker | Nhìn độ dài hộp hoặc loại tin | Sticker là tin chữ thường, cùng độ dài hộp với tin ngắn |
| Google | Biết ai dùng app, gõ gì | App gọi máy chủ Google | Không gọi. Hình nằm trong app, CSP vốn chặn |
| Người cầm máy đang mở khóa | Xem hay dùng cảm xúc nào | Đọc danh sách "vừa dùng" lưu trên máy | Không lưu danh sách đó, không ghi từ khóa hay sticker đã gửi ra `localStorage` |
| Máy người ấy bị sửa | Làm treo máy này | Gửi hàng trăm sticker | Chỉ 5 sticker mới nhất chuyển động, còn lại đứng yên |
| Máy người ấy bị sửa | Chèn nội dung lạ | Gửi chữ giả làm mã sticker | Chỉ nhận đúng emoji có trong bảng; không dựng đường dẫn hay HTML từ tin |

Phần còn lộ, giống hôm nay: server biết giờ gửi và số tin. Server cũng biết máy đã tải gói sticker, nhưng máy nào mở chat cũng tải nên không nói lên điều gì.

## Kiểm tra

Theo cách làm của dự án: viết test tấn công, chạy để thấy nó đỏ, rồi mới viết phần chặn.

**PR 1**

- Bấm Lời nhớ rồi Hoàn tác: không có khung tin nào rời máy, người ấy không nhận gì.
- Bấm Lời nhớ rồi ẩn app ngay: tin vẫn tới, đúng một lần.
- Bấm Lời nhớ rồi gửi tin khác ngay: lời nhớ tới trước.
- Chạm tên người ấy: không mở phần khoảng cách.
- Bắt đầu gõ: vị trí và bề rộng ô nhập không đổi.
- Ở 375 và 440 pt: mọi nút ít nhất 44 pt, tên dài không đè nhãn khoảng cách.

**PR 2**

- Ghi lại mọi yêu cầu mạng: sau khi gói đã tải, gõ hết từ khóa, mở ☺, gửi và nhận đủ 27 sticker không sinh yêu cầu tải nào.
- Hộp của mọi sticker dài bằng hộp của tin "ừ".
- Sau khi gõ và gửi, `localStorage` không có từ khóa hay sticker nào.
- 200 sticker liền nhau: không quá 5 hình chuyển động.
- "không vui", "ngu", "hơn", "nhỏ", "vuitton": không gợi ý. "buồn ngủ": 😴.
- Chặn file gói: tin vẫn hiện emoji to.
- Chạm gợi ý khi đang gõ: bàn phím không đóng.

**Cả hai:** `npm test`, `npm run e2e`, `npm run typecheck`, `npm run iphone`. Test cũ bấm nút "Gửi lời nhớ", nhấn giữ 💗, "Gửi ảnh", "Quậy máy" phải đi theo đường mới.

**Phải xem trên iPhone thật:** 5 hình động cùng lúc có mượt không, gõ Telex có làm dải nhấp nháy không.

## Các hướng đã cân nhắc

| Quyết định | Chọn | Không chọn, vì sao |
|---|---|---|
| Hình động | Bộ Noto thu nhỏ, có sẵn trong app (chủ dự án duyệt) | Emoji iOS lắc bằng CSS: 0 KB nhưng nhìn không sống động. GIPHY: từ khóa qua server ở dạng đọc được, key miễn phí 100 lượt mỗi giờ |
| Cách ghi sticker trong tin | Chỉ là một emoji | Trường `sticker: {id}`: phải đổi giao thức, thêm một chỗ kiểm dữ liệu lạ, mà chưa được lợi gì. Khi nào có hình không phải emoji thì mới cần |
| Hoàn tác lời nhớ | Giữ trên máy 4 giây | Gửi rồi xóa: người ấy có thể đã thấy trên màn hình khóa, server cũng đã giữ tin |
| Chỗ của 💗 | Trong bảng "+" (chủ dự án duyệt) | Giữ ngoài ô soạn: bớt một chạm nhưng vẫn dễ chạm nhầm |

## Để người làm tự quyết

- Tên file, cách chia component, thời lượng hiệu ứng.
- Thông số nén từng hình, miễn cả gói dưới 2,5 MB và nhìn rõ ở cỡ hiển thị.
- Kịch bản thử tạm `test5b_ChatReview` và `ios/run-chat.sh`: gộp bước có ích vào `test5_Chat`, rồi xóa phần tạm.

Tài liệu đi kèm: PR 2 thêm vào `docs/protocol.md` (mục Tin nhắn) một dòng nói tin một emoji được vẽ thành sticker và gói tải một lần. Mỗi PR có một bài trong `docs/learning/`.
