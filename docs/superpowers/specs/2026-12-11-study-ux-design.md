# Thiết kế: học vui hơn, và lửa chung của hai người

- Ngày: 2026-12-11
- Trạng thái: đã duyệt, thêm âm thanh và gộp một PR theo yêu cầu
- Thay phần chấm thẻ, màn hình học và cách gửi streak trong [thiết kế cũ](2026-12-11-study-design.md). Phần còn lại của bản cũ vẫn đúng.

**[Chủ dự án]** là điều chủ dự án đã quyết định. **[Đề xuất]** là điều người viết tự chọn, có thể đổi khi duyệt.

## 1. Mục đích

Phần học phải đẹp, thân thiện, hợp Gen Z, vẫn giữ chất hai vòng tròn cam và lam. Người dùng nhìn là hiểu, học đủ rồi thì app thôi nhắc. [Chủ dự án]

### Đang vướng ở đâu

| Thấy gì | Vì sao |
|---|---|
| Không hiểu Quên, Khó, Được, Dễ | Với từ mới, ba trong bốn nút đều ghi "lát nữa". Người dùng phải làm thay việc của thuật toán |
| "Ôn 1 từ" cứ hiện lại | FSRS hẹn từng từ theo phút, nên từ tới hạn rải rác cả ngày |
| Vừa báo ✓ vừa giục học | Mục tiêu đếm 10 lượt chấm, mà 10 từ mới cần khoảng 20 lượt |
| "1 ngày liền" khô khan | Chuỗi chỉ là chữ, và mỗi người một chuỗi riêng |
| "0/116" dễ nản | Con số nhấn vào phần chưa học |
| Nền tối không thấy thanh tiến độ | Thanh trùng màu nền |

### Ngoài phạm vi

Bản sao tiến độ trên server, từ của ngày, thông báo nhắc học, mua lại chuỗi đã đứt, kiểm tra chiều Việt sang Đức.

### Coi là thất bại nếu

- Học xong vẫn thấy app đòi học.
- Người kia hoặc server biết bạn hay quên từ nào.
- Câu kiểm tra có hai đáp án cùng đúng.
- Bé Lửa làm người ta thấy có lỗi thay vì thấy vui.

## 2. Các cách đã cân nhắc

**Chấm thẻ.** A: hai nút nhớ hay chưa. B: ba gương mặt. C: đố bốn đáp án. [Chủ dự án] chọn trộn A và C: A để tự học, C để máy biết có nhớ thật không. B vẫn bắt người dùng đắn đo.

**Dấu hiệu lật.** Chữ mờ, góc gấp, hay thẻ nghiêng. [Chủ dự án] chọn **chữ mờ**. Hai cách kia cần chuyển động, nên ai tắt hiệu ứng trên iPhone sẽ không thấy.

**Màn chính.** Bé Lửa, hai vòng tròn nhập lại, hay đường học. [Chủ dự án] chọn **Bé Lửa**. Hai cách kia ít vui hơn hoặc làm chìm chuyện của hai người.

**Gửi gì cho lửa chung.** [Đề xuất]

| Cách | Được | Mất |
|---|---|---|
| **Chỉ ngày đầu và ngày cuối của chuỗi hiện tại (chọn)** | Cỡ cố định, không lộ lịch sử học | Không vẽ được lịch cả tháng |
| Gửi mọi ngày đã học (thiết kế cũ) | Vẽ được lịch | Người kia thấy hết, và cỡ bản mã lớn dần làm lộ số ngày |

## 3. Học một từ

### Tự học

