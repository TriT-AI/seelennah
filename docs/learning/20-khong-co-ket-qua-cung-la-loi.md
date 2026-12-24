# Bài 20: "Không có kết quả" cũng có thể là lỗi

## Chuyện gì xảy ra

Hồ sơ ghi nơi là "German". App tìm đúng chữ đó trong địa điểm của tin, mà tin chỉ ghi "Berlin" hay "Munich". Kết quả luôn là 0 tin, kèm câu "Chưa có tin hợp". Không có lỗi nào trong log, mọi test đều xanh.

Đo ngày 24/12/2026 bằng tin thật, tìm "AI Engineer" + "German": trước khi sửa 0 tin, sau khi sửa 16 tin.

## Vì sao test không bắt được

Test cũ dùng "Berlin" và "München", là thứ người viết code nghĩ tới. Hồ sơ thì do AI hay người dùng viết. **Dữ liệu mẫu do mình bịa chỉ kiểm được điều mình đã nghĩ ra**, nên thỉnh thoảng phải chạy bộ lọc trên dữ liệu thật.

## Lỗi im lặng nguy hơn lỗi ồn

Bộ lọc loại nhầm và bộ lọc chạy đúng nhìn giống hệt nhau từ bên ngoài. Trong security cũng vậy: luật cảnh báo viết sai trả về "không có gì đáng ngờ", y như lúc bình yên. Cách kiểm là đưa vào một thứ **chắc chắn phải khớp** rồi xem nó có hiện ra không.

Lúc điều tra cũng dính bẫy này: phép đo đầu tiên bỏ qua bước loại link lạ (`AD_HOSTS`) nên ra số sai. Muốn đo hệ thống thì phải đi qua đúng code của hệ thống.

## Nới bộ lọc mà không nới hàng rào

- Vẫn chỉ ba trường đi tới server, Arbeitnow vẫn không thấy truy vấn, link vẫn phải đúng host.
- Tải 3 trang thay vì 1 thì mỗi lần hết đệm gọi nguồn 3 lần. Đe dọa: một người bấm liên tục để biến server thành máy dội Arbeitnow. Test kiểm từng địa chỉ: 20 truy vấn khác nhau, hay 5 người cùng lúc, vẫn **mỗi trang đúng một lần**.
- Trang 3 nặng 3,8 MB, sát trần cũ 4 MB. Trần lên 6 MB nhưng vẫn phải có: không có trần thì nguồn bị chiếm quyền làm cạn bộ nhớ của Durable Object.

## Thêm "Cả EU": mở danh sách host thế nào cho đúng

Tin ở Pháp và Hà Lan có link về `www.arbeitnow.fr` và `www.arbeitnow.nl`, trước đây bị loại. Mối đe dọa: kẻ xấu mua một tên miền trông giống (`arbeitnow.eu`, `www.arbeitnow.fr.evil.test`) rồi lừa người dùng bấm vào trang giả. Vì vậy thêm **đúng hai host**, không viết mẫu kiểu `arbeitnow.*`: đuôi tên miền nào cũng mua được.

Nước của tin suy từ host đã kiểm, không từ chữ địa điểm do người đăng tự gõ.

## Còn hở

- Nguồn chỉ cho biết vài ngày tin gần nhất. "0 tin" với chức danh hiếm ("LLM Engineer") vẫn có thể là thật.
- Từ 2 chữ phải khớp nguyên từ, từ dài hơn thì khớp cả trong từ khác, nên vẫn có thể lọt tin không liên quan.

Test: `test/unit/jobs/search.test.ts`, `test/worker/jobs-search.test.ts`.
