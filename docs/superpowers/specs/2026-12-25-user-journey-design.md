# User journey và kế hoạch tối ưu

Ngày: 2026-12-25. Trạng thái: **đã duyệt**, gồm cả PR 8 và PR 9. Chủ dự án yêu cầu gom chín phần vào một PR, mỗi phần một commit.

## Kết luận

**Lỗi cần sửa trước tiên: Đăng xuất bị treo, khóa có thể vẫn nằm trên máy.** Thấy trên iPhone giả lập, chưa thử trên máy thật. Xem mục Đăng xuất.

1. **Học và Chat đã gọn.** Vào bài học mất 2 chạm, gửi lời nhớ 1 chạm. Chỉ cần sửa nhỏ.
2. **Tab Việc là chỗ tốn sức nhất.** Người dùng phải nối AI, dán CV và duyệt hồ sơ (khoảng 13 chạm, hai lần rời app) rồi mới thấy tin tuyển dụng đầu tiên. Việc tìm tin thật ra chỉ cần chức danh và nơi làm.
3. **Màn Xem lại có lỗi nặng nhất.** Ô chữ cắt mất cuối đoạn thư, nên người dùng có thể duyệt câu mình chưa thấy. Trang dài 5,5 màn, nút lưu nằm cuối.
4. **Có 4 lỗi giao diện sửa được ngay** mà không đổi luồng: ô thư bị cắt, hai lớp CSS trùng tên, icon bài học mất, hướng dẫn cài app thiếu bước.

Đề xuất: **chỉ hỏi khi thật sự cần, mỗi màn một nút chính**, chia thành 7 PR nhỏ. Hai việc chạm vùng nhạy cảm để riêng, chờ duyệt.

## Đo bằng gì

- iPhone giả lập iOS 27.3 (402×874 pt) trong Xcode, app cài thật lên màn hình chính, server thật chạy trên máy, AI giả.
- Hành trình có sẵn `npm run iphone`: 5/5 đạt. Chạy thêm một lượt soi sâu, cuộn hết từng màn.
- Chiều dài trang và số nút lấy từ cây giao diện iOS, không ước lượng bằng mắt. Số chạm đếm theo hành trình và code.
- Đây là đánh giá của người làm app, **chưa phải thử với người dùng thật**. Các con số ở cột "Đề xuất" là mục tiêu, chưa đo.

Mức nặng: 4 làm sai hoặc chặn việc, 3 gây tốn sức rõ, 2 khó chịu, 1 thẩm mỹ. H1 đến H10 là 10 heuristic của Nielsen:

| | | | |
|---|---|---|---|
| H1 Thấy trạng thái | H2 Nói tiếng người dùng | H3 Kiểm soát, lối thoát | H4 Nhất quán |
| H5 Phòng lỗi | H6 Nhận ra, không phải nhớ | H7 Nhanh cho người quen | H8 Gọn |
| H9 Giúp sửa lỗi | H10 Hướng dẫn | | |

## Người dùng muốn gì

*Intention* là điều họ nghĩ khi mở app. *Goal* là kết quả khiến họ thấy xong việc.

| Ai | Intention | Goal | Xong khi |
|---|---|---|---|
| Người mời | "Mình muốn có chỗ riêng cho hai đứa" | Ghép được với người ấy | Tin đầu tiên tới nơi |
| Người được mời | "Người ấy gửi link, làm sao vào nhanh" | Vào đúng phòng, tin là đúng người | Bốn hình giống nhau |
| Dùng hằng ngày | "Nhớ quá, nhắn một cái" | Người ấy biết mình đang nhớ | Thấy đã gửi |
| Người học | "Học nhanh rồi thôi" | Xong 10 từ, giữ lửa chung | Ngọn lửa sáng |
| Người tìm việc | "Có việc nào hợp mình không" | Nộp được hồ sơ tốt | Đánh dấu Đã nộp |
| Người đồng hành | "Muốn giúp mà không làm phiền" | Đọc thư, động viên đúng lúc | Người kia nhận lời |
| Đổi hoặc mất máy | "Tin cũ còn không?" | Đọc lại được tin cũ | Tin cũ hiện ra |

