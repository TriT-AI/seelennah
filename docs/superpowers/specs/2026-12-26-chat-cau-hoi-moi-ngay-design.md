# Chat: câu hỏi mỗi ngày và đếm ngày yêu

Ngày: 2026-12-26. Trạng thái: **chờ duyệt**. Một PR.

## Vì sao

Chat đã đủ những thứ app nào cũng có. Phần này thêm lý do để hai người mở app mỗi ngày và nói những chuyện bình thường không ai hỏi.

**Được coi là xong khi:**

- Mỗi ngày hai máy hiện cùng một câu hỏi. Câu trả lời chỉ mở khi cả hai đã trả lời.
- Người ấy có sửa app cũng không xem trước được câu của mình, trừ khi cấu kết với server.
- Server không biết câu hỏi, câu trả lời hay ngày yêu.
- Đặt ngày yêu ở một máy thì cả hai máy cùng hiện số ngày.

**Không làm ở đây:** thông báo đẩy khi người ấy trả lời, tự đặt câu hỏi, thả tim vào câu trả lời, sửa câu đã gửi, chuỗi ngày trả lời, tin thoại, rung.

## Người dùng thấy gì

Một dải mỏng phía trên danh sách tin, chỉ hiện khi có việc để làm:

| Lúc | Dải hiện |
|---|---|
| Chưa ai trả lời | "Câu hỏi hôm nay" và nút **Trả lời** |
| Người ấy trả lời trước | "Bình đã trả lời. Trả lời để cùng mở." và nút **Trả lời** |
| Mình trả lời rồi, chờ người ấy | Không hiện |
| Vừa mở đủ hai câu, chưa xem | "Câu trả lời của Bình đã mở" và nút **Xem** |

Bấm ✕ thì ẩn tới hết ngày. Dải nhường chỗ cho lời nhắc bật thông báo và Face ID (mỗi lúc chỉ nhắc một việc), và ẩn khi bàn phím đang mở.

Bấm vào thì mở bảng. Bảng này cũng mở được từ "+", dòng "Câu hỏi mỗi ngày":

```
┌────────────────────────────────┐      ┌────────────────────────────────┐
│ Câu hỏi hôm nay             ✕  │      │ Câu hỏi hôm nay             ✕  │
│ Lần đầu gặp, bạn nghĩ gì       │      │ Lần đầu gặp, bạn nghĩ gì       │
│ về người ấy?                   │      │ về người ấy?                   │
│ ┌────────────────────────────┐ │  →   │ Bình                           │
│ │ Câu trả lời của bạn        │ │      │   Sao người này nói nhiều thế  │
│ └────────────────────────────┘ │      │ Bạn                            │
│ 🔒 Chỉ mở khi cả hai trả lời.  │      │   Thấy cười duyên              │
│    Gửi rồi không sửa được.     │      │ Những ngày trước           ›   │
│ [ Gửi câu trả lời ]            │      │ Nhắc trên màn chat        (●)  │
└────────────────────────────────┘      └────────────────────────────────┘
```

- Câu trả lời tối đa 300 ký tự. Chỉ xóa chữ trong ô khi server đã nhận. Mất mạng thì báo "Chưa gửi được. Thử lại nhé."
- "Những ngày trước" liệt kê những ngày cả hai đã trả lời, mới nhất trước, mỗi lần tải 30 ngày.
- Tắt "Nhắc trên màn chat" thì dải không hiện nữa trên máy này. Người ấy không biết.

**Ngày yêu.** Bảng "+" có dòng "Ngày yêu". Chọn ngày bắt đầu, lưu, và cạnh tên người ấy hiện "💛 412 ngày" ở cả hai máy. Ngày bắt đầu tính là ngày 1. Đúng mốc 100, 200… tới 1.000 ngày thì hiện "💛 Tròn 100 ngày"; đúng ngày kỷ niệm hằng năm thì hiện "💛 Tròn 2 năm". Ai cũng sửa hay bỏ được. Tên dài thì tên bị cắt, số ngày thì không.

## Một ngày bắt đầu lúc nào

Hai người có thể ở hai múi giờ, nên ngày phải chung: dùng **ngày UTC theo giờ server**. Câu mới tới lúc 7 giờ sáng ở Việt Nam, 1 giờ đêm ở Đức vào mùa đông (2 giờ vào mùa hè), cùng một khoảnh khắc với cả hai.

Câu hôm qua vẫn trả lời được tới hết hôm nay, để người ấy trả lời lúc khuya không bị lỡ. Nếu người ấy đã trả lời câu hôm qua mà mình chưa, app đưa câu đó ra trước. Quá hạn mà chỉ một người trả lời thì câu đó không bao giờ mở; chủ của nó vẫn không thấy lại trong "Những ngày trước".

Ngày yêu thì đếm theo lịch trên từng máy, đổi lúc nửa đêm. Khác múi giờ thì hai máy có thể lệch nhau một ngày trong vài giờ.

