# Người ấy đồng hành: chia sẻ có chủ ý (Tìm việc, PR 5)

PR 5 cho người dùng gửi cho người ấy ba thứ, ngay trong phòng chat: **bản nháp thư hoặc CV** để góp ý, **tin vui** ("hôm nay mình đã nộp 2 đơn") và, từ phía người ấy, **lời động viên**. Về mật mã không có gì mới: cả ba đi như tin nhắn thường, mã hóa bằng khóa phòng (`docs/protocol.md`, mục `msg`: thêm ba trường tùy chọn `draft`, `win`, `cheer` vào cùng chỗ với `miss` và `far`). Server không đổi, khóa không đổi.

Nên bài này không nói về thuật toán. Nó nói về chỗ dễ sai hơn nhiều: **ranh giới giữa "của riêng tôi" và "tôi chia sẻ cho người ấy"**. Từ PR 1, hồ sơ, CV, bản nháp thư của người dùng chưa bao giờ rời máy ở dạng đọc được. PR này lần đầu có đường để chúng rời máy, tới một người khác. Mỗi mục dưới đây theo khuôn quen thuộc: ai, làm cách nào, chặn thế nào, test nào giữ lời hứa.

## 1. "Chỉ gửi khi chủ động" là một ràng buộc kiểm thử được, không phải một ý định

- **Chặn ai:** chính người dùng, lúc lỡ tay. Và một lỗi của ta: một `useEffect` "tiện tay" gửi tiến độ mỗi khi mở màn. Không có kẻ tấn công nào ở đây, nhưng hậu quả giống nhau: bản nháp tới người ấy khi chưa ai quyết định.
- **Thế nào:** "tôn trọng quyền riêng tư" nghe như một thái độ. Để nó thành thứ kiểm được, ta biến nó thành những câu có thể sai:
  1. Mọi đường gửi đi qua đúng một hàm, `sendText` (`src/client/room.ts`), và mọi chỗ gọi nó là một nút hay một biểu mẫu người dùng bấm: ô soạn tin, sheet Lời nhớ, nút chọc, sheet Động viên, nút **"Gửi"** của màn xác nhận (`JobsShare`), và `restore()` gửi lại tin kẹt từ lần mở app trước (đường duy nhất không do một cú bấm mới, nhưng chỉ gửi lại đúng tin người dùng đã bấm gửi). Tất cả các nút chia sẻ đi qua `gatedSend`, chặn gửi khi phòng chưa đồng bộ hay tab đã bị thay thế, giống ô soạn tin: duyệt cuối tìm ra là lúc đầu chúng quên chặn, và gửi lúc chưa đồng bộ làm bộ đếm `n` trùng tin cũ. Màn Xuất và màn Theo dõi chỉ có nút *mở* màn xác nhận; chúng không gọi `sendText`.
  2. Màn xác nhận hiện **đúng chuỗi sẽ đi** (`preview` là `body` hay `winText`, không phải bản tóm tắt), và có hai nút: "Gửi" và "Không gửi".
  3. Vậy phát biểu kiểm được là: *mở Soạn hồ sơ, Xuất file và Theo dõi, kể cả mở màn xác nhận rồi bấm "Không gửi", thì không có khung `msg` nào đi lên server, và chat bên kia vẫn trống.*
- **Test (e2e, nhìn khung WebSocket thật):** `e2e/jobs-companion.spec.ts` → `T3: mở Soạn hồ sơ, Xuất, Theo dõi mà không bấm gửi: không có khung msg nào, người kia không nhận gì` và `màn xác nhận hiện nguyên chữ sẽ gửi; bấm Không gửi thì vẫn không có khung nào`. Cách bắt: `page.routeWebSocket` ghi mọi khung trang gửi lên; test đếm khung có `t: "msg"`.
- **Vì sao phải nhìn khung thật mà không chỉ kiểm "hàm gửi không bị gọi":** một test mock `sendText` chỉ chứng minh *code của ta không gọi nó*. Khung WebSocket là thứ duy nhất server thực sự nhận. Ràng buộc nằm ở ranh giới đó thì không đường nào lọt, kể cả đường ta quên.
- **Một test không được xanh vì nó mù.** Test "không có khung nào" sẽ xanh nếu bộ bắt khung hỏng. Nên ca kế tiếp (`gửi bản nháp thư…`) kiểm **đúng một** khung `msg` sau khi bấm "Gửi": bộ bắt có thấy khi có gì đó thật. Cũng vậy cho T2 ở mục 4.
- **Hỏng khi nào:** ai đó thêm "gợi ý chia sẻ" tự động, hay một công tắc "luôn gửi" (kế hoạch cấm cả hai). Test đỏ ngay ở khung đầu tiên.

