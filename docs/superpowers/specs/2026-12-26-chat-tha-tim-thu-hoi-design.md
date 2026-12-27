# Chat: thả tim, trả lời, thu hồi tin

Ngày: 2026-12-26. Trạng thái: **đã duyệt**. Hai PR: PR 1 thả tim và trả lời, PR 2 thu hồi.

## Vì sao

Người dùng so app với Zalo và thấy thiếu những thứ chat nào cũng có. Ba thứ thiếu rõ nhất: bày tỏ cảm xúc mà không phải nhắn thêm tin, nói rõ đang đáp lại câu nào, và lấy lại tin gửi nhầm.

**Được coi là xong khi:**

- Nhấn giữ một tin là thả được biểu tượng, trả lời, sao chép, và thu hồi nếu là tin của mình.
- Server không biết ai thả tim hay trả lời tin nào.
- Thu hồi xong thì bản mã không còn trong phòng, và server vẫn không giấu được tin nào mà máy không báo.

**Không làm ở đây:** chạm hai lần để thả tim, biểu tượng tự chọn, sửa tin đã gửi, xóa cả cuộc trò chuyện, "đã xem", "đang gõ".

## Người dùng thấy gì

Nhấn giữ một tin 0,45 giây (máy tính: bấm chuột phải) thì mở bảng từ dưới lên:

```
┌──────────────────────────────┐
│  ❤️   😂   😮   😢   😡   👍  │
│  Trả lời                     │
│  Sao chép                    │   ← chỉ khi tin có chữ
│  Thu hồi                     │   ← chỉ tin của mình, đã gửi, chưa quá 24 giờ
└──────────────────────────────┘
```

- **Thả tim.** Mỗi người một biểu tượng cho mỗi tin. Chạm biểu tượng khác là đổi, chạm lại đúng cái đang chọn là bỏ. Hiện thành huy hiệu nhỏ ở góc dưới bong bóng; hai người cùng thả một loại thì gộp thành "❤️ 2".
- **Trả lời.** Trên ô soạn hiện "Trả lời Bình: *trích một dòng*" kèm nút ✕. Tin gửi đi có khung trích ở trên. Chạm khung trích thì cuộn tới tin gốc và nháy nhẹ. Gửi chữ, sticker hay ảnh đều trả lời được; lời nhớ và cú quậy thì không, và thanh trả lời vẫn ở đó.
- **Kéo ngang để trả lời** (thêm 2026-12-27, theo góp ý người dùng: ai cũng quen kéo chứ không quen nhấn giữ). Kéo một tin sang phải hay sang trái đều được, vì WhatsApp và iMessage kéo sang phải còn Telegram kéo sang trái. Tin đi theo ngón tay, mũi tên đậm lên khi đủ 56 điểm, nhả ra thì thanh trả lời hiện và bàn phím mở. Kéo ngược về trước khi nhả là bỏ. Bản đầu loại cử chỉ này vì tưởng trùng với vuốt mép để quay lại; thật ra màn chat không có màn nào để lùi về, và cú kéo bắt đầu trong 24 điểm sát mép trái được bỏ qua để nhường Safari. Nhấn giữ vẫn mở bảng, có cả "Trả lời", cho VoiceOver và bàn phím.
- **Thu hồi.** Hỏi lại một câu: "Thu hồi tin này? Người ấy có thể đã đọc." Xong, cả hai máy hiện dòng mờ "Tin đã thu hồi" ở đúng chỗ cũ. Thu hồi được mọi loại tin hiện thành bong bóng, kể cả ảnh, sticker và lời nhớ.
- Nhấn giữ không còn bôi đen chữ trong bong bóng. Thay vào đó "Sao chép" lấy cả tin.
- Không nhấn giữ được (bàn phím, VoiceOver) thì mỗi tin có nút ẩn "Tùy chọn tin nhắn", hiện ra khi được chọn tới.

## Ba trường mới trong bản mã `msg`

| Trường | Dạng | `text` cho máy cũ |
|---|---|---|
| `react` | `{from, id, e}`; `e` là một trong sáu biểu tượng, hoặc `""` để bỏ | "Đã thả ❤️" hoặc "Đã bỏ biểu tượng" |
| `re` | `{from, id}` | chính là chữ của tin |
| `undo` | `{id, n}`; `n` là số thứ tự của tin bị thu hồi | "Đã thu hồi một tin" |

- `from` là một trong hai người của phòng. Cần có nó vì mã tin chỉ là duy nhất trong tin của từng người.
- `react` và `undo` thêm vào danh sách "mỗi tin chỉ mang một" (`KINDS` trong `room.ts` và `notice.ts`). `re` chỉ được đi cùng chữ, sticker, ảnh hay thẻ link; đi cùng thứ khác thì bỏ `re`.
- Kiểm khuôn nghiêm như các trường có sẵn: thừa khóa, thiếu khóa hay sai kiểu thì bỏ cả trường.
- `react` và `undo` không hiện thành bong bóng, nhưng **vẫn có số thứ tự** và vẫn được đếm khi kiểm tin thiếu.