## Journey: hiện tại và đề xuất

| # | Goal | Hiện tại | Đề xuất | Bớt nhờ đâu |
|---|---|---|---|---|
| 1 | Cài app (iOS 27) | 5 chạm, app ghi 4 | 5 chạm, ghi đúng 5 | iOS không cho bớt; chỉ sửa hướng dẫn |
| 2 | Đăng ký tới tin đầu tiên | 13 chạm, 2 lần Face ID | 11 chạm. Nếu duyệt PR 8: 10 chạm, 1 lần Face ID | Tự đặt con trỏ vào ô tên; bấm "Tôi mời" là thấy mã |
| 3 | Mở app, gửi lời nhớ | 2 chạm, 1 lần Face ID | Giữ | Đã tối thiểu |
| 4 | Vào bài học | 2 chạm | Giữ | Đã tối thiểu |
| 5 | Thấy tin tuyển dụng đầu tiên | 13 chạm, 2 lần rời app | **3 chạm, không rời app** | Không đòi AI và CV trước |
| 6 | Từ một tin tới Đã nộp | 14 chạm, cuộn 5,5 màn | **7 chạm**, cộng 1 cho mỗi chỗ cần kiểm tra | Gộp bước không có quyết định, chia sẻ hai file một lần |
| 7 | Xem lại một bản soạn | 5,5 màn | Tối đa 2 màn | CV gập lại, chạm mới sửa |
| 8 | Lướt 5 tin | 4,6 màn, 39 chỗ bấm | Khoảng 1,5 màn, 1 chỗ bấm mỗi tin | Thẻ gọn, chi tiết ở màn riêng |

### Journey 5 vẽ ra

```
Hiện tại   Việc → Nối AI (rời app lấy token) → Dán CV (rời app lấy chữ)
                → AI đọc → Duyệt hồ sơ → Kể chuyện → Tổng quan → Tìm việc hợp → Tìm → Tin

Đề xuất    Việc → gõ chức danh → Tìm → Tin
                                        ├─ Lưu tin           không cần gì thêm
                                        └─ Soạn CV và thư    lúc này mới hỏi AI và CV,
                                                             xong quay lại đúng tin đó
```

### Journey 6 vẽ ra

```
Hiện tại   Soạn → Đọc tin → Đúng → Tiếp → Dùng chuyện này → Viết → [cuộn 5,5 màn] Đã xem xong
           → Thư PDF → Chia sẻ → CV PDF → Chia sẻ → quay lại → Đã nộp

Đề xuất    Soạn → Đúng → Viết với chuyện này → Đã xem xong → Xem thư và CV → Chia sẻ cả hai → Đã nộp
```

Hai bước **không** được bỏ dù tốn chạm:

- **"Đúng"** ở màn Họ cần gì. AI chỉ đoán, người dùng mới là người xác nhận (bài 19).
- **"Đã xem xong"**. Đây là chữ ký của người dùng cho nội dung AI viết.

## Phân tích từng màn

### Xem lại (nặng nhất)

![Xem lại: đầu trang, giữa, cuối thư, cuối trang](2026-12-25-user-journey-anh/xem-lai.jpg)

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| Ô chữ tối đa 14 dòng, đoạn dài bị cắt cuối (ảnh 3, "wünsche ich mir von meinem…"). Người dùng ký vào chữ chưa thấy | H5 | 4 | Ô cao theo chữ, như ô soạn tin ở Chat |
| 5,5 màn, 735 chữ. "Đã xem xong, lưu" và xem PDF ở tận cuối | H7, H8 | 3 | Thanh dính đáy; CV gập theo mục |
| "AI viết thêm" rồi ngay dưới "AI viết thêm, không có nguồn". Ô kỹ năng lặp câu này 3 lần | H8 | 3 | Một nhãn mỗi đoạn |
| Đầu trang nói "chữ tô vàng cần kiểm tra", nhưng chỗ AI tự thêm chỉ có chữ xám, không có gì vàng | H1, H4 | 3 | Tô cùng một màu cho mọi chỗ cần xem |
| "Trang trọng" vỡ thành hai dòng | H8 | 1 | Bớt lề ngang của nút |
| "CV: 411/9000 byte" | H2 | 2 | Chỉ hiện khi gần đầy: "CV gần quá dài" |

