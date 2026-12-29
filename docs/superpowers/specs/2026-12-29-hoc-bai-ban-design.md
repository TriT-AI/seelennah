# Thiết kế: theme mèo và học tiếng Đức bài bản

- Ngày: 2026-12-29
- Trạng thái: **đã duyệt 2026-12-29**. Hướng A (mở rộng phần Học hiện có) đã được chủ dự án chọn.
- Bằng chứng: [tổng quan nghiên cứu](../../nghien-cuu/2026-12-29-hoc-ngoai-ngu.md).

**[Chủ dự án]** là điều đã quyết định. **[Đề xuất]** là điều người viết tự chọn, có thể đổi khi duyệt.

## 1. Mục đích

1. Thêm các theme, theme nào cũng có mèo Momo. [Chủ dự án]
2. Momo cổ vũ khi học, có tiếng meow. [Chủ dự án]
3. Ai muốn học bài bản thì có lộ trình và tiến độ, không chỉ bài mỗi ngày. [Chủ dự án]
4. Có bài ghép từ, kéo thả để học ngữ pháp. [Chủ dự án]

**Thước đo thành công:** người học tự viết và tự nói được câu mới, và một tuần sau vẫn làm được. Số từ đã gặp không phải thước đo.

### Coi là thất bại nếu

- Mèo hay tiếng meow làm chậm hoặc rối lúc đang trả lời.
- Người lỡ vài buổi mở app ra thấy nợ chồng chất và bỏ luôn.
- Mất máy là mất cả lộ trình.
- Server hay người kia biết bạn yếu chỗ nào, trễ kế hoạch bao nhiêu.

### Không làm

Chấm phát âm tự động (nhận giọng nói của trình duyệt gửi âm thanh cho hãng khác), AI soạn bài, bảng xếp hạng, mua đồ cho mèo, trang trí mèo.

## 2. Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **A. Mở rộng phần Học (đã chọn)** | Chung lịch ôn, streak, tiến độ | Phải làm từng PR |
| B. Khu học riêng | Tự do thiết kế | Hai tiến độ, hai streak |
| C. AI soạn bài | Linh hoạt | Tốn token, có thể dạy sai, dữ liệu học rời máy |

## 3. Một buổi học

Khoảng 15 phút, năm phần. Bấm một nút là chạy, không phải chọn. [Đề xuất]

| Phần | Việc | Vì sao |
|---|---|---|
| Ôn | Từ và ngữ pháp tới hạn, **trộn** | Cách quãng, trộn |
| Mới | Vài từ mới, hoặc một điểm ngữ pháp | |
| Luyện | Leo bậc: hiểu, xếp, gõ | Tự tạo ra câu thì nhớ lâu hơn |
| Nghe và nói | Nghe rồi chép, nói theo | Luyện gì giỏi nấy |
| Dùng thật | Một câu hoặc tin thoại cho người kia (tùy chọn) | Nói với người thật |

Bài ngắn 10 từ mỗi ngày vẫn còn và vẫn giữ lửa như cũ. Lộ trình là lớp thêm, ai không bật thì không thấy.

### Bốn bậc của một điểm ngữ pháp

```
 1 Hiểu   "Den Hund sieht die Katze."   Ai nhìn ai?   [chó → mèo] [mèo → chó]
 2 Xếp    [Ich] [trinke] [____] [____]     (einen) (Kaffee) (morgens)
 3 Gõ     Tôi uống một ly cà phê.          ______________________
 4 Nói    Nghe câu, nói theo, nghe lại mình
```

- **Bậc 1** buộc nhìn vào đuôi từ mới trả lời được, không đoán theo nghĩa.
- **Bậc 2** kéo hoặc chạm đều được. Có một miếng thừa (ví dụ *ein*) để phải chọn đúng dạng.
- Đúng hai lần ở một bậc thì lên bậc. Sai thì ở lại, không tụt về đầu.
- Điểm mới: 4–6 câu liền cùng điểm đó, rồi trộn với điểm cũ.
- Lịch ôn ngữ pháp: có mặt trong ba buổi kế tiếp, sau đó mới giao cho FSRS.

