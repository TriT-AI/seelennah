# Bài 22: Nhìn thấy thay vì phải nhớ, và xem PDF mà không mở cửa mới

## Vấn đề

Danh sách bản soạn chỉ có chức danh, công ty, ngày. Hai bản "Lead AI Engineer" cùng ngày, không tên công ty, trông giống hệt nhau. Tin tuyển dụng, yêu cầu, chuyện đã chọn, nguồn từng câu đều đã lưu, nhưng sau bước đọc tin thì không màn nào cho xem lại tin. File thì phải lưu ra ngoài mới biết trông thế nào.

## Soi theo 10 heuristic của Nielsen

Mức: 4 là nặng nhất. Đây là đánh giá của người làm app từ ảnh chụp và code, chưa phải kết quả thử với người dùng.

| Heuristic | Thấy gì | Mức | Sửa |
|---|---|---|---|
| 6. Nhận ra thay vì nhớ | Không xem lại được tin, không biết CV viết từ đâu | 4 | Màn **Chi tiết**; "Xem tin và cách viết" trong từng bước |
| 5. Phòng lỗi | Phải lưu file ra ngoài mới thấy file sai | 4 | Xem trước PDF trước khi lưu |
| 1. Thấy trạng thái | Không biết bản nào xong, bản nào dở | 3 | Nhãn trạng thái ở mỗi bản |
| 5. Phòng lỗi | Xóa to bằng Mở, nằm sát nhau; hai bản trùng tin không phân biệt được | 3 | Xóa chuyển vào Chi tiết; báo "Trùng tin với bản khác" |
| 3. Kiểm soát | AI không đọc ra tên công ty thì không có chỗ điền | 3 | Ô **Tên công ty** ở Xem lại |
| 4. Nhất quán | Thiếu công ty thì hiện " · 25/12/2026" | 2 | "Chưa rõ công ty" |
| 7. Hiệu quả | Bản mới nhất nằm cuối danh sách | 2 | Xếp mới sửa trước, thêm giờ |

Heuristic 2, 8, 9, 10 không thấy lỗi nặng ở màn này.

## Mối đe dọa của việc xem PDF

**Nới CSP.** Cách dễ nhất là nhúng file vào iframe. Phải thêm `frame-src blob:`, và trình xem của hệ thống chạy được link, form, JavaScript trong PDF. Vẽ lên canvas thì chỉ còn điểm ảnh, CSP giữ nguyên.

**Xem một đằng, gửi một nẻo.** Vẽ lại từ bản soạn bằng HTML thì nhanh hơn nhiều, nhưng đó là bản *giống* file, không phải file. Người dùng duyệt thứ A rồi gửi thứ B. Nên `renderPdf` nhận đúng `File` sẽ chia sẻ.

**Bộ đọc PDF là mã phức tạp.** pdf.js từng có lỗ hổng chạy mã khi mở PDF độc (CVE-2024-4367). Ở đây nó chỉ mở file app vừa tạo, nên kẻ tấn công không đưa được PDF của mình vào. Ngày nào muốn dùng nó cho file người khác gửi thì phải nghĩ lại từ đầu.

**Xem thử thành đường lách.** Màn Xem lại cho xem file khi chưa duyệt xong, nhưng không có nút chia sẻ. Luật "chưa xem xong thì chưa xuất" còn nguyên.

## Đừng tin nguồn AI tự khai

Màn Chi tiết đếm "3 chỗ từ CV, 1 chỗ AI viết thêm". Nếu đếm theo lời AI khai thì con số đó là lời quảng cáo. Nó đếm trên bản đã qua `checkedLetter` và `checkedCv`: câu trích không có thật trong CV thì bị tính là AI viết thêm.

## Bắt được trên đường đi

Ô "Tên vị trí" cắt khoảng trắng sau mỗi phím, nên gõ "AI Engineer" ra "AIEngineer". Test cũ không thấy vì nó điền cả chuỗi một lần. Test mới gõ từng phím.

## Tự thử phá

- Chưa có test nào giữ luật "vẽ đúng file sẽ chia sẻ": nếu ai đó dựng lại từ bản soạn mà chữ giống nhau thì test vẫn xanh. Luật này nằm ở chữ ký hàm (`renderPdf` chỉ nhận `File`) và ở đầu `preview.ts`.
- Đã thử: bỏ `checkedLetter` khi tóm tắt nguồn thì test đỏ, vì "4 chỗ AI viết thêm" thành "4 chỗ từ CV".

## Giới hạn

- Word không xem trước được trong app.
- Không lưu link tin gốc trong bản soạn: thêm trường mới thì máy còn chạy bản app cũ sẽ báo "không đọc được". Bài 26 để link ở ô khác.
- Chi tiết nói AI được đưa những gì, không nói được yêu cầu nào khớp câu nào trong CV.
- Chưa thử trên iPhone thật: bộ nhớ canvas với CV hai trang, và lần đầu xem phải tải khoảng 1,75 MB (chưa nén).