**Cẩn thận với thanh dính đáy.** Nếu nút lưu luôn sẵn ngay từ màn đầu, người dùng dễ bấm mà không đọc. Vì vậy nút ghi **"Xem chỗ cần kiểm tra (3)"**, mỗi chạm nhảy tới chỗ kế tiếp. Đi hết mới đổi thành **"Đã xem xong"**.

### Tab Việc: lần đầu và tổng quan

![Kết nối AI, CV, tổng quan, cuối tổng quan](2026-12-25-user-journey-anh/viec-dau.jpg)

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| Màn đầu tiên đòi "Địa chỉ AI", "Token", "Tên model" trước khi cho thấy lợi ích gì | H2, H6 | 4 | Màn đầu là ô tìm việc. AI hỏi sau |
| Chọn OpenAI xong vẫn phải tự gõ tên model | H6 | 3 | Điền sẵn model gợi ý, sửa được. Ẩn địa chỉ khi đã chọn nhà cung cấp |
| CV chỉ nhận .txt, .md. Hầu như không ai có CV dạng này trên iPhone | H2 | 3 | Tạm: chỉ cách chép chữ từ PDF. Lâu dài: PR 9 |
| Hai nút đen ngang nhau ở tổng quan | H8 | 3 | Một nút chính, đổi theo việc đang dở |
| "Đã kể 1/3 chuyện, 1/12 lượt" | H2 | 2 | "Kể thêm 2 chuyện để thư hay hơn" |
| "Sửa hồ sơ", "Sửa CV", "Hỏi thêm", "Đổi AI" cùng cấp với việc chính | H8 | 2 | Gom vào một dòng "Hồ sơ của bạn" |
| Hồ sơ đọc lại nguyên văn bên dưới, trang dài 1,9 màn | H8 | 2 | Chuyển vào "Hồ sơ của bạn" |
| Chữ trong danh sách lệch lên trên, hàng cao 64 pt thay vì 53 | H4 | 2 | Lỗi CSS, xem PR 2 |
| Hỏi thêm: AI thấy đủ thì tự về tổng quan, không nói gì | H1 | 3 | "Đủ chuyện rồi" kèm nút về |

"Seelennah không đọc, không lưu CV" chưa chính xác: server có giữ CV **dạng bản mã**. Nên viết: "Seelennah chỉ giữ bản mã, không đọc được."

### Tìm việc và Theo dõi

![Form, sau khi bấm Tìm, một thẻ tin, theo dõi](2026-12-25-user-journey-anh/tim-viec.jpg)

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| Bấm Tìm xong màn gần như đứng yên (ảnh 1 và 2). Tin đầu nằm dưới mép | H1 | 4 | Thu form thành một dòng, cuộn tới "5 tin" |
| Mỗi tin cao khoảng 650 pt, 7 chỗ bấm. 30 tin là hơn 20 màn | H7, H8 | 3 | Thẻ 3 dòng: chức danh; công ty và nơi; nhãn. Chạm để mở chi tiết |
| "Chức danh trong hồ sơ" và "Chức danh muốn tìm" nói cùng một điều | H8 | 2 | Một ô, gợi ý nằm dưới |
| Chấm AI xong danh sách không xếp lại | H7 | 3 | Xếp theo điểm, cho đổi về mới nhất |
| Theo dõi: 5 nút mỗi thẻ, nút xóa đỏ to nhất nhì và không hỏi lại | H5, H8 | 3 | Còn "Soạn" và "Đã nộp". Phần còn lại vào chi tiết. Xóa thì cho hoàn tác |
| Nhãn nhóm thụt vào và nhạt hơn nhãn khác | H4 | 2 | Lỗi CSS, xem PR 2 |

Thẻ mới:

