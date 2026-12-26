# Cảm ứng trên iPhone: app web mà phải giống app thật

Không phải bài bảo mật, nhưng cùng một thói quen: đoán xem trình duyệt **tự làm gì** khi mình không bảo, rồi viết test bắt nó.

## 1. Nhấn giữ là bôi đen

- **Chuyện gì:** trang web mặc định cho chọn chữ. Trong app, nhấn giữ tên người ấy, giờ gửi hay chữ trên thẻ học là chữ bị bôi đen và hiện menu Sao chép. Người dùng phải chạm thêm một lần để thoát, và cú vuốt thẻ bị cắt ngang.
- **Thế nào:** `user-select: none` cho mọi phần tử, rồi mở lại `text` cho đúng mấy chỗ cần chép: thân bản nháp CV và thư, mã khôi phục, ô nhập. Tin nhắn từng nằm trong số này; giờ nhấn giữ tin là mở bảng của app, trong đó có nút Sao chép.
- **Bẫy:** `user-select` không kế thừa, nên đặt ở `html` thôi thì mỗi trình duyệt hiểu một kiểu. Còn `-webkit-touch-callout` (menu khi nhấn giữ) và `-webkit-tap-highlight-color` (lớp xám khi chạm) thì kế thừa, đặt một lần ở gốc là đủ.
- **Bẫy nữa:** quên mở lại cho `input`. Trên iPhone cũ, ô nhập nằm trong vùng `user-select: none` không gõ được chữ.
- **Thử phá:** xóa phần mở lại cho `.share__body` trong `styles.css`, chạy `npm run e2e`.

## 2. Chạm hai lần là phóng to

- **Chuyện gì:** Safari hiểu chạm hai lần là phóng to. Trong khung tin nhắn, cú chạm đó làm cả app nhảy.
- **Thế nào:** `touch-action: pan-y pinch-zoom`: trình duyệt chỉ được tự cuộn dọc và chụm hai ngón. Không có `double-tap-zoom`. Không có `pan-x`, nên vuốt ngang thuộc về app (mục 3).
- **Vì sao vẫn cho chụm hai ngón:** người cần chữ to vẫn phóng to được. Chặn cả cái đó là làm khó người nhìn kém.
- **Bẫy:** `touch-action` không kế thừa, và trình duyệt chỉ xét từ chỗ chạm lên tới **khung cuộn gần nhất**. Đặt ở `html` thì vào tới `.messages` (một khung cuộn riêng) là hết tác dụng. Vì thế phải đặt cho `*`.

## 3. Vuốt từ mép không quay lại được

- **Chuyện gì:** app đổi màn bằng `useState`, không đụng tới lịch sử trình duyệt. iPhone chỉ biết lùi theo lịch sử, nên vuốt từ mép không có gì để lùi.
- **Thế nào:** `edgeBack.ts` tự nghe sự kiện con trỏ. Bắt đầu trong 24px sát mép, đi ngang nhiều hơn dọc thì màn hình chạy theo ngón tay. Kéo quá một phần ba màn hình, hoặc hất nhanh, thì quay lại. Phần quyết định là hàm thuần (`follow`, `goesBack`) nên test được không cần trình duyệt.
- **Sao không dùng `history.pushState` cho chuẩn?** Khi có lịch sử, iPhone tự vẽ cú vuốt bằng ảnh chụp trang trước. Mà ảnh đó chụp lúc màn mới đã hiện, nên vuốt về thấy sai màn. Cộng thêm phải dọn lịch sử mỗi khi bấm nút Quay lại: dễ lệch, dễ hỏng. Nút Back của Android vì thế chưa làm.
- **Bẫy:** đừng chờ `transitionend`. Người bật Giảm chuyển động thì CSS tắt mọi hiệu ứng, sự kiện đó không bao giờ tới, và màn hình kẹt nửa chừng. Dùng hẹn giờ.
- **Thử phá:** trong `follow`, bỏ điều kiện `dy >= dx`. Vuốt chéo xuống từ mép giờ làm gì?

## 4. Bàn phím đẩy cả trang lên