### Sai thì nói vì sao

Mỗi miếng sai trong bộ bài có sẵn một câu giải thích, viết tay:

> *trinken* cần Akkusativ, nên **der** Kaffee thành **einen** Kaffee.

Không gọi AI. Lỗi chưa có câu riêng thì hiện quy tắc của điểm đó.

### Câu có nhiều trật tự đúng

*Morgens trinke ich einen Kaffee* cũng đúng. Mỗi câu xếp có danh sách các đáp án được chấp nhận. Test nội dung bắt buộc: câu có trạng ngữ phải có ít nhất hai đáp án, hoặc ghim sẵn từ đầu.

## 4. Nội dung ngữ pháp A1

Thứ tự dựa theo [khóa A1 trực tuyến của Goethe](https://lernen.goethe.de/deutschonline/A1/PDF/EN/deutschonline_Your_course_at_a_glance.pdf), có đổi vài chỗ để khớp bảy chủ đề đang có. Câu tự viết, không chép. [Đề xuất]

| Chủ đề | Điểm ngữ pháp |
|---|---|
| Chào hỏi | Chia động từ hiện tại; câu kể và câu hỏi W-; *sein*, *haben* |
| Gia đình | Giống và mạo từ; sở hữu *mein, dein*; phủ định *nicht, kein* |
| Mua đồ | Akkusativ; *möchten*; câu yêu cầu với *Sie* |
| Nhà ở | Số nhiều; *es gibt*; *in, auf* với Dativ (chỉ vị trí) |
| Một ngày | Động từ tách; giờ giấc với *um, am*; động từ đứng thứ hai |
| Thời tiết và sở thích | Động từ khuyết thiếu; Perfekt với *haben* |
| Trường học | Perfekt với *sein*; động từ cần Dativ (*helfen, gefallen*) |

**Khuôn động từ, xuyên suốt:** lỗi nhiều nhất của sinh viên Việt ở B1 là không biết động từ cần cách hay giới từ nào. Nên mỗi động từ có thêm khuôn, ví dụ *helfen + Dativ* hay *warten auf + Akkusativ*, và được hỏi khi ôn. Mã thẻ cũ giữ nguyên.

## 5. Lộ trình

Mốc B1 trong ảnh gợi ý chỉ là ý tưởng, không phải hạn thật [Chủ dự án, 2026-12-29]. Nên mặc định **không có ngày đích**: đích là "xong A1", người học chọn số buổi mỗi tuần và số phút, app ước lượng khoảng nào xong. Ai muốn thì tự đặt ngày; không kịp thì app nói thật.

- **Mỗi tuần một lần:** hiện tuần qua học được mấy buổi, và ba lựa chọn: giữ nhịp, giảm buổi, dời đích. Một chạm là xong.
- **Lỡ buổi:** chia lại từ hôm nay. Không có "nợ 5 buổi", không chữ đỏ.
- **Kiểm tra chặng:** cuối mỗi chủ đề, 12 câu **chưa từng thấy**, đủ nghe, đọc, viết. Dưới 60% thì mời ôn lại, không khóa đường đi tiếp.
- **Muốn học quá A1:** app nói rõ mình chỉ lo từ, ngữ pháp và một phần nghe nói. Kèm link tới khóa miễn phí Nicos Weg của DW và đề thi mẫu của Goethe. Chưa có nội dung A2 và B1 thì không vẽ ra lộ trình tới đó.

### Biết nó có tác dụng bằng cách nào

Con số chính trong mục tiến độ là **còn nhớ sau 7 ngày**: tỉ lệ đúng ở lần gặp lại đầu tiên sau ít nhất 7 ngày. Tính trên máy, chỉ mình người học thấy.

Sau 8 tuần dùng thật, chủ dự án và người học xem lại. Nếu dưới 70%, hoặc người học bỏ hẳn bậc 3 và 4, thì sửa cách dạy trước khi thêm nội dung A2. Mốc 70% là [Đề xuất], không lấy từ nghiên cứu.

## 6. Momo

Momo có trong bốn theme mới. Theme Mặc định giữ app như hiện nay, không có mèo. [Đề xuất]

### Khi nào hiện

| Lúc | Momo làm gì |
|---|---|
| Đang đọc câu hỏi, đang trả lời | **Không hiện** |
| Đúng | Ló lên từ đáy thẻ, nhún một cái, 0,9 giây |
| Đúng 3 câu liền | Nhảy, có tim, meow |
| Sai | Đứng cạnh câu giải thích, nghiêng đầu. Không buồn, không trách |
| Xong bài | Hiện lớn, meow dài |
| Màn Học, Cài đặt | Ngồi yên, thở nhẹ |

Mèo ngồi cạnh câu hỏi suốt buổi là kiểu trang trí mà nghiên cứu cho thấy làm học kém đi. Bé Lửa vẫn giữ streak, vì đó là linh vật của hai người.

### Âm thanh

Meow kêu **trước**, giọng đọc tiếng Đức sau, không chồng nhau. Tạo bằng Web Audio như các tiếng hiện có, ba biến thể để đỡ chán. Nghe không giống mèo thì dùng bản thu có giấy phép CC0. Theo nút tắt tiếng sẵn có.

### Hình

- Chủ dự án chỉ có ảnh chụp màn hình [2026-12-29]. Đã cắt nền từ ảnh đó: 667×845, nền trong suốt, 90 KB, viền sạch trên cả bốn theme sáng và tối. File: `src/client/momo.webp`.
- Repo công khai. Chủ dự án đã cho đăng hình (2026-12-29). README ghi hình Momo không theo giấy phép AGPL của mã nguồn.
- Một dáng, chuyển động bằng CSS. Sau này có thêm dáng thì gộp chung một file.
- **Tải lúc mở app** khi theme có Momo, không đợi tới lúc cần hiện. Đợi tới lúc trả lời mới tải thì server biết bạn vừa học tới đâu.
- Bật "Giảm chuyển động" trên iPhone thì Momo đứng yên.

## 7. Theme

Cài đặt có thêm mục "Giao diện": Mặc định, Dâu tây, Matcha, Oải hương, Latte. Chỉ lưu trên máy, mỗi người chọn riêng. Đăng xuất vẫn giữ, như nút tắt tiếng: theme không nói gì về người dùng.

Sáng / tối, theo cài đặt của iPhone:

| Biến | Dâu tây | Matcha | Oải hương | Latte |
|---|---|---|---|---|
| `--bg` | `#fdf3f4` `#1c1014` | `#f5f7ee` `#11170f` | `#f6f3fb` `#13101f` | `#faf5ef` `#17110c` |
| `--top` | `#f8dbe2` `#43222d` | `#dfe9cc` `#26331f` | `#e2d8f5` `#2d2548` | `#eeddc9` `#3a2a1d` |
| `--surface` | `#ffffff` `#2a181e` | `#ffffff` `#1b2418` | `#ffffff` `#1e1931` | `#ffffff` `#231a13` |
| `--soft` | `#f6e3e7` `#3a232b` | `#e6edd8` `#283523` | `#ebe4f7` `#2b2446` | `#f1e6d9` `#33271c` |
| `--text` | `#3d1a26` `#fbeef1` | `#1f2d1a` `#f1f6ea` | `#271c45` `#f4f0fd` | `#35241a` `#f8f0e7` |
| `--muted` | `#7a5561` `#c9a5b0` | `#56654c` `#a9b99d` | `#655a83` `#b0a5cf` | `#705c4c` `#c2ac98` |
| `--accent` | `#b23a5c` `#ffd9e2` | `#3f6b32` `#dff0cf` | `#6245a8` `#e6dcff` | `#8a5230` `#f6dcc4` |
| `--warm` | `#ff9aa8` | `#f4b183` | `#f5a3c7` | `#f2a97e` |
| `--cool` | `#a8cf8e` | `#9ccb86` | `#a99bf0` | `#8fbcc4` |

`--ink` bằng `--text` bản sáng; `--on-accent` là trắng ở bản sáng, bằng `--ink` ở bản tối. Đã tính tương phản cho chữ, chữ mờ, nút, der/die/das và báo lỗi trên các nền: thấp nhất 4,6:1, đạt mức 4,5:1. Test sẽ giữ con số này.

- der, die, das **giữ nguyên màu** ở mọi theme, để không phải nhớ lại.
- Đổi theme thì đổi cả `theme-color`. Đặt theme trước lần vẽ đầu tiên để không nháy màu.
- Các chỗ viết màu cứng: Bé Lửa đổi sang `--warm`, `--cool`; bóng đổ, nền máy quét và nút trắng giữ nguyên.

## 8. Mối đe dọa

| Ai | Muốn gì | Chặn bằng |
|---|---|---|
| Server | Biết bạn yếu gì, trễ kế hoạch bao nhiêu | Kế hoạch và tiến độ mã hóa bằng `studyKey`; server chỉ giữ bản mã |
| Server, qua file tải về | Biết bạn học điểm nào, lúc nào đúng | Cả bộ ngữ pháp một file; cả bộ hình Momo một file |
| Người kia | Xem tiến độ riêng | Không dùng khóa phòng. Chỉ gửi chuỗi ngày học như hiện nay |
| Chính app | Micro còn mở sau khi nói theo | Dùng lại `recorder.ts`; bản ghi chỉ ở bộ nhớ, rời màn là xóa |
| Hãng khác | Nghe giọng bạn | Không dùng nhận giọng nói của trình duyệt |
| Người dùng phá | Làm đầy database | Hạn mức ô như [thiết kế cũ](2026-12-11-study-design.md), mục 5 |

**Không giấu được:** server biết máy này đã mở phần Học và có bao nhiêu ô. Bật theme có mèo thì server thấy máy tải hình Momo, nhưng không biết là theme nào trong bốn.

## 9. Thứ tự làm

| PR | Người dùng được gì | Cần trước |
|---|---|---|
| 1. Theme và Momo ở các màn ngoài | Đổi giao diện, có mèo | Chủ dự án cho đăng hình |
| 2. Momo cổ vũ, meow | Học vui hơn | PR 1 |
| 3. Xếp câu và nối cặp với câu sẵn có, giải thích lỗi | Kéo thả để quen trật tự từ. Kết quả không đổi lịch ôn | |
| 4. Bản sao tiến độ mã hóa | Mất máy không mất bài | Sửa `protocol.md`, test tấn công |
| 5. Ngữ pháp A1 và khuôn động từ, gõ cả câu, đúng hai lần thì lên bậc | Học ngữ pháp theo chủ đề | PR 3, 4; chủ dự án duyệt nội dung |
| 6. Nghe chép, nói theo, nhiệm vụ nói | Luyện nghe nói | PR 5 |
| 7. Lộ trình và tiến độ | Học bài bản | PR 4, 5, 6 |
| 8. A2 | | Kết quả sau 8 tuần; báo giá thu giọng; tách `de.bin` (20,5 trên 25 MiB) |

Để riêng, cần bàn thêm: cho **sửa chuỗi bị đứt**. Nghiên cứu nói nên có, nhưng nó đổi cách tính chuỗi chung của hai người.

## 10. Kiểm thử

- **Theme:** tương phản cả bốn theme, sáng và tối; đổi theme không nháy; vừa 375–440 px.
- **Momo:** không có trên màn khi đang hỏi; meow và giọng đọc không chồng; tắt tiếng là im; giảm chuyển động là đứng yên; chỉ một lượt tải hình.
- **Bài xếp câu:** chạm và kéo cho cùng kết quả; dùng được bằng VoiceOver; vuốt mép vẫn là quay lại; mọi đáp án được chấp nhận đều chấm đúng.
- **Nội dung:** điểm nào cũng đủ bốn bậc, miếng sai nào cũng có giải thích, mã không trùng.
- **Bản sao:** theo mục 7 của thiết kế cũ.
- **Lộ trình:** nghỉ 10 ngày rồi mở lại không thấy nợ; đổi múi giờ; đích không kịp thì nói ra.

## 11. Để người làm tự quyết

Tên file và hàm, định dạng bộ ngữ pháp, chi tiết chuyển động, câu chữ phụ.