```
┌──────────────────────────────────┐
│ Senior Backend Developer      86 │   điểm chỉ có sau khi chấm
│ Beispiel GmbH · Berlin           │
│ Từ xa · Hôm qua                ♡ │   ♡ là lưu, một chạm
└──────────────────────────────────┘
```

### Soạn hồ sơ và Xuất file

![Danh sách, chi tiết, xuất file, cuối trang](2026-12-25-user-journey-anh/xuat-file.jpg)

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| Bốn nút PDF và Word ngang hàng. Muốn nộp phải làm thư và CV riêng | H7 | 3 | Nút chính "Xem thư và CV", rồi "Chia sẻ cả hai". Word thành dòng phụ |
| "Sửa thông tin liên hệ" to hơn nút xuất file | H8 | 2 | Thành dòng nhỏ có tên và email đang dùng |
| Xuất xong không ai hỏi "Đã nộp chưa". Người dùng phải tự nhớ quay lại Theo dõi | H1, H6 | 3 | Hỏi ngay sau khi chia sẻ |
| "Mở" và "Chi tiết" khó phân biệt | H6 | 2 | Chạm cả thẻ để mở. "Xem tin" ở trong |
| "Gửi thư cho Bình đọc", "Gửi CV cho Bình đọc" | H8 | 1 | Một nút "Nhờ Bình đọc", chọn sau |

### Cài app và đăng ký

![Hướng dẫn cài và bảng chia sẻ thật của iOS 27](2026-12-25-user-journey-anh/cai-app.jpg)

![Tên, mã khôi phục, đổi máy, trang chủ](2026-12-25-user-journey-anh/dang-ky.jpg)

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| Bước 3 vẽ "···", nhưng nút thật là mũi tên xuống "View More". Ngay trên nó lại có nút "···" khác tên "More", bấm vào là lạc | H2, H5 | 4 | Đổi icon thành mũi tên xuống |
| Thiếu bước cuối "Thêm", nên "4 chạm" là sai | H1 | 3 | Thêm bước 5 |
| "Đã cất" là nút đen, bấm được ngay dù chưa chép mã | H5 | 3 | "Sao chép" là nút chính tới khi đã chép. "Đã cất" vẫn bấm được cho người chép tay |
| "Tôi mời" mở một màn trung gian, phải bấm thêm "Tạo mã mời" | H7 | 2 | Hiện mã luôn |
| Vòng tròn của mình luôn cam ở trang chủ, ghép xong có thể thành xanh | H4 | 1 | Trước khi ghép dùng màu trộn, vì màu thật chỉ biết khi có hai người |

Giữ "Thêm vào MH chính": đó có vẻ là đúng chữ Apple dùng. Cần chạy máy ảo tiếng Việt để đối chiếu cả "Xem thêm" và "Thêm".

### Học (dùng làm mẫu)

![Tổng quan, cuối trang, từ mới, kiểm tra nhanh](2026-12-25-user-journey-anh/hoc.jpg)

Màn này làm đúng điều các màn khác thiếu: một nút chính, thấy ngay hôm nay cần làm gì, chữ ngắn, nút nằm trong tầm ngón cái.

Lỗi duy nhất đáng kể: bài 4, 5, 6 **mất icon** (H4, mức 2). Bảng icon trong `Study.tsx` còn ghi `de-wohnen`, `de-alltag`, `de-wetter`, trong khi bài học đã đổi thành `de-wohnung`, `de-tag`, `de-freizeit`.

### Chat

![Chat, quậy máy, lời nhớ, cài đặt](2026-12-25-user-journey-anh/chat.jpg)

Ô soạn, bong bóng và màu hai người rõ ràng. Cần sửa nhỏ:

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| Bảng Lời nhớ lần đầu: chạm một câu là **gửi ngay**, nhưng chữ chỉ nói "Lần sau bấm 💗 là gửi luôn" | H5 | 3 | "Chạm để gửi. Lần sau bấm 💗 là gửi luôn câu này." |
| "Máy này: cho quậy" là công tắc nhưng trông như nút gửi, phải có thêm dòng giải thích bên dưới | H4 | 2 | Công tắc "Cho Bình quậy máy này", bỏ dòng giải thích |
| Icon chân mèo khó đoán là gì khi chưa bấm | H6 | 1 | Giữ, vì đúng tinh thần vui của app. Hỏi người dùng thử trước khi đổi |
| "Khoảng cách" chỉ là dòng chữ nhỏ cạnh tên. Cả vùng giữa đầu trang đều bấm được, nhưng không có dấu hiệu | H6 | 1 | Khi chưa bật, ghi "Bật khoảng cách" |