- Mặt trước là từ, bên dưới có ba vệt mờ lấp lánh ở chỗ của nghĩa. Không có chữ nhắc. [Chủ dự án]
- Chạm vào thẻ thì thẻ xoay và hiện nghĩa. Thẻ là nút, có `aria-label="Lật thẻ"`. Vệt mờ chỉ là hình, không chứa nghĩa thật.
- Danh từ vẫn chọn der, die, das (và số nhiều nếu đã gặp) rồi mới lật. Thẻ này không có vệt mờ, vì chạm vào thẻ không lật được. [Đề xuất]
- Lật xong: **Chưa nhớ** bên trái màu cam, **Nhớ rồi** bên phải màu lam, hoặc vuốt thẻ cùng hướng. Chọn sai mạo từ hay số nhiều thì chỉ có nút **Học lại**.

### Kiểm tra

- Viền cam lam, nhãn "Kiểm tra nhanh ⚡". Hiện từ kèm mạo từ, chọn một trong bốn nghĩa.
- Đúng: hạt màu bung ra, tự sang thẻ sau khoảng 1 giây. Sai: rung nhẹ, hiện nghĩa đúng và ví dụ, bấm "Tiếp".
- Ba đáp án sai lấy cùng bài, ưu tiên cùng loại từ. **Không được trùng nghĩa với đáp án đúng:** bộ thẻ có 56 nghĩa dùng chung, ví dụ "tạm biệt" là cả `tschüs` lẫn `Auf Wiedersehen`. So từng phần nghĩa sau khi bỏ ngoặc và tách dấu phẩy, chấm phẩy.

### Lúc nào gặp loại nào

| Từ | Loại thẻ |
|---|---|
| Chưa gặp bao giờ, hoặc vừa quên, vừa trả lời sai | Tự học |
| Vừa bấm "Nhớ rồi" mà FSRS còn muốn hỏi lại trong lượt này | Kiểm tra |
| Còn lại | Ngẫu nhiên, nửa nọ nửa kia |

Loại thẻ chọn một lần khi thẻ lên đầu hàng, không đổi khi vẽ lại màn hình.

### Lịch ôn

- FSRS giữ nguyên. Chưa nhớ hoặc sai là mức 1, nhớ hoặc đúng là mức 3. Mức 2 và 4 thôi dùng; tiến độ cũ vẫn dùng được.
- **Tới hạn tính theo ngày:** từ hẹn trước nửa đêm nay (giờ máy) là của hôm nay. Nhờ vậy số từ không tăng dần trong ngày.

### Độ nhớ

Bốn chấm trên thẻ: Mới gặp, Quen mặt, Thân quen, Thuộc lòng. Thay cho câu "càng dễ càng lâu gặp lại".

- Tự chấm "Nhớ rồi" chỉ lên tới Quen mặt. Trả lời đúng thì lên một bậc. Chưa nhớ hoặc sai thì về Mới gặp.
- Lưu kèm tiến độ trên máy. Từ cũ chưa có bậc: FSRS coi là đã thuộc (`state` 2) thì là Quen mặt, còn lại Mới gặp.
- Sau mỗi thẻ hiện một câu ngắn: "Oke, lát mình kiểm tra nha 👀", "Thân quen rồi ✨", "Không sao, lát nữa gặp lại". Hoàn tác thì trả lại cả bậc.

### Thanh tiến độ

Mỗi lần trả lời xong một thẻ, **thanh trên đầu luôn nhích lên**, kể cả khi sai. [Chủ dự án] Nó đếm thẻ chứ không đếm từ, vì một từ mới cần ít nhất hai thẻ: học rồi kiểm tra. Từ mới tính sẵn là hai thẻ còn lại, nên thanh không bao giờ lùi.

### Âm thanh

Làm đúng và làm sai có tiếng riêng, hiện đại, hợp Gen Z. [Chủ dự án] Phần còn lại là [Đề xuất]:

- **Một gia đình âm:** tiếng gõ mềm như kalimba, hai nốt cho hai người. Đúng thì đi lên, sai thì đi xuống và trầm đục hơn. Không dùng tiếng "bíp", "rè" kiểu máy chơi game cũ.
- **Đúng liên tiếp thì cao dần** theo thang ngũ cung, tối đa năm bậc. Nghe như đang nối combo, và đỡ chán khi nghe cả trăm lần.
- Càng hay gặp thì càng ngắn và nhỏ: lật thẻ chỉ là một tiếng "tóc"; đúng và sai dưới nửa giây; chỉ lúc xong bài mới có giai điệu.
- Tự chấm "Chưa nhớ" không phải làm sai, nên chỉ có tiếng trung tính.
- Tạo bằng Web Audio trong code: không tải file, không nới CSP, không dính bản quyền. Trên iPhone, loại này tôn trọng nút gạt im lặng và không cắt nhạc đang nghe.
- Có nút tắt ở màn học. Mọi tiếng đều kèm dấu hiệu nhìn thấy được.

## 4. Bài hôm nay

Một ngày là **10 từ khác nhau**, không phải 10 lượt chấm. [Đề xuất]

- Một từ tính là xong khi không phải hỏi lại trong lượt này nữa.
- Chọn từ: tối đa 7 từ tới hạn lâu nhất, rồi từ mới cho đủ 10. Hết từ mới thì lấy thêm từ tới hạn, rồi từ đã học để luyện (không đổi lịch ôn).
- Vì vậy lúc nào cũng có ít nhất 3 từ mới, và từ ôn không bao giờ dồn thành núi trước mặt.
- Thoát giữa chừng: nút ghi "Học tiếp, còn 4 từ".
- Đủ 10: **nút lớn biến mất**, chỉ còn nút nhỏ "Học thêm" (thêm 10 từ). Không hiện số từ còn lại ở đâu cả. [Chủ dự án]
- Bấm vào một bài thì học 10 từ của bài đó, cũng tính vào ngày.

## 5. Màn học

```
 ‹  Tiếng Đức
            🔥  Bé Lửa
            12
           (A)(L)
   Bạn xong rồi, còn chờ Linh
   [ Chọc Linh 👉 ] [ Học thêm ]
 ┌───────────┐ ┌───────────┐
 │ ◔👋 Chào  │ │ ◔💞 Gia   │
```

Chuỗi chỉ là lửa và con số, không ghi "ngày liền". Trình đọc màn hình vẫn đọc "Chuỗi 12 ngày".

| Tình huống | Bé Lửa | Câu | Nút |
|---|---|---|---|
| Chưa ai học | Xám, ngủ | | Học 10 từ hôm nay |
| Chưa ai học, sau 20 giờ, chuỗi từ 1 ngày | Xám, run | | Cứu lửa: 10 từ thôi |
| Người kia xong, mình chưa | Cam lam, chờ | Linh xong rồi, chờ bạn đó | Học 10 từ hôm nay |
| Mình xong, người kia chưa | Cam lam, chờ | Bạn xong rồi, còn chờ Linh | Chọc Linh 👉 · Học thêm |
| Cả hai xong | Cười | Xong hôm nay rồi, mai gặp nhé | Học thêm |

- Chưa ghép cặp: lửa của riêng mình, không có hai vòng tròn, xong là cười.
- Bé lớn dần ở các mốc 3, 7, 30, 100 ngày. [Đề xuất]
- Ăn mừng: vừa xong, hoặc người kia vừa xong lúc mình đang mở app, thì lửa phồng lên, hạt màu bung ra, số nhảy.
- **Chọc:** gửi vào chat tin thường "🔥 Giữ lửa với mình nha!", rồi nút thành "Đã chọc ✓" tới hết ngày. Màn hình khóa người kia vẫn chỉ hiện "Bạn có tin nhắn mới". [Chủ dự án giữ nút, câu chữ là đề xuất]
- Bài học: vòng tiến độ quanh hình, bỏ con số.
- Nút Học ở đầu màn chat có thêm ngọn lửa nhỏ và số ngày.
- Chỉ dùng màu sẵn có và hình tự vẽ trong code. Không thêm thư viện, không nới CSP.

## 6. Lửa chung