**Vì sao `react` nằm sau tin gốc là đủ:** app tải lịch sử từ mới về cũ, liền mạch. Tin gốc luôn cũ hơn, nên khi nó hiện ra thì mọi biểu tượng và lệnh thu hồi của nó đã có sẵn trong máy.

**Biểu tượng nào thắng:** lấy tin `react` có `n` lớn nhất của từng người cho từng tin gốc.

**Khung trích lấy chữ từ bản trong máy mình**, không từ tin trả lời. Tin gốc chưa tải thì hiện "Tin cũ hơn", chạm vào thì tải lùi tối đa 10 trang rồi thôi. Tin gốc không tồn tại, hoặc mới hơn tin trả lời, thì hiện "Không tìm thấy tin". Tin gốc bị thu hồi thì khung trích cũng thành "Tin đã thu hồi".

## Thu hồi chạy thế nào

```
Máy An ── {t:"msg", id, box: undo đã mã hóa, drop: id tin, photo?: id ảnh} ──▶ RoomDO
                                         trong CÙNG một lượt ghi:
                                         1. cất tin undo như mọi tin
                                         2. tin bị thu hồi: box = ""
                                         3. ảnh đi kèm: xóa bản mã
Máy Bình ◀── {t:"msg", m: tin undo} ── bỏ nội dung khỏi bộ nhớ, hiện "Tin đã thu hồi"
```

**Server** chỉ làm bước 2 và 3 khi tin là của chính người gọi và chưa quá 24 giờ. Không đủ điều kiện thì **vẫn nhận tin `undo`**, chỉ là không xóa gì. Từ chối hẳn thì số thứ tự của các tin xếp sau trong hàng đợi sẽ bị hụt, và máy kia báo động giả.

**Máy nhận** tự xét lại, không tin server đã xét: `undo` chỉ có hiệu lực với tin của chính người gửi lệnh, tin đó đứng trước lệnh, và giờ hai tin cách nhau không quá 24 giờ. Hai máy dùng cùng giờ server ghi cho hai tin, nên luôn ra cùng kết quả.

| Hàng trên server | Có `undo` hợp lệ | Máy hiện |
|---|---|---|
| Còn bản mã | Không | Tin bình thường |
| Trống | Có | "Tin đã thu hồi", số thứ tự lấy từ `undo.n` |
| Còn bản mã | Có | "Tin đã thu hồi": server chưa chịu xóa, máy vẫn không hiện |
| **Trống** | **Không** | **Cảnh báo "tin bị sửa", như hôm nay** |

Tin trống có số thứ tự lấy từ `undo.n`, nên phép kiểm tin thiếu vẫn liền mạch. Người gửi khai sai `n` thì chỉ làm chính tin của họ bị báo động.

App không cho thu hồi một lệnh thu hồi hay một lượt thả tim. Máy bị sửa vẫn gửi được lệnh như vậy: xóa trắng một `undo` thì tin mà nó che mất lệnh đi kèm và bị báo động, còn xóa trắng một `react` thì chỉ thừa ra một dòng "Tin đã thu hồi" của chính họ.

**Hàng đợi trên máy** (`Outgoing`) giữ thêm `drop` và `photo`, để mất mạng hay tắt app giữa chừng thì lần sau vẫn gửi đủ lệnh.

**Thông báo:** tin mang `drop` hợp lệ thì server không đẩy thông báo. Tin bị thu hồi trước khi kịp đẩy (trong 5 giây chờ xác nhận) thì cũng thôi đẩy. Thả tim vẫn đẩy câu chung "Bạn có tin nhắn mới": muốn im lặng thì phải nói với server "đây là thả tim".

## Mối đe dọa