- **Chuyện gì:** bàn phím iPhone không làm trang thấp đi. iPhone đẩy cả trang lên để lộ ô đang gõ, kéo header ra khỏi màn hình.
- **Thế nào:** `viewport.ts` đo `visualViewport` (phần màn hình bàn phím chừa lại), cho app cao đúng bằng đó, rồi kéo trang về chỗ cũ. Nó nghe cả `resize` lẫn `scroll`, vì đang gõ mà xuống dòng thì iPhone lại đẩy tiếp, mà lúc đó không có `resize` nào.
- **Bẫy:** kéo về quá sớm. Lúc bàn phím mới trượt lên mà app chưa kịp thấp lại, kéo về là ô nhập bị che một nhịp. Chỉ kéo khi app vừa đổi chiều cao, hoặc bàn phím đã mở hẳn.
- **Giới hạn:** Playwright không giả được bàn phím iPhone. Phần này phải thử trên máy thật.

## 5. Gỡ ra rồi gắn lại là mất chỗ đọc

- **Chuyện gì:** mở Học hay Cài đặt là danh sách tin bị gỡ. Quay về thì nó gắn lại từ đầu: nhảy xuống đáy, và tin cuối nảy lên như vừa tới.
- **Thế nào:** màn chat cất chỗ đang đọc trong một `ref`, danh sách đọc lại khi gắn. Chỉ tin tới **sau** lúc gắn mới được nảy.
- **Lỗi đã gặp:** lúc đầu cất luôn cả "vị trí cuộn lần trước", thứ dùng để đoán người dùng có đang vuốt lên không. Nhưng con số đó đo theo bố cục cũ. Lần cuộn đầu tiên so với nó là tưởng người dùng vuốt lên, và danh sách thôi bám đáy, dù không ai chạm vào. Test "khoảng cách" bắt được lỗi này, ở một chỗ không liên quan.
- **Bài học về test:** bản đầu của test cuộn lên tận đỉnh rồi kiểm tra `scrollTop` vẫn là 0. Gỡ phần sửa ra thì test vẫn xanh, vì không khôi phục gì thì cũng ra 0. Một test chưa từng thấy đỏ thì chưa chứng minh được gì.

## 6. Vuốt lên đọc tin cũ bị khựng

- **Chuyện gì:** tin cũ tải thêm được chèn lên trên, đẩy cả danh sách xuống. Code bù lại bằng `scrollTop += chiều cao mới`. Nhưng iPhone dừng cú vuốt quán tính mỗi lần trang tự gán `scrollTop`, nên đang vuốt thì khựng lại.
- **Thế nào:** khung cuộn là `flex-direction: column-reverse`, bên trong chỉ **một** lớp bọc tin theo thứ tự thời gian. Mốc cuộn giờ nằm ở đáy: `scrollTop = 0` là đáy, cuộn lên thì âm. Chèn gì lên trên cũng không làm xê dịch chỗ đang đọc, không cần JavaScript, và cú vuốt chạy tiếp. Được thêm: bàn phím mở thì đang ở đáy vẫn ở đáy, bỏ được `ResizeObserver`.
- **Vì sao chỉ một lớp con:** đảo cả danh sách (tin mới nhất đứng đầu trong trang) cũng cho mốc ở đáy, nhưng trình đọc màn hình sẽ đọc ngược, từ tin mới về tin cũ.
- **Đánh đổi:** giờ tin **mới** tới ở đáy mới làm xê dịch, nên chỉ lúc đang đọc tin cũ mới phải bù. Chuyện đó hiếm hơn nhiều so với việc tải tin cũ, mà xảy ra mỗi lần cuộn lên.
- **Thử phá:** trong `styles.css`, đổi `.messages` về `flex-direction: column`, chạy `npm run e2e`. Test WebKit nào đỏ, lệch bao nhiêu điểm ảnh?

## 7. Thanh ˄ ˅ ✓ trên bàn phím

- **Chuyện gì:** iPhone vẽ thanh này cho mọi ô nhập trong trang web. Mũi tên nhảy giữa các ô, ✓ đóng bàn phím.
- **Không tắt được:** trang web không có cách nào. App native, hay app bọc bằng Capacitor/Cordova, thì có hàm ẩn. Mẹo `inputmode` trên mạng thì chập chờn, đổi phiên bản iOS là hỏng. Biết một giới hạn của nền tảng rồi dừng, thay vì vá bằng mẹo, cũng là một kết luận đáng có.
