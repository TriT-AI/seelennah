# Bài 34: Hình đẹp cũng là dữ liệu

## Vấn đề

Mèo Momo hiện ra đúng lúc bạn trả lời xong một câu. Hình chỉ là trang trí, không có gì riêng tư trong đó. Vậy tải lúc nào chẳng được?

Không. Tải lúc cần thì nhật ký của server có dòng "19:42:07, máy này lấy `momo.webp`", và giây đó là giây bạn vừa trả lời. Nội dung học nằm yên trên máy, nhưng **nhịp học** thì đi ra ngoài: học lúc mấy giờ, mỗi câu nghĩ bao lâu.

Đây là bài 28 lặp lại ở một chỗ không ai nghĩ là nhạy cảm.

## Bộ nhớ đệm không phải lời hứa

Cách đầu tiên định làm là tải trước bằng `new Image()`, rồi vẽ `<img src="/assets/momo.webp">` lúc cần. Thường thì trình duyệt dùng lại bản đã có. Nhưng "thường" là do trình duyệt quyết:

- File tĩnh ở đây có thể phải hỏi lại server trước khi dùng lại, và câu hỏi đó cũng là một dòng nhật ký.
- iPhone thiếu bộ nhớ thì bỏ hình đi, lần vẽ sau tải lại.
- Lần tải đầu hỏng thì mỗi lần vẽ là một lần thử lại, đúng vào lúc bạn trả lời.

Nên app tự giữ hình: tải một lần lúc mở app, đổi thành chuỗi `data:`, và từ đó vẽ bằng chuỗi ấy. Chưa có hình thì không vẽ gì. Tải hỏng thì thử lại theo đồng hồ, không theo thao tác.

**Bài học:** muốn chắc chắn không có lượt tải thì đừng đưa cho trình duyệt một địa chỉ. Đưa thẳng dữ liệu.

## Mèo ngủ cũng là một tin

Sau đó Momo có thêm nhiều dáng: vui, nghiêng đầu, ngủ gật, đắp chăn. Cách tự nhiên là mỗi dáng một file, cần dáng nào tải dáng đó. Nhưng Momo ngủ gật khi bạn để yên màn hình 20 giây, nên lượt tải `ngu-gat.webp` nói với server: "người này vừa bỏ máy xuống".

Vì vậy mọi lớp hình nằm trong một gói `momo.bin`, tải một lần. Đây cũng là lý do bộ sticker và giọng đọc tiếng Đức đều là một file. Trang HTML mà server trả nhầm cho gói thì bị từ chối ngay ở bốn ký tự đầu.

**Bài học:** tên file và lúc tải là hai cái miệng. Gộp file bịt cái thứ nhất, tải sớm bịt cái thứ hai.

## Điều vẫn lộ

Chỉ theme có mèo mới tải hình, nên server đoán được máy này **không** dùng giao diện Mặc định. Muốn giấu thì ai cũng phải tải 117 KB. Màu app không nói gì về bạn, nên ở đây chọn tiết kiệm.

## Theme đặt trước lần vẽ đầu, mà không nới CSP

Đọc theme bằng React thì app nháy màu cũ một cái rồi mới đổi. Cách thường thấy trên mạng là một đoạn `<script>` viết thẳng trong HTML, và nó đòi `script-src 'unsafe-inline'`: mở cửa cho mọi đoạn script mà kẻ xấu chèn được vào trang, chỉ để đổi một màu.

`public/theme.js` là một file riêng, nên luật `script-src 'self'` giữ nguyên. Nó chỉ nhận những mã theme đã biết: thứ đọc từ `localStorage` là chữ lạ, không đưa thẳng vào trang.

## Test khóa lại

- Đếm lượt tải hình: theme Mặc định 0, theme khác đúng 1.
- Chặn hình: không có ô ảnh vỡ, vẫn học được.
- Chặn cả code của app: màu vẫn đúng, vì `theme.js` không cần React.
- Đi qua cả tám dáng: vẫn đúng 1 lượt tải.
- Hình không được mang `EXIF` hay `XMP`, vì ảnh chụp hay kèm chỗ chụp và tên máy.