## Câu hỏi nào, và vì sao server không biết

Khoảng 120 câu tiếng Việt nằm sẵn trong app, nên không có lần tải nào nói lên hôm nay hỏi gì. Nhưng nếu thứ tự chỉ phụ thuộc vào ngày, ai có mã nguồn cũng tính ra được. Vì vậy thứ tự trộn theo **khóa của cặp**:

- Vòng `c` = số ngày từ 1970 chia nguyên cho số câu; vị trí là phần dư.
- Mỗi câu có mã cố định. Xếp các câu theo `HKDF-SHA256(K, "seelennah/daily-order/v1:<c>:<mã câu>")`, 16 byte. Hết một vòng mới lặp lại, và vòng sau xếp khác.

`hkdf` đã có trong `src/crypto/encoding.ts`; không thêm thuật toán nào.

**Thêm câu sau này:** hai máy chạy hai bản app khác nhau sẽ ra hai câu khác nhau. Vì vậy mỗi bộ câu có ngày bắt đầu áp dụng, và bộ mới phải bắt đầu ít nhất 14 ngày sau ngày phát hành. Câu trả lời mang theo mã câu trong bản mã, nên nếu vẫn lệch thì bảng hiện mỗi câu trả lời dưới đúng câu hỏi của nó, và mã lạ thì hiện "Câu hỏi từ bản app mới hơn".

## Server làm trọng tài

```
An  ── {t:"daily", day, box} ─────▶ RoomDO  cất (day, An); Bình chưa có
An  ◀─ {t:"daily", day, mine, theirs:null} ─
Bình ◀──────── {t:"daily", day, mine:null, theirs:"locked"} ─   (không có bản mã)
Bình ── {t:"daily", day, box} ────▶ cất (day, Bình); đủ hai
An, Bình ◀─ {t:"daily", day, mine, theirs} ─                    (mỗi máy nhận cả hai bản mã)
```

- `box` là `sealBox` với `K`, loại `daily`, `id` là ngày. Nội dung `{q, text}`. Ngày và người gửi nằm trong AAD, nên server không lấy câu của ngày khác hay người khác thế vào được.
- Bảng `daily (day, user, at, box)`, khóa chính `(day, user)`. **Câu gửi trước được giữ**, gửi lại thì server trả về câu đã có và không ghi gì. Nhờ vậy mất hồi âm thì gửi lại vô hại, và không ai sửa câu của mình sau khi đã xem câu kia.
- Server chỉ nhận ngày hôm nay và hôm qua theo giờ của nó. `box` tối đa 2.000 ký tự.
- **Mọi đường đọc đều qua một hàm** trả về đúng ba trạng thái của câu người kia: chưa có, `"locked"`, hay bản mã. Bản mã chỉ ra khi người hỏi đã có câu cho đúng ngày đó. Hàm này dùng cho hồi âm, cho phần `daily` của trang `sync` đầu và trang nối lại, và cho lịch sử.
- Lịch sử: `{t:"daily-old", before: day}` trả tối đa 30 ngày đã đủ hai câu.
- Hạn mức: gửi câu trả lời tính vào `blobs`, xem lịch sử tính vào `syncs`. Phòng đầy thì từ chối như tin nhắn.
- Hủy ghép và xóa tài khoản xóa luôn bảng này, vì cùng nằm trong kho của phòng.

Câu trả lời **không** đi như tin `msg`: tin `msg` được giao ngay, và giữ lại một tin thì các tin sau hụt số thứ tự, gây báo động giả.

**Vì sao không đẩy thông báo:** máy bị khóa mở thông báo bằng cách tải *tin nhắn* mới nhất. Tin đó có thể là lời nhớ hôm qua, và màn hình khóa sẽ hiện lại nó. Muốn làm đúng phải thêm một loại thông báo riêng, để sau nếu thấy cần.

## Ngày yêu nằm ở đâu

Trong bản mã `profile` có sẵn: `{name, love?: {day, t}}`. `day` là `YYYY-MM-DD` hoặc rỗng khi bỏ, `t` là lúc đặt. Server không đổi gì, và hộp vẫn dài 256 byte trước khi mã hóa nên server không biết là có ngày yêu.

- Mỗi máy giữ bản của mình trong kho mã hóa trên máy. Nhận bản có `t` lớn hơn thì lấy theo; bằng nhau thì lấy `day` lớn hơn theo thứ tự chữ, để hai máy luôn ra cùng kết quả.
- `t` quá một ngày so với đồng hồ máy nhận thì bỏ, để máy bị sửa không khóa được giá trị mãi mãi.
- `day` phải có thật trong lịch, từ 1950-01-01 tới ngày mai. Sai khuôn thì bỏ `love`, vẫn nhận `name`.
- Máy mới khôi phục chưa có ngày này thì lấy từ bản của người ấy.