### Cài đặt và ghép lại

![Hỏi hủy ghép, cặp đã hủy, đặt lại passkey, nhập mã mời](2026-12-25-user-journey-anh/cap.jpg)

| Thấy gì | H | Mức | Sửa |
|---|---|---|---|
| "Hủy ghép cặp" nằm sát các công tắc dùng hằng ngày. Có hỏi lại nên không mất dữ liệu ngay | H5 | 2 | Dời xuống nhóm riêng cuối trang, cùng "Xóa tài khoản" |
| "Passkey đọc được tin ở máy mới." là trạng thái nhưng trông như một dòng bấm được | H4 | 2 | Ghi "Đọc tin ở máy mới", bên phải là "Đã bật" |
| "Đặt lại passkey" chỉ nói hậu quả, không nói khi nào cần | H2, H10 | 2 | "Dùng khi mất máy hoặc nghi có người vào được." |
| "Khôi phục" cặp đã hủy cần cả hai đồng ý, nhưng thẻ không nói trước | H1 | 2 | Thêm "Cần người ấy đồng ý" |
| Nút "Tiếp tục" bị tắt ở màn nhập mã gần như không thấy | H1 | 1 | Dùng cùng kiểu tắt như màn Đặt lại passkey |

### Đăng xuất (mức 4)

Bấm Đăng xuất, nút mờ đi rồi đứng yên. Khoảng một phút sau vẫn vậy.

- **Đã biết:** server nhận lệnh và trả 200. Sau đó app không về màn chào.
- **Đọc code** (`Settings.tsx`): app lần lượt gọi server, tắt thông báo đẩy, **rồi mới** xóa khóa trên máy. Bước nào treo thì các bước sau không chạy.
- **Nghi nhất, chưa chứng minh:** bước tắt thông báo không bao giờ trả lời trên máy giả lập. Code có bắt lỗi, nhưng treo thì không phải lỗi.

**Vì sao nặng.** Người đăng xuất trước khi đưa máy cho người khác tin rằng khóa đã mất. Nếu treo ở bước tắt thông báo thì khóa vẫn còn nguyên trên máy.

**Sửa:** xóa khóa trước, việc phụ làm sau và có giới hạn thời gian. Bài học chung: bước bảo vệ người dùng không được đứng sau một bước có thể treo. Xóa tài khoản cũng gọi bước tắt thông báo, cần soi cùng lúc.

## Ba cách làm

| | Làm gì | Được | Mất |
|---|---|---|---|
| A. Vá từng màn | Sửa lỗi và chữ, giữ nguyên luồng | Ít rủi ro nhất | Tìm việc vẫn 13 chạm |
| **B. Hỏi khi cần** (đề xuất) | Giữ các màn đang có, đổi thứ tự và gộp bước thừa | Đạt gần hết mục tiêu, không đụng server hay mã hóa | Phải sửa nhiều test hành trình của tab Việc |
| C. Làm lại tab Việc | Một bảng duy nhất từ tin tới nộp | Gọn nhất | Viết lại gần hết, bỏ phí phần đã kiểm |

Chọn B vì chỗ tốn sức nằm ở **thứ tự hỏi**, không nằm ở việc thiếu tính năng.

## Kế hoạch

Mỗi PR tự đứng được, theo thứ tự này. Mỗi PR đều chạy `npm test`, `npm run e2e`, `npm run typecheck`, `npm run iphone`.

### PR 1. Đăng xuất phải xóa khóa
- Viết test cho bước tắt thông báo treo mãi, thấy khóa còn trên máy (test hỏng), rồi sửa thứ tự.
- Tìm đúng bước gây treo. Thử trên iPhone thật.