## 2. Máy nhận dựng chữ từ trường có cấu trúc, không tin `text` của máy kia

- **Chặn ai:** máy người kia **bị sửa** hay là bản cũ, hoặc kẻ có khóa phòng (người kia chính là người giữ khóa, nên với `draft`, `win`, `cheer` ta phải coi họ không đáng tin như coi dữ liệu từ ngoài, như bài 07). Họ muốn làm máy ta hiện thứ gì đó nó không nên hiện, hay làm app hỏng.
- **Thế nào:** hai chuyện khác nhau.
  - **Hình dạng.** Mỗi trường qua một hàm kiểm khuôn nghiêm (`parseDraftShare`, `parseWin`, `parseCheer` trong `src/jobs/share.ts`): phải là đối tượng thuần, đúng các khóa, đúng kiểu, trong trần (`body` 7.000 byte đo như JSON, `role` 80 ký tự, `count` 1 đến 99), không ký tự điều khiển, đảo chiều hay vô hình, ngày thật và không cũ quá 7 ngày hay quá ngày mai. Hỏng một chỗ thì **bỏ cả trường** (không âm thầm lọc), và tin vẫn hiện như chữ thường. Mỗi tin chỉ được mang một trong `miss`, `draft`, `win`, `cheer`; mang hai thì bỏ cả hai.
  - **Chữ hiển thị.** Mọi tin đều mang thêm `text` (để máy cũ vẫn đọc được). Máy nhận **không dùng `text` cho tin vui và câu động viên chọn sẵn**: nó dựng chữ từ `win` hay `cheer.kind` (`winText`, `cheerText`). Thẻ bản nháp cũng chỉ hiện tiêu đề dựng từ `kind` và `role` đã qua kiểm khuôn, không hiện `text`.
- **Vì sao không dùng `text`:** `text` là chữ tự do do máy kia viết, nên người kia điền được gì cũng được. Nếu thẻ tin vui hiện `text`, một máy bị sửa gửi `win: {count: 1}` kèm `text: "Mình trúng số độc đắc, gọi vào 0900-xxx"` và máy ta hiện đúng câu đó, trong một thẻ trông chính thống của app. Còn khi chữ dựng từ số đã kiểm, người kia chỉ khai gian được **con số** (mục "Giới hạn đã biết"), không khai gian được **câu chữ**. Nguyên tắc chung: *thứ hiện ra cho người dùng phải do code của ta dựng từ dữ liệu đã kiểm, không phải do bên kia viết sẵn.*
- **HTML thì sao:** ở đây phòng thủ không phải là lọc `<script>` mà là **không bao giờ diễn giải**. Chữ hiện bằng JSX thường (văn bản thuần, `white-space: pre-wrap`), không có `dangerouslySetInnerHTML`. `<script>` trong `body` hợp lệ được giữ nguyên *là chữ* (test khẳng định đúng điều đó), vì lọc là việc dễ sót còn không diễn giải thì không có gì để sót.
- **Test:**
  - Đơn vị: `test/unit/room.test.ts` → `win hợp lệ giữ nguyên, chữ dựng từ số chứ không từ text của máy kia` (có câu "Mình trúng số độc đắc, gọi vào 0900-xxx" làm mồi), `cheer chọn sẵn: chữ dựng từ kind, bỏ qua text của máy kia`, `tấn công: hai trường cùng lúc thì bỏ cả hai, tin hiện bằng text`, `tấn công: HTML trong body hợp lệ chỉ là chữ…`. Ở lớp giao diện: `test/unit/jobs-share-render.test.ts` → `không hiện text thô của người kia; tiêu đề dựng từ kind và role`.
  - e2e (hai trình duyệt thật): `T1: máy người kia gửi draft hỏng…` và ca đối chứng ngay sau nó. Đây là chỗ khó nhất của PR về mặt dựng test: phải có một hộp **niêm phong đúng khóa phòng nhưng chứa trường hỏng**, mà `sendText` của máy gửi chặn trường hỏng từ trước. Cách làm: trong trang của "máy người kia", bọc `JSON.stringify` để *sau khi `sendText` đã kiểm xong*, gắn thêm trường hỏng vào nội dung ngay trước lúc niêm phong. Hộp ra khỏi máy là hộp thật. Máy nhận mở được, thấy `draft`, và phải từ chối nó (sáu ca: khóa lạ, `kind` lạ, ký tự đảo chiều, `body` quá trần, hai trường, và `draft` không phải đối tượng). Tin hiện nguyên văn bằng chữ thường, không có thẻ, `window.hacked` không tồn tại, không có `<img>` nào được tạo.
  - **Đối chứng, để "không thẻ" có nghĩa:** cùng đường bơm với một `draft` *hợp lệ* thì thẻ hiện, và `role` chứa `<img src=x onerror=…>` chỉ hiện là chữ. Nếu đường bơm hỏng thì ca hỏng cũng "xanh" vì chẳng có gì tới. Thử phá (đã làm): bỏ kiểm khóa lạ ở `parseDraftShare` thì ca T1 đỏ ngay ca đầu tiên.