| Ai | Muốn gì | Làm cách nào | Chặn bằng |
|---|---|---|---|
| Người giữ server | Giấu một tin rồi đổ cho người gửi | Xóa trắng `box`, báo "đã thu hồi" | Tin trống mà không có `undo` mã hóa của đúng người gửi thì báo động |
| Người giữ server | Biết ai thả tim, trả lời tin nào | Đọc loại tin, đo độ dài hộp | Cả hai nằm trong bản mã; hộp thả tim dài bằng tin "ừ" |
| Máy người ấy bị sửa | Thu hồi tin **của mình** | Gửi `drop` hoặc `undo` trỏ tới tin của mình | Server so người gửi; máy nhận chỉ áp dụng cho tin của người ra lệnh |
| Máy người ấy bị sửa | Xóa sạch lịch sử chung | Thu hồi hàng loạt tin cũ | Trần 24 giờ, ở cả server lẫn máy nhận |
| Máy người ấy bị sửa | Gán cho mình câu mình không nói | Trả lời kèm đoạn trích bịa | Tin trả lời không mang đoạn trích; chữ lấy từ bản trong máy |
| Máy người ấy bị sửa | Làm vỡ hoặc treo giao diện | Biểu tượng lạ, hàng nghìn lượt thả, mã tin bịa | Danh sách sáu biểu tượng; chỉ giữ một cho mỗi người mỗi tin; hạn mức 1.500 tin mỗi ngày có sẵn |
| Người lấy được khóa sau này | Đọc tin đã thu hồi | Mở bản mã cũ | Bản mã không còn trong phòng |

**Còn lộ, phải ghi vào `docs/protocol.md`:**

- Server biết tin nào bị thu hồi và lúc nào.
- Người ấy có thể đã đọc, chụp màn hình, hoặc dùng máy bị sửa để giữ lại. Lời nhớ đã hiện trên màn hình khóa thì không gỡ xuống được.
- Server gian vẫn có thể giữ bản sao. Cloudflare cũng có bản khôi phục nội bộ của Durable Object trong một thời gian; con số chính xác sẽ tra tài liệu lúc làm PR 2.
- Hết hạn mức ngày, hoặc phòng đầy, thì lệnh thu hồi cũng phải chờ như mọi tin.

## Chia PR và máy cũ

- **PR 1:** thả tim, trả lời, và **phần đọc** của thu hồi: hiểu `undo` và tin trống.
- **PR 2:** nút Thu hồi, `drop` ở server, hàng đợi.

Phần đọc đi trước vì máy nào đang mở bản chưa hiểu tin trống sẽ báo động giả "tin bị sửa". Tới lúc PR 2 lên thì máy hai người gần như chắc chắn đã có bản đọc được.

## Cách làm đã chọn

| Quyết định | Chọn | Đã cân nhắc |
|---|---|---|
| Thu hồi | Lệnh mã hóa, server xóa bản mã | Chỉ ẩn trên máy: bản mã còn mãi. Server xóa theo lệnh trơn: server giấu tin được |
| Thả tim | Tin mã hóa thường | Bảng riêng ở server: không tốn số thứ tự, nhưng server biết ai thả tin nào |
| Khung trích | Chỉ mã tin | Kèm chữ: hiện được cả khi tin gốc chưa tải, nhưng bịa được |
| Thời hạn | 24 giờ | Không giới hạn: một người xóa được hết phần mình trong lịch sử chung |

## Kiểm tra

**Tấn công, viết trước để thấy hỏng:**

- Server xóa trắng một tin mà không có `undo`: báo động. Có `undo` của **người kia**: vẫn báo động.
- `drop` trỏ tới tin của người khác, tin quá 24 giờ, mã không tồn tại, ảnh của người khác: không hàng nào bị đụng, tin `undo` vẫn được nhận.
- `undo` quá 24 giờ, trỏ tới chính nó hay tới tin sau nó: máy nhận bỏ qua. Thu hồi một `undo`: tin nó che bị báo động.
- Thu hồi xong: `box` trong SQLite trống, ảnh trống, và `sync` không trả lại nội dung.
- Hộp thả tim dài bằng hộp tin "ừ"; server không nhận cờ nào phân biệt thả tim.
- `react` với biểu tượng lạ, thừa khóa, người thứ ba: bỏ cả trường.
- `miss` kèm `react` hay `undo`: màn hình khóa chỉ hiện câu chung.
- Trả lời trỏ tới mã bịa: hiện "Không tìm thấy tin", không có chữ nào từ máy kia trong khung.

**Dùng thật:**

- Thả, đổi, bỏ, hai người cùng thả; mở lại app vẫn đúng.
- Cả một trang 50 tin toàn thả tim: tải tin cũ vẫn chạy tiếp.
- Mất mạng lúc thu hồi, tắt app, mở lại: lệnh vẫn tới, không báo động giả, tin xếp sau vẫn gửi được.
- Cú quậy đã thu hồi thì không tự bày. Thu hồi ảnh thì ảnh cũng mất.
- iPhone giả lập: nhấn giữ mở bảng mà không bôi đen chữ, không mở xem trước link; cuộn danh sách không mở nhầm bảng.
- Bố cục 375 px, chế độ sáng và tối, Giảm chuyển động.

Tài liệu đi kèm: `docs/protocol.md` (mục Tin nhắn, bảng lệnh, Giới hạn đã biết, và câu "không có cách thu hồi" của bản nháp) và mỗi PR một bài trong `docs/learning/`.