- Streak là số ngày liền nhau **cả hai** cùng học, tới hôm nay hoặc hôm qua. Ngày tính theo giờ máy mỗi người, đổi ngày lúc 4 giờ sáng (sửa 2026-12-20: trước đó là nửa đêm, làm người học khuya mất chuỗi).
- Thêm loại `streak` vào dữ liệu phòng, mã hóa bằng khóa phòng như `profile`. Nội dung: `{t, from, to}`, là lúc cập nhật, ngày đầu và ngày cuối của chuỗi hiện tại.
- Tính: ngày cuối chung là ngày sớm hơn trong hai `to`, ngày đầu chung là ngày muộn hơn trong hai `from`. Hai chuỗi đều liền mạch nên kết quả đúng mà không cần biết từng ngày.
- `from` không sớm hơn ngày ghép cặp, để người mới không thấy chuyện trước đó.
- Gửi khi vừa xong bài hôm nay và mỗi lần nối mạng, **sau khi** nhận trang đầu tiên.
- Trang đó có cả chuỗi mình từng gửi: gộp các ngày ấy vào máy. Nhờ vậy đổi máy không làm tắt lửa, dù tiến độ từ vựng chưa có bản sao.

### Mối đe dọa

| Kẻ tấn công | Muốn gì | Cách chặn |
|---|---|---|
| Server | Biết bạn học thế nào | Chỉ có bản mã cỡ cố định |
| Server | Tráo chuỗi của hai người, hoặc đổi bản `loc` thành `streak` | AAD gắn người gửi và loại |
| Server | Trả bản cũ | Bản có `t` cũ hơn bị bỏ qua. Mở lại app thì máy chưa nhớ `t`, nên tệ nhất là lửa hiện thiếu ngày |
| Người kia, bằng app đã sửa | Khoe chuỗi giả, hoặc làm hỏng app | Chuỗi chung không bao giờ dài hơn chuỗi của chính mình; sai dạng, ngày ngược hay quá ngày mai thì bỏ |
| Người ngoài cặp | Đọc, ghi chuỗi | Dùng kết nối phòng sẵn có, đã kiểm tra thành viên |

**Không giấu được:** server biết lúc có bản `streak` mới, nên đoán được lúc bạn học xong. Người kia biết hôm nay bạn học chưa. [Chủ dự án chấp nhận điều thứ hai khi chọn lửa chung]

## 7. Kiểm thử

Viết test tấn công trước và chạy để thấy nó hỏng.

- **Đơn vị:** mọi thẻ đều ra bốn đáp án không trùng nghĩa; chọn loại thẻ; lên xuống bậc; tới hạn theo ngày; bài 10 từ; học xong rồi qua vài giờ vẫn không có từ mới nhảy ra; chuỗi chung qua nửa đêm, hai múi giờ, người kia chưa từng học.
- **Tấn công:** tráo người gửi, tráo loại, sửa bản mã; chuỗi giả từ người kia; bản cũ; bản quá lớn; nối mạng bằng máy mới không được xóa chuỗi đang có.
- **E2E:** học đủ 10 từ thì nút lớn mất; chạm và vuốt; hai người cùng học thì lửa cùng sáng; Chọc tới được chat; vừa 375 và 440 px, nền sáng và tối.
- **iPhone thật:** vuốt thẻ không đụng thao tác vuốt mép màn hình.

## 8. Thứ tự làm

Gộp một PR. [Chủ dự án] Làm phần lõi trước, rồi lửa chung (sửa `docs/protocol.md` trước khi viết code), giao diện, âm thanh, cuối cùng là đi thử cả hành trình. Bài học: chỉ gửi thứ tối thiểu, và dữ liệu từ người kia không đáng tin.

## 9. Để người làm tự quyết

Tên hàm và file, đường nét Bé Lửa, câu chữ phụ, thời lượng hiệu ứng. Bản vẽ thử chỉ để tham khảo, không chép code từ đó.