**Đạt khi:** khóa bị xóa dù mọi bước khác treo; màn chào hiện trong vài giây.

### PR 2. Sửa lỗi thấy ngay
- Ô chữ ở Xem lại cao theo nội dung; bỏ nhãn nguồn lặp.
- Tách tên lớp `.jobs__list` và `.jobs__group` đang khai báo hai lần trong `jobs.css`.
- Sửa icon bài 4, 5, 6. Thêm test: bài nào cũng phải có icon.
- Hướng dẫn cài iOS 27: đúng icon, đủ 5 bước.
- Bấm Tìm xong thì cuộn tới kết quả.
- Báo cáo `npm run iphone` ghi thêm chiều dài mỗi màn, để PR sau so được.

**Đạt khi:** không ô chữ nào bị cắt với đoạn 900 ký tự; hàng danh sách đều nhau; ảnh cài app khớp bảng chia sẻ thật.

### PR 3. Tìm việc không cần AI
- Màn đầu của tab Việc là ô chức danh và nơi. AI, CV chỉ hỏi khi chấm điểm hoặc soạn, xong quay lại đúng tin.
- Chọn nhà cung cấp thì điền sẵn model. Sửa câu về lưu CV.
- Tổng quan còn một nút chính và dòng "Hồ sơ của bạn".

**Bảo mật:** `POST /api/jobs/search` vẫn chỉ nhận chức danh, nơi, cờ từ xa, và vẫn đòi đăng nhập. Server không biết thêm gì. Test: gọi tìm khi chưa có hồ sơ thì thân yêu cầu không có trường nào khác.

**Đạt khi:** tài khoản mới thấy tin đầu tiên sau 3 chạm.

### PR 4. Thẻ tin gọn
- Thẻ 3 dòng, màn chi tiết tin, xếp theo điểm sau khi chấm.
- Theo dõi còn hai nút mỗi thẻ; xóa có hoàn tác.

**Đạt khi:** 5 tin vừa 1,5 màn; mỗi thẻ có tối đa 2 chỗ bấm.

### PR 5. Xem lại và xuất file
- Thanh dính đáy nhảy tới từng chỗ cần kiểm tra. CV gập theo mục.
- Xem cả hai PDF rồi chia sẻ một lần. Sau đó hỏi "Đã nộp chưa?".

**Ràng buộc:** vẫn vẽ đúng file sẽ chia sẻ (bài 22). Không thêm trường vào bản soạn, vì máy còn chạy bản app cũ sẽ không đọc được. Câu hỏi "Đã nộp" vì vậy chỉ dựa vào tin đang mở trong phiên đó.

**Đạt khi:** Xem lại tối đa 2 màn; không thể bấm "Đã xem xong" khi còn chỗ chưa xem; hai file ra trong một lần chia sẻ.

### PR 6. Soạn ít bước hơn
- Bấm "Soạn" là AI đọc tin luôn. Dòng "Tin này sẽ gửi tới AI của bạn" nằm ngay cạnh nút, để người dùng biết trước khi bấm.
- Chọn chuyện và viết gộp một màn: chuyện AI đề xuất được chọn sẵn, đổi được, nút ghi "Viết với chuyện này".

**Đạt khi:** từ tin tới Đã nộp còn 7 chạm (chưa tính số chỗ cần kiểm tra); chưa bấm "Đúng" thì giả thuyết không vào prompt.

### PR 7. Ghép cặp, Chat, Cài đặt, câu chữ
- "Tôi mời" hiện mã luôn, "Gửi link cài app" nằm bên dưới. Mã chỉ sống 10 phút nên phải tự làm mới khi hết hạn. "Sao chép" là nút chính ở màn cất mã. Tự đặt con trỏ vào ô tên.
- Sửa câu chữ theo bảng dưới và các điểm ở mục Chat, Cài đặt.

### Hai việc phải duyệt riêng