## 3. Thư gửi đi không có thông tin liên hệ do app chèn; nhưng chữ người dùng tự mang thì vẫn đi

- **Chặn ai:** chính người dùng và bên thứ ba sau đó (người ấy chép bản nháp đi đâu cũng được). Địa chỉ nhà và số điện thoại là thứ người dùng nhập một lần ở màn "Thông tin liên hệ" để đưa vào file PDF/DOCX gửi nhà tuyển dụng, **không** để đưa vào chat.
- **Thế nào:** `buildDraftShare(draft, kind)` chỉ nhận hai tham số: không có chỗ nào để truyền `Contact`. Thư là các đoạn cách nhau một dòng trống (không lời chào, không địa chỉ, không chữ ký do app thêm). CV dựng bằng cùng bộ dựng với file xuất nhưng với liên hệ **rỗng**, rồi bỏ phần tên và liên hệ khỏi kết quả. Một thiết kế mà tham số đó *không tồn tại* tốt hơn một thiết kế có tham số và hứa "đừng đọc nó".
- **Test:** `test/unit/jobs/share.test.ts` → `T5: thư mang thông tin liên hệ đầy đủ ở nơi khác, kết quả không chứa tên, đường, email, điện thoại`, `T5: CV cũng không chứa liên hệ…`, `hàm chỉ nhận hai tham số: không có đường nào đưa Contact vào`. e2e: người dùng điền đủ liên hệ, rồi cả màn xác nhận, thẻ bên người ấy lẫn nội dung đã niêm phong đều không chứa tên, đường, email hay số điện thoại đó.
- **Chỗ ta đã nói quá lời lúc đầu (review sau lô 2):** câu cảnh báo cũ trên màn xác nhận là "Thông tin liên hệ của bạn không được gửi". Câu đó **đúng với phần "Thông tin liên hệ"** nhưng dễ bị đọc là "trong thư không có tên hay số điện thoại nào". Thực tế đoạn thư và mục CV là chữ do người dùng hay AI viết, từ CV người dùng dán vào. Một lời ký cuối thư tự viết, hay "gọi tôi theo số 0170…" trong đoạn kết, vẫn vào `body` nguyên văn, và ta **không lọc** (lọc sẽ làm hỏng thư thật, và không bao giờ lọc hết). Nên câu cảnh báo nay nói đúng điều đó: phần Thông tin liên hệ không đi kèm, nhưng nếu chính bản nháp có tên hay số điện thoại thì người ấy cũng thấy. Test: `test/unit/jobs-share-render.test.ts` → `màn xác nhận hiện đúng nguyên chữ sẽ gửi, kể cả phần liên hệ do nội dung mang`.
- **Bài học:** khi một lời hứa về quyền riêng tư có một **điều kiện ngầm**, hãy viết điều kiện ra giữa màn hình thay vì để nó nằm trong đầu người viết code. Cách an toàn nhất vẫn là màn xác nhận hiện *nguyên chữ sẽ gửi*: người dùng tự thấy mà không phải tin lời ta. Chưa kiểm xem prompt viết thư có đưa tên người dùng cho AI hay không, nên chưa thể hứa là AI không bao giờ tự viết tên vào thư.

