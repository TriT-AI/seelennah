# Thiết kế: học ngoại ngữ cho hai người

- Ngày: 2026-12-11
- Trạng thái: đã duyệt. Chấm thẻ, màn hình học và cách gửi streak nay theo [bản mới](2026-12-11-study-ux-design.md).

**[Chủ dự án]** là điều chủ dự án đã quyết định. **[Đề xuất]** là điều người viết thiết kế tự chọn, có thể đổi khi duyệt.

## 1. Mục đích

Thêm phần học từ vựng vào Seelennah. Tiếng Đức A1.1 đi trước, sau đó là tiếng Anh và các thứ tiếng khác. [Chủ dự án]

### Bản đầu có

1. Khoảng 850 thẻ tiếng Đức A1.1, danh từ có der/die/das và số nhiều, động từ có ngôi er và Perfekt, ôn bằng FSRS. [Chủ dự án]
2. Nghe phát âm bằng giọng thu sẵn. [Chủ dự án]
3. Streak chung của hai người. [Chủ dự án]
4. Gửi "từ của ngày" cho người kia. [Chủ dự án]
5. Tiến độ khôi phục được khi đổi hoặc mất máy. [Chủ dự án]

### Để sau

Bài ngữ pháp, chấm phát âm, chấm bài bằng AI [Chủ dự án]. Đố nhau, thẻ tự tạo, nhắc học bằng thông báo, dùng offline, gói tiếng Anh [Đề xuất].

Chưa làm offline vì app hiện cần mạng mới mở được, và service worker cố ý không lưu đệm gì.

### Coi là thất bại nếu

- Người kia hoặc server đọc được bạn hay quên từ nào.
- Mất tiến độ khi đổi máy, đổi mã khôi phục hay hủy ghép cặp.
- Câu, ảnh hay file của sách lọt vào repo công khai.

## 2. Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **A. Trên máy, có bản sao mã hóa ở server (đã chọn)** | Đổi máy không mất, streak không lẫn với chat | Thêm API và test tấn công |
| B. Chỉ trên máy, streak gửi bằng tin nhắn ẩn | Không sửa server | Mất máy là mất hết, gây thông báo thừa |
| C. Web học riêng | Không đụng app chat | Phải làm lại đăng nhập và ghép cặp |

[Chủ dự án] chọn A.

## 3. Giao diện

Nút "Học" nằm trên đầu màn chat, cạnh nút Cài đặt, kèm số ngày streak. Người chưa ghép cặp có nút "Học" ở màn chính và thấy streak của riêng mình. Mở phần học không ngắt kết nối chat.

```
 ‹  Học tiếng Đức          🔥 12        Brot              🔊
                                      [ der ] [ die ] [ das ]
 Hôm nay: bạn ✓   Linh chưa                  ↓
 [   Học 10 từ mới · ôn 14   ]        das Brot, die Brote
                                      bánh mì
 1. Chào hỏi         32/48            Ich esse gern Brot.
 2. Gia đình          5/46            [Quên][Khó][Được][Dễ]
 …
```

- **Danh từ:** hiện từ không có mạo từ, chọn der/die/das rồi mới lật. Từ đã gặp thì chọn thêm số nhiều. [Chủ dự án] Chọn sai thì chỉ chấm được Quên hoặc Khó.
- **Từ khác:** bấm để lật, rồi tự chấm.
- der màu lam, die đỏ, das lục, và luôn có chữ đi kèm cho người khó phân biệt màu.
- Mỗi ngày 10 từ mới, theo thứ tự bài. Bấm vào một bài thì học riêng bài đó. [Đề xuất]
- Hết từ cần ôn vẫn luyện thêm được; lượt luyện thêm không đổi lịch ôn.

## 4. Nội dung

Bảy bài: chào hỏi, gia đình, mua đồ, nhà ở, một ngày, thời tiết và sở thích, trường học. Mỗi bài khoảng 120 thẻ, danh từ không quá nửa. [Chủ dự án]

Một thẻ gồm: mã, từ, nghĩa tiếng Việt, câu ví dụ, nghĩa câu ví dụ. Tiếng Đức thêm mạo từ và số nhiều; tiếng Anh sau này thêm phiên âm. Mã thẻ không bao giờ đổi hay dùng lại, vì tiến độ gắn với nó.

**Bản quyền:** sách *Schritte plus Neu 1* chỉ dùng để biết chủ đề, thứ tự và từ cơ bản nào cần có. Nghĩa và ví dụ tự viết. Không chép câu, hình hay danh sách nguyên văn; thêm `*.pdf` vào `.gitignore`. Chủ dự án đọc duyệt thẻ trước khi merge.

Mỗi ngôn ngữ là một file JavaScript tải khi cần. Tải cả ngôn ngữ một lần, để server không biết bạn đang học bài nào.

## 5. Mối đe dọa

| Kẻ tấn công | Muốn gì | Cách chặn |
|---|---|---|
| Server, kẻ lấy được database | Biết bạn học gì, yếu chỗ nào | Chỉ giữ bản mã, tên ô cũng được giấu, cỡ làm tròn 1 KB |
| Người kia trong cặp | Xem tiến độ riêng | Mã hóa bằng khóa riêng, không phải khóa phòng |
| Người dùng khác | Đọc, ghi đè tiến độ | API chỉ lấy người dùng từ phiên đăng nhập |
| Server tráo hoặc trả bản cũ | Làm hỏng tiến độ, streak | AAD gắn với người và ô; gộp dữ liệu nên bản cũ không xóa được bản mới trên máy |
| Người dùng phá | Làm đầy database | Tối đa 100 ô mỗi người, mỗi ô 16.000 ký tự |
| Google, qua giọng đọc của Chrome | Biết bạn học từ nào | Dùng giọng thu sẵn; dự phòng thì chỉ dùng giọng có `localService` |
| Server, qua file âm thanh | Biết bạn nghe từ nào | Cả ngôn ngữ một file, tải một lần |