## Mối đe dọa

| Ai | Muốn gì | Làm cách nào | Chặn bằng |
|---|---|---|---|
| Máy người ấy bị sửa | Đọc câu của mình rồi mới trả lời | Đọc khung mạng, gọi `sync`, xin lịch sử | Server chỉ trả bản mã khi người hỏi đã trả lời đúng ngày đó |
| Máy người ấy bị sửa | Sửa câu của họ sau khi xem | Gửi lại cùng ngày | Câu đầu được giữ |
| Máy người ấy bị sửa | Trả lời trước cả tháng, hay mở lại ngày cũ | Gửi `day` tùy ý | Chỉ nhận hôm nay và hôm qua theo giờ server |
| Máy người ấy bị sửa | Làm vỡ giao diện | Chữ dài, ký tự ẩn, mã câu lạ, ngày yêu vô lý | Kiểm khuôn nghiêm, cắt 300 ký tự, hiện bằng chữ thuần |
| Người giữ server | Đọc câu hỏi, câu trả lời, ngày yêu | Mở kho, tính thứ tự câu | Tất cả nằm trong bản mã; thứ tự câu cần `K` |
| Người giữ server | Gán câu của ngày khác, đổi chỗ hai người | Tráo hàng trong bảng | AAD gắn ngày và người gửi |

**Còn lộ, phải ghi vào `docs/protocol.md`:**

- Server biết ai trả lời ngày nào, lúc nào, và cỡ câu trả lời (làm tròn 256 byte).
- Người ấy **cấu kết với server** thì xem trước được. Cách chặn được cả trường hợp này là cam kết bằng mã băm, đổi lại người trả lời trước phải mở app lần nữa. Bảng chỉ nói "Chỉ mở khi cả hai trả lời", không hứa hơn thế.
- Server gian có thể báo "đã trả lời" khi chưa, hoặc giữ lại câu của một người. Máy không phát hiện được, vì câu trả lời không có số thứ tự.
- Người ấy trả lời đại một chữ để mở câu của mình. Đây là chuyện giữa hai người, app không chặn.

## Cách làm đã chọn

| Quyết định | Chọn | Đã cân nhắc |
|---|---|---|
| Không ai xem trước | Server giữ hai bản mã, đủ mới giao | App tự che: app bị sửa là đọc được. Cam kết rồi mở: không cần tin server, nhưng người trả lời trước phải mở app thêm một lần |
| Ngày chung | Ngày UTC của server | Giờ từng máy: hai múi giờ ra hai câu khác nhau |
| Thứ tự câu | Trộn bằng khóa cặp | Theo ngày: ai có mã nguồn cũng biết hôm nay hỏi gì |
| Ngày yêu | Trong `profile` | Loại hộp riêng: server biết cặp nào có đặt ngày |

## Kiểm tra

**Tấn công, viết trước để thấy hỏng:**

- Mình đã trả lời, người ấy chưa: khung đẩy tới, trang `sync` đầu, trang nối lại và lịch sử của người ấy đều không chứa bản mã của mình.
- Gửi lần hai với nội dung khác: câu đầu còn nguyên, trước và sau khi mở.
- `day` là ngày mai, hôm kia, sai khuôn, không có trong lịch: từ chối, không ghi hàng nào.
- Server tráo ngày, tráo người, đưa hộp loại khác: máy không hiện nội dung.
- Người ngoài cặp không tới được bảng (vẫn qua kiểm tra thành viên của phòng).
- `text` 10.000 ký tự, ký tự đảo chiều, HTML, thừa khóa: bỏ hoặc hiện bằng chữ thuần.
- `love` với `t` ở năm 2100, `day` là 2026-02-30, thừa khóa: bỏ, tên vẫn nhận.

**Dùng thật:**

- Hai máy cùng khóa ra cùng câu; hai cặp khác khóa ra thứ tự khác; một vòng không lặp câu.
- Hai người bấm gửi cùng lúc: cả hai cùng thấy hai câu.
- Mất mạng hoặc mất hồi âm lúc gửi: chữ còn trong ô, gửi lại không sinh hàng thứ hai.
- Qua ngày lúc bảng đang mở: câu đang soạn vẫn gửi đúng ngày của nó.
- Máy chạy bản cũ gặp khung `daily` hay `love` thì bỏ qua, không lỗi.
- Đếm ngày qua năm nhuận, qua ngày đổi giờ mùa hè, ngày yêu 29 tháng 2.
- iPhone giả lập, bố cục 375 px, tên dài, sáng và tối, bàn phím mở.

Tài liệu đi kèm: `docs/protocol.md` (loại `daily`, trường `love`, bảng hạn mức, Giới hạn đã biết), sửa trước khi đụng `src/crypto/message.ts`; và bài 31 trong `docs/learning/`: dùng bên không đáng tin làm trọng tài.