## 4. Điều server vẫn thấy

Server không đọc được `draft`, `win`, `cheer`: chúng nằm trong bản mã của `msg`, và phòng không biết loại tin. Nhưng "không đọc được nội dung" chưa phải "không biết gì":

- **Cỡ tin.** Bản nháp là tin lớn nhất của app: hộp tối đa **10.635 ký tự** (đo bằng `sealBox`), so với vài trăm của tin thường. Bản mã được đệm tới bội số của 256 byte, nên cỡ lộ theo bậc, nhưng "có người vừa gửi một văn bản dài" thì server suy ra được.
- **Giờ gửi và ai ghép với ai**, như mọi tin.
- **Thông báo đẩy** vẫn chỉ nói "Bạn có tin nhắn mới" và không phân biệt bản nháp với tin thường (`docs/protocol.md`, mục "Thông báo").
- Người ấy **chép được** bản nháp, và không có cách thu hồi: một tin đã tới máy kia thì đã tới. Đó là lý do màn xác nhận nói "có thể chép đi".

Lời hứa T2 ("server không đọc được bản nháp") được kiểm theo cách khó chối cãi: e2e bắt **mọi khung** An gửi lên, rồi tìm đoạn thư trong từng khung. Có một đối chứng để phép tìm có nghĩa: cùng đoạn chữ đó **có** trong nội dung ngay trước lúc niêm phong, và máy người ấy **mở ra được** (`e2e/jobs-companion.spec.ts` → `gửi bản nháp thư: người kia thấy thẻ đúng vai trò và đoạn thư; server chỉ thấy bản mã…`). Ở tầng đơn vị: `test/unit/room.test.ts` → `T2: bản nháp gửi đi chỉ là bản mã trong khung gửi lên server`.

**Một lỗi review tìm ra về cỡ tin (I1):** trần `body` ban đầu đo bằng byte UTF-8 thô, nhưng `\n` và `"` trong JSON nở ra hai byte. 7.000 dấu xuống dòng là 7.000 byte thô và 14.000 byte trong bản mã, vượt 12.000 ký tự `BOX` mà `RoomDO` nhận. Server sẽ từ chối hộp đó. Sửa: đo trần như JSON, và `sendText` tính độ dài hộp **trước khi xếp hàng** (`boxLength`), vượt thì ném `too_big` chứ không đưa vào hàng đợi. Hai test khóa nó: `boxLength` khớp độ dài `sealBox` thật, và một test đọc thẳng `RoomDO.ts` để hằng `12.000` ở client và `BOX` ở server không thể lệch nhau mà không ai biết.

## 5. Những thứ cố ý để lại (và ghi vào `docs/protocol.md`, "Giới hạn đã biết")

- **Người ấy chép được** (mục 4), không thu hồi được.
- **Chuỗi ngày chăm chỉ** tính từ bảng theo dõi **trên máy gửi**, theo giờ máy gửi. Người nhận không kiểm được, nên người kia khai gian được **con số** (đã nói ở mục 2). Như chuỗi ngày học, đây là con số tự khai, không phải lỗ bảo mật.
- **Tin kẹt quá cũ bị bỏ không báo** (review M7): tin vui hay động viên nằm trong hàng đợi hơn 7 ngày không còn qua được kiểm khuôn lúc mở lại, nên `restore` bỏ nó. Hiếm, nhưng trái ý "không mất tin".
- **Tin vui đếm theo ngày của lần đánh dấu gần nhất** (review M8): bấm lại "đã nộp" chuyển đơn sang ngày hôm nay, nên số đơn có thể lệch thực tế.
- **Thông báo đẩy vẫn chung.**

## Một câu để nhớ

Khi cho phép chia sẻ, hãy hỏi ba câu: *Cái gì đi ra chỉ khi người dùng bấm, và có test nhìn thấy ranh giới đó không? Cái gì hiện lên là do code ta dựng từ dữ liệu đã kiểm, hay là chữ do bên kia viết sẵn? Và lời hứa "không gửi X" có điều kiện ngầm nào mà ta chưa viết ra màn hình không?* Ở PR này, câu trả lời lần lượt là: khung WebSocket thật, `winText` thay cho `text`, và câu cảnh báo sửa lại ở màn xác nhận.