**Không giấu được:** server biết bạn học ngôn ngữ nào, lúc nào, có bao nhiêu ô.

## 6. Khóa và dữ liệu

### Khóa học

- `studyKey` = 32 byte ngẫu nhiên, tạo ở lần mở phần học đầu tiên, cất trong vault và trong bản sao khóa cùng các khóa phòng.
- Không dùng thẳng `backupKey`: khóa đó đổi theo mã khôi phục, sẽ phải mã hóa lại mọi ô.
- Server đã có `studyKey` trong bản sao thì máy phải dùng khóa đó, không tạo khóa mới. Mọi chỗ ghi hay mở bản sao đều phải giữ nó, nếu không một lần đổi tên cũng làm mất khóa.
- Mất cả mã lẫn máy rồi bắt đầu lại thì mất tiến độ, giống tin nhắn. App xóa các ô cũ không còn mở được.

### Tiến độ, riêng từng người

- Trên máy: IndexedDB, mã hóa bằng khóa không xuất được như vault, nhưng để mục riêng.
- Trên server: bảng D1 `study (user_id, slot, box, version)`, xóa tài khoản thì xóa theo.
- Mỗi bài một ô, thêm một ô ghi những ngày đã học. `slot` = 16 byte HKDF-SHA256(`studyKey`, info `seelennah/study-slot/v1:<tên ô>`).
- Bản mã: XChaCha20-Poly1305 bằng `studyKey`, AAD JSON `["seelennah/study/v1", userId, slot]`, đệm 1 KB.
- **Gộp:** mỗi thẻ giữ bản ôn gần nhất; ngày học thì lấy hợp. Ô trên server không mở được thì báo lỗi, giữ dữ liệu trên máy và không ghi đè.

| API, đều cần đăng nhập | Việc |
|---|---|
| `GET /api/study` | Lấy mọi ô của mình |
| `PUT /api/study/:slot` | Ghi một ô; `version` cũ thì trả 409, máy gộp rồi ghi lại |
| `DELETE /api/study` | Xóa mọi ô của mình |

Máy lấy về khi mở phần học, gửi lên khi xong lượt học hoặc rời màn hình.

### Streak, chung hai người

- Thêm loại `streak` vào dữ liệu phòng, mã hóa bằng khóa phòng như tên gọi. Nội dung: các ngày mình đã học và thời điểm cập nhật; bản cũ hơn bị bỏ qua.
- Chỉ gửi các ngày học **trong phòng này**, để người mới ghép không thấy lịch sử từ trước.
- Một ngày được tính khi ôn từ 10 thẻ, kể cả luyện thêm, ngôn ngữ nào cũng được. [Đề xuất]
- Streak là số ngày liền nhau mà cả hai cùng học, tới hôm nay hoặc hôm qua. Ngày tính theo giờ máy mỗi người, nên hai người ở hai múi giờ vẫn tính được.
- Chỉ gửi khi ngày hôm đó vừa được tính và khi nối lại mạng.

### Từ của ngày

Sau khi lật thẻ, bấm "Gửi cho người ấy", viết thêm một câu nếu muốn. Nó đi như tin nhắn thường: chữ là `📖 das Brot: bánh mì`, thêm trường `word` trong bản mã để máy nhận vẽ thành thẻ. Máy không có thẻ đó thì hiện chữ. Màn hình khóa vẫn chỉ hiện "Bạn có tin nhắn mới".

## 7. Kiểm thử

Sửa `docs/protocol.md` và viết test tấn công trước.

- **Server:** chưa đăng nhập, sai `Origin`, đọc và ghi ô của người khác, ô quá lớn, quá 100 ô, phiên bản cũ; xóa tài khoản xóa hết ô.
- **Mã hóa:** khóa phòng không mở được tiến độ; tráo ô, tráo người, sửa bản mã đều hỏng; streak giả tên người kia bị từ chối.
- **Máy:** server trả bản cũ không làm mất tiến độ; đổi tên, đổi mã khôi phục, ghép cặp vẫn giữ `studyKey`; streak qua nửa đêm và hai múi giờ; không đọc bằng giọng trên mạng.
- **Nội dung:** mã thẻ không trùng, danh từ đủ mạo từ, thẻ đủ nghĩa và ví dụ.
- **E2E:** học 10 thẻ, hai người cùng có streak, đổi máy còn tiến độ; vừa 375–440 px; dò D1 và phòng không thấy từ đã học.
- **iPhone thật:** giọng tiếng Đức trong app trên màn hình chính.

## 8. Thứ tự làm

| PR | Kết quả dùng được | Bài học |
|---|---|---|
| 1. Học thẻ | 350 thẻ, FSRS, nghe, lưu trên máy | Thư viện ngoài và rủi ro chuỗi cung ứng |
| 2. Bản sao | Đổi máy không mất tiến độ | Tách khóa theo người được đọc |
| 3. Streak chung | Đếm ngày cùng học | Metadata lộ điều gì |
| 4. Từ của ngày | Gửi từ trong chat | Không tin dữ liệu từ máy người kia |

## 9. Để người làm tự quyết

Cách nén trạng thái FSRS, tên hàm và file, câu chữ phụ, kiểu dáng theo giao diện sẵn có. Thư viện FSRS là `ts-fsrs` (MIT), khóa phiên bản.