**PR 8. Bớt một lần Face ID khi đăng ký.** Lấy khóa PRF ngay lúc tạo passkey, thay vì quét lần hai.
- *Kẻ tấn công:* người chiếm được iCloud của bạn. Nếu bản sao được bật sẵn, họ đọc được tin cũ.
- *Vì vậy:* `docs/protocol.md` bắt người dùng phải tự bật. PR này **giữ nguyên nút "Bật"**. Khóa chỉ nằm trong bộ nhớ tới lúc bấm, bấm "Để sau" thì xóa.
- Cần sửa `docs/protocol.md` trước và thử trên iPhone thật: có máy không trả khóa lúc tạo, khi đó quay về cách cũ.

**PR 9. Nhận CV dạng PDF.**
- *Kẻ tấn công:* người đưa cho bạn một PDF độc, ví dụ "mẫu CV đẹp". pdf.js từng có lỗ hổng chạy mã (CVE-2024-4367). Chạy được mã trong app là đọc được tin nhắn.
- *Hướng chặn:* đọc trong worker riêng, tắt eval, giới hạn cỡ và số trang, chỉ lấy chữ, hiện cho người dùng sửa trước khi lưu. Worker cùng nguồn chưa phải là hộp cát, nên cần thiết kế riêng trước khi viết code.

## Câu chữ

Giữ giọng hiện có: ngắn, thân, không khoe kỹ thuật. Cảnh báo riêng tư có thể rút gọn nhưng không bỏ ý.

| Ở đâu | Đang ghi | Đổi thành | Vì sao |
|---|---|---|---|
| Cài app | 4 chạm, khoảng 10 giây | 5 chạm, chưa tới một phút | Đúng số bước, không hứa quá |
| Nối AI | Seelennah không đọc, không lưu CV | Seelennah chỉ giữ bản mã, không đọc được | Đúng thực tế |
| Nối AI | Token | Khóa API (token) | Khớp chữ trên trang nhà cung cấp |
| CV | Lưu CV | Lưu và để AI đọc | Báo trước CV sắp gửi đi |
| Hỏi thêm | Chuyện 0/3 · lượt 0/12 | Chuyện 1 trong 3 | Bỏ ngôn ngữ hệ thống |
| Tổng quan | Hỏi thêm | Kể thêm chuyện | Người dùng kể, không phải hỏi |
| Tìm | Chấm bằng AI | Xếp theo độ hợp | Nói kết quả, không nói công cụ. Dòng báo gửi AI vẫn giữ |
| Xem lại | Chữ tô vàng cần kiểm tra. Bạn sửa thì bạn chịu trách nhiệm. | Kiểm tra chỗ tô vàng trước khi gửi. | Câu cũ nghe như đổ lỗi |
| Xem lại | AI viết thêm, không có nguồn. | AI tự thêm. Đúng thì giữ. | Nói luôn phải làm gì |


## Mục tiêu, giới hạn

- **Mục tiêu:** các con số ở bảng Journey, đo lại bằng cùng cách trên iPhone giả lập.
- **Không làm:** tính năng mới, đổi mã hóa (ngoài PR 8), đổi màu và phong cách chung, bỏ bước xác nhận của người dùng.
- **Coi là hỏng nếu:** bớt được chạm nhưng người dùng gửi dữ liệu đi mà không biết, hoặc ký vào chữ chưa đọc.
- **Giữ:** gói Cloudflare miễn phí, CSP hiện tại, vừa màn 375 đến 440 px.

## Chưa kiểm được

- iPhone thật: Face ID, rung, camera quét mã, thông báo đẩy, bàn phím tiếng Việt.
- Hộp "Việc mới" của Tự động (cần dữ liệu đã niêm phong) và chất lượng chữ của AI thật.
- Bật khoảng cách, cảnh bị quậy, màn đăng nhập lại và khôi phục: lượt chụp không tới được, mới chỉ đọc code.
- Nền tối, cỡ chữ lớn, VoiceOver, máy rộng 375 px.
- Thẻ "Bật passkey trước đã" hiện sẵn ở màn đăng ký. Có thể chỉ do máy giả lập, phải xem trên máy thật rồi mới kết luận.
- Người dùng thật. Sau PR 3 nên nhờ một người chưa biết app tìm một tin và quan sát, không chỉ dẫn.
