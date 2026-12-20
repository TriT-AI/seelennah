# Thiết kế bổ sung: viết hồ sơ có hồn, và người ấy đồng hành

- Ngày: 2026-12-18
- Trạng thái: đã duyệt (2026-12-18)
- Bổ sung cho [thiết kế Tìm việc](2026-12-18-tim-viec-design.md). Thay phần "Soạn hồ sơ ứng tuyển" của PR 2 và thêm PR 5.

**[Chủ dự án]** là điều chủ dự án đã quyết định. **[Đề xuất]** là điều người viết thiết kế tự chọn, có thể đổi khi duyệt. **[Chưa chứng minh]** là giả thuyết của app, chưa có nghiên cứu nào xác nhận.

## 1. Mục đích

Hồ sơ app tạo ra phải đúng chuẩn và chuyên nghiệp, nhưng cũng phải khiến nhà tuyển dụng thấy người viết hiểu họ, thấu hiểu vấn đề của họ, và là một con người thật chứ không chỉ là một ứng viên giỏi trong cả nghìn ứng viên. Nội dung không mang dấu hiệu quen của văn do AI viết. [Chủ dự án]

Điểm riêng của Seelennah là sự kết nối và yêu thương: người dùng tìm việc không đơn độc, người ấy có thể đồng hành. [Chủ dự án]

### Coi là thất bại nếu

- Hồ sơ nói điều không có trong CV hay câu trả lời của người dùng.
- Thư đọc như mẫu: ai nộp cũng viết được, thay tên công ty là xong.
- Ấm áp thành sến hoặc khoa trương, trái với văn hóa công sở Đức vốn kiệm lời.
- Bản nháp hay tiến độ tìm việc tới người ấy khi người dùng chưa chủ động gửi.

## 2. Điều thị trường cho thấy

Đã khảo sát ngày 2026-12-18; phần lớn nguồn là khảo sát của hãng bán dịch vụ CV nên phải đọc dè dặt.

| Quan sát | Hệ quả cho app |
|---|---|
| Ở Đức, [81,6% HR đã nhận hồ sơ do AI viết](https://www.jobseeker.com/de/lebenslauf/artikel/bewerbungstrends-einstellungsstatistiken). Họ nhận ra qua thiếu cá nhân hóa (61,1%) và văn quá trơn (59,8%). | Vấn đề là sự chung chung. Cá nhân hóa thật và giọng riêng quan trọng hơn việc giấu AI. |
| [89% nhà tuyển dụng Anh và Ireland nói đã loại nhầm người thật vì tưởng AI viết](https://www.cityam.com/should-you-use-ai-for-job-applications-heres-what-uk-hiring-managers-think/). | Văn quá mượt cũng có hại. Cần nhịp và chi tiết như người. |
| [Thư viết riêng cho vị trí được gọi lại nhiều hơn 53%](https://resumegenius.com/blog/cover-letter-help/cover-letter-statistics) so với không thư (thí nghiệm 7.287 đơn của ResumeGo). | Cá nhân hóa theo vị trí là thứ đáng đầu tư nhất. |
| Ở Đức, [54% HR nói thư gần như không còn trọng lượng](https://t3n.de/news/schatten-ki-personalabteilung-bewerbungen-aussortiert-1768003/); người đọc lướt 30–60 giây và [hiếm khi sang trang hai](https://www.stepstone.de/magazin/artikel/bewerbungsschreiben-tipps-und-muster). | Thư ngắn, một trang, câu đầu phải có nội dung. CV vẫn là phần chính. |
| [Zety: 9% muốn đọc động lực](https://zety.com/blog/cover-letter-expectations); ResumeLab: 63%. Không có nghiên cứu về cảm xúc hay tính chân thật. | **[Chưa chứng minh]** Cảm xúc là cược của app. Giữ nó ở mức nhỏ, cụ thể, và đo được qua phản hồi người dùng. |
| [Bot tự nộp hàng loạt](https://blog.loopcv.pro/is-it-safe-to-auto-apply/amp/) vi phạm điều khoản LinkedIn và làm nhà tuyển dụng ngập đơn. | Không làm tự nộp. Mỗi đơn do người dùng chọn và duyệt. |
| Công cụ mã nguồn mở dùng khóa riêng ([Resume Matcher](https://github.com/srbhr/resume-matcher), ResumeLM, CV Studio) gần app nhất về riêng tư. | Khác biệt của mình: đồng bộ mã hóa đầu cuối giữa các máy, tin việc hằng ngày, chuẩn tiếng Đức, người ấy đồng hành. |

## 3. Nguyên tắc viết

1. **Sự thật trước.** Mọi câu trong hồ sơ truy được về CV hoặc câu trả lời. Chỗ thiếu thì để trống và hỏi, không bịa. [Chủ dự án]
2. **Ấm áp bằng sự chính xác.** Nhà tuyển dụng thấy mình được hiểu khi thư nói đúng vấn đề của họ và đưa một chuyện thật chứng minh người viết giải được nó. Không dùng tính từ đam mê. [Đề xuất]
3. **Giọng của chính người dùng.** Dùng mẫu chữ họ tự viết (hỏi ở PR 1) để khớp nhịp câu và độ trang trọng. [Đề xuất]
4. **Người dùng chịu trách nhiệm.** App không hứa qua mặt công cụ nhận diện và không giấu việc dùng AI. Nếu tin tuyển dụng yêu cầu khai báo, app nhắc người dùng. [Đề xuất]

## 4. Quy trình soạn một hồ sơ (PR 2)

1. **Đọc tin tuyển dụng.** AI rút: vai trò, yêu cầu bắt buộc, dấu hiệu văn hóa, ngôn ngữ, và 2 đến 3 **giả thuyết về nỗi đau** của công ty (vì sao tuyển lúc này, sáu tháng đầu cần đạt gì). Đánh dấu rõ là suy đoán.
2. **Người dùng xác nhận.** Màn hình hỏi "Tôi đoán họ đang cần X, đúng không?"; sửa hoặc bỏ từng giả thuyết. Chỉ giả thuyết đã xác nhận mới được dùng.
3. **Chọn bằng chứng.** AI đề xuất 1 chuyện từ câu trả lời của người dùng khớp nhất với giả thuyết; người dùng đổi được.
4. **Viết dưới dạng dữ liệu có cấu trúc**, không viết bố cục. Mẫu của app dựng PDF và DOCX, nên hồ sơ luôn đồng nhất và đúng chuẩn.
5. **Bộ kiểm tra** (mục 5) quét. Có lỗi thì bắt viết lại, tối đa 2 lần; còn lỗi thì hiện cho người dùng sửa tay.
6. **Người dùng xem và sửa**, mỗi mục ghi nguồn (từ CV, từ câu trả lời, AI viết thêm), rồi mới xuất.

Bản đầu chỉ dùng chữ của tin tuyển dụng. **Không** tải trang web công ty (thêm bề mặt SSRF và dữ liệu bên thứ ba). Người dùng có thể dán thêm đoạn "Über uns" hay tin tức họ tìm được. [Đề xuất]

### Cấu trúc thư "Vấn đề, Bằng chứng, Con người"

Tối đa một trang A4, khoảng 250 đến 330 chữ, theo DIN 5008. [Đề xuất]
1. Mở bằng một nhận xét cụ thể về vấn đề của họ. Không mở bằng "hiermit bewerbe ich mich".
2. Một chuyện thật có số liệu chứng minh giải được vấn đề đó.
3. Hai ba câu về lý do công việc này có ý nghĩa với người viết.
4. Kết bằng bước tiếp theo cụ thể.

Mức ấm áp có ba nấc (khách quan, ấm, riêng tư); mặc định là "ấm", xưng "Sie". Người dùng đổi được và xem trước cả ba nấc. [Đề xuất]

## 5. Bộ kiểm tra văn phong

Viết bằng code, chạy sau mỗi lần AI viết, không dựa vào việc dặn AI. [Đề xuất]

**Thư (đoạn văn liền):** cấm gạch ngang dài và ngắn (— –), gạch đầu dòng và bullet, emoji, chữ đậm hay nghiêng, ngoặc đơn xen ngang, dấu hai chấm dẫn danh sách, "không chỉ X mà còn Y" (`nicht nur … sondern auch`), ba ý liệt kê liền nhau lặp lại, các cụm sáo rỗng theo ngôn ngữ (Đức: `hiermit bewerbe ich mich`, `leidenschaftlich`, `spannende Herausforderung`, `teamfähig`, `dynamisch`; Anh: `delve`, `leverage`, `passionate`, `thrilled`). Độ dài câu phải có biến thiên; không quá 3 câu liên tiếp cùng độ dài. Danh sách cấm là dữ liệu có phiên bản, vì thói quen của AI đổi theo thời gian.

**CV (kiểu Đức, theo thời gian ngược):** một cột chữ thật, cột ngày bên trái và nội dung bên phải bằng thụt lề, không dùng bảng thật, không ảnh chữ. Khoảng thời gian viết `03/2021 bis 06/2024` (Anh: `03/2021 to 06/2024`), không dùng gạch. Thành tích viết thành câu ngắn có số liệu, không bullet. Ảnh là tùy chọn, mặc định không có.

Bộ kiểm tra trả danh sách lỗi `{ rule, position, text }`. Người dùng thấy các chỗ bị đánh dấu.

## 6. PR 5: Người ấy đồng hành

Tùy chọn hoàn toàn, chỉ có khi người dùng đã ghép cặp. Mọi thứ đi như tin nhắn thường trong phòng, mã hóa bằng khóa phòng. Người ấy **chỉ thấy điều bạn chủ động gửi**. [Đề xuất]

1. **Gửi bản nháp xin góp ý.** Nút "Gửi cho người ấy đọc" trên thư hoặc CV nháp. Tin mang trường `draft` trong bản mã (loại, tên vị trí do bạn gõ, nội dung), như cách phần Học gửi trường `word`. Người ấy thấy thẻ, đọc, và góp ý bằng tin nhắn thường. Không sửa chung, không đồng bộ.
2. **Báo tin vui nhỏ.** "Hôm nay mình đã nộp một đơn" gửi không kèm tên công ty hay nội dung, chỉ có ngày và số đơn. Chuỗi ngày chăm chỉ chung dùng cùng cách tính ngày như streak phần Học.
3. **Lời động viên.** Người ấy gửi câu chọn sẵn hoặc tự viết gắn với một đơn đã nộp. Dùng khung giống "lời nhớ" đã có.
4. **Không tự chia sẻ.** Không có công tắc "luôn chia sẻ". Máy nhận coi mọi trường là dữ liệu không đáng tin: chỉ hiện dạng văn bản, giới hạn độ dài, bỏ qua trường lạ (bài học đã có ở phần "Từ của ngày").

**Giới hạn mới:** server thấy có tin kích thước lớn hơn bình thường khi gửi bản nháp; nội dung vẫn mã hóa. Người ấy đọc được bản nháp đã gửi và có thể chép đi. Thông báo đẩy vẫn chỉ nói "Bạn có tin nhắn mới".

**Chưa làm:** sửa chung bản nháp, người ấy xem tiến độ mà bạn không gửi, xếp hạng hay so sánh số đơn.

## 7. Thứ tự và phạm vi

| PR | Thay đổi so với thiết kế gốc |
|---|---|
| 1 Hồ sơ | Bổ sung chủ đề hỏi: chuyện tự hào, động lực, điều không nhượng bộ, mẫu giọng viết (đã làm ở Task 3). Không đổi gì khác. |
| 2 Soạn hồ sơ | Thay bằng mục 4 và 5 của bản này. Không tách ô `voice`: mẫu giọng viết vẫn nằm trong `answers`, prompt dặn AI nhận ra nó [Đề xuất]. Thêm ô `contact`, `drafts` và `draft:<id>`. |
| 3, 4 | Không đổi. |
| 5 Người ấy đồng hành | Mới, mục 6. Làm sau cùng. |

## 8. Kiểm thử bổ sung

- **Bộ kiểm tra văn phong:** mỗi luật có một ca bắt được và một ca không báo nhầm; thư mẫu tiếng Đức và Anh do con người viết không bị báo lỗi vô lý; ký tự ä ö ü ß nguyên vẹn.
- **Sự thật:** AI trả mục không có trong CV hay câu trả lời thì bị đánh dấu "AI viết thêm"; hồ sơ có số liệu không có trong dữ liệu người dùng thì bị chặn.
- **Giả thuyết nỗi đau:** chưa xác nhận thì không được dùng trong thư.
- **PR 5:** người chưa ghép cặp không thấy phần này; tin `draft` từ máy kia bị sửa (trường lạ, quá dài, chứa HTML) vẫn hiện an toàn; server không đọc được `draft`; tin vui không chứa tên công ty.

## 9. Để người làm tự quyết

Nội dung prompt, danh sách sáo rỗng cụ thể, ngưỡng độ dài và biến thiên câu, cách vẽ ba nấc ấm áp, kiểu dáng thẻ bản nháp, cách đếm "chuỗi ngày chăm chỉ".
