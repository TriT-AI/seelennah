# Bài học bảo mật qua từng tính năng

Mỗi bài: chặn ai, chặn thế nào, hỏng khi nào, và một cách **tự thử phá**. Phá xong chạy `git checkout src` để trả lại code.

## 1. Đăng nhập không mật khẩu (passkey)

- **Chặn ai:** kẻ lừa bạn vào trang giả, kẻ lấy được database.
- **Thế nào:** iPhone giữ khóa riêng, server chỉ giữ khóa công khai. Mỗi lần đăng nhập, server gửi một câu đố ngẫu nhiên (challenge), iPhone ký. Passkey gắn với tên miền nên trang giả không dùng được.
- **Hỏng khi:** challenge dùng lại được. Khi đó kẻ nghe lén chữ ký cũ có thể gửi lại để vào (tấn công phát lại).
- **Thử phá:** trong `src/worker/auth.ts`, hàm `takeChallenge`, đổi `DELETE FROM challenges … RETURNING` thành `SELECT challenge, user_id FROM challenges …`. Chạy `npm test`.

## 2. Mã khôi phục

- **Chặn ai:** người vận hành muốn đọc bản sao khóa.
- **Thế nào:** từ một mã 160 bit, HKDF tạo hai khóa không liên quan: một để mã hóa bản sao, một để đăng nhập. Server chỉ thấy nửa công khai của khóa thứ hai.
- **Vì sao không cho tự đặt mã?** Người ta hay chọn mã dễ đoán. 160 bit ngẫu nhiên thì đoán không nổi.
- **Hỏng khi:** ai đó thấy mã. Mã đó **là** tài khoản.
- **Thử phá:** trong `src/crypto/recovery.ts`, cho `signSeed` dùng chung `info` với `backupKey`. Test nào đỏ?

## 3. Ghép cặp và kẻ đứng giữa

- **Chặn ai:** server xấu đưa khóa giả cho cả hai, rồi ngồi giữa đọc hết.
- **Thế nào:** mã QR chứa một bí mật server không thấy; mọi khóa gửi qua server đều kèm dấu niêm phong (MAC) làm từ bí mật đó. Bốn emoji bắt nốt trường hợp mã QR bị lộ.
- **Hỏng khi:** hai bạn bấm "Giống nhau" mà không thật sự so.
- **Thử phá:** trong `src/crypto/pairing.ts`, xóa dòng `requireEqual(commitTo(...))`. Kẻ tấn công vừa được thêm quyền gì?

## 4. Tin nhắn

- **Chặn ai:** server sửa, tráo, lặp, giấu hay đảo tin.
- **Thế nào:** XChaCha20-Poly1305 phát hiện mọi thay đổi. Người gửi, phòng và id nằm trong AAD: không giấu nhưng không sửa được. Số thứ tự trong bản mã làm lộ tin bị giấu.
- **Hỏng khi:** dùng lại nonce, hoặc quên kiểm tra quyền ở server.
- **Thử phá:** trong `src/crypto/message.ts`, bỏ `h.from` khỏi AAD. Server giờ làm được gì?

## 5. Phân quyền

- **Chặn ai:** người dùng khác mò vào phòng của bạn (lỗi IDOR, phổ biến bậc nhất trên web).
- **Thế nào:** `/api/room/ws` không nhận id phòng từ người dùng. Server tự tra bạn thuộc phòng nào.
- **Hỏng khi:** một API mới tin vào id người dùng gửi lên.
- **Thử phá:** trong `src/worker/pairs.ts`, bỏ `JOIN`/`WHERE me.user_id` và xem test nào đỏ.

## 6. Vị trí và vòng đời dữ liệu

- **Chặn ai:** người cũ còn theo dõi bạn.
- **Thế nào:** hủy ghép thì khóa phòng và xóa vị trí **trước**, rồi mới ghi database. Lỗi giữa chừng thì lệch về phía an toàn (fail-safe).
- **Thử phá:** đảo thứ tự hai bước trong `/pair/unpair` và tưởng tượng server sập ở giữa.

## 7. SSRF

- **Chặn ai:** kẻ đăng ký "địa chỉ nhận thông báo" là `http://169.254.169.254` để bắt server gọi vào mạng nội bộ.
- **Thế nào:** chỉ chấp nhận đúng `https://web.push.apple.com` và `https://fcm.googleapis.com/fcm/send/…`. Tên miền Google còn nhiều API khác nên phải soi cả đường dẫn.
- **Thử phá:** trong `src/worker/push.ts`, đổi `url.origin ===` thành `value.startsWith(`. URL nào lọt?

## 8. An toàn mà khó dùng thì người ta lách

- **Chuyện gì:** lúc tạo tài khoản, app từng bắt gõ lại hai nhóm của mã khôi phục. Rất phiền, nên người dùng dễ gõ cho xong rồi quên.
- **Đổi lấy gì:** giờ chỉ cần một nút xác nhận. Ai chưa lưu thật thì mất máy là mất tin. Bù lại, vào Cài đặt tạo mã mới lúc nào cũng được.
- **Lỗi im lặng:** thông báo không tới vì app nuốt lỗi đăng ký và nút bật nằm khuất. Đừng báo "đã bật" khi server chưa xác nhận.

## 9. Màn hình khóa cũng là chỗ lộ tin

- **Chặn ai:** người đứng cạnh nhìn điện thoại, và chính server, Apple, Google.
- **Thế nào:** push rỗng; máy nhận tự lấy bản mã và giải mã. Chỉ hiện câu trong danh sách chọn sẵn (allowlist), nên tin thường không bao giờ lọt ra.
- **Thử phá:** trong `src/client/miss.ts`, đổi `Object.hasOwn(MISS, value)` thành `value in MISS`. Test nào đỏ, và vì sao?

## 10. "Không biết" khác với "không có"

- **Chặn ai:** không phải kẻ xấu, mà là chính app: tạo nhầm tài khoản thứ hai làm người dùng tưởng mất hết tin nhắn.
- **Thế nào:** trong lúc bạn nhập tên, bàn phím gợi ý passkey cũ nếu máy có. Web không hề biết gợi ý có hiện hay không, vì nếu biết thì web nào cũng dò được bạn từng dùng trang nào.
- **Cách cũ, và vì sao bỏ:** xem bài 25.
- **Thử phá:** trong `suggestAccount` (`src/client/account.ts`), bỏ dòng `if (stop.aborted) return false`. Test nào đỏ, và người dùng thật sẽ gặp chuyện gì?

## 11. "Bạn là ai" khác với "bạn mở được gì"

- **Chặn ai:** server tò mò. Đăng nhập chỉ chứng minh bạn là ai; nếu server tự mở được tin cho bạn thì nó cũng tự đọc được.
- **Thế nào:** passkey tạo ra một bí mật (PRF) chỉ có trên máy bạn. Máy dùng nó khóa `backupKey`, server chỉ giữ cái hộp đã khóa.
- **Cái bẫy:** trình duyệt để bí mật đó chung gói với câu trả lời đăng nhập. Gửi nguyên gói theo thói quen là đưa chìa cho server.
- **Cái giá:** ai chiếm được iCloud và passkey của bạn cũng mở được. Tiện hơn thì thêm một đường vào, nên app bắt bạn tự bật.
- **Thử phá:** trong `src/client/passkey.ts`, cho `withoutSecrets` trả về nguyên `response`. Test nào đỏ?

## 12. "Quét đúng" phải là đúng người

- **Chặn ai:** người cầm điện thoại đang mở của bạn. Họ cũng cài Seelennah, nên họ cũng có một passkey hợp lệ.
- **Thế nào:** hộp thoại passkey cho chọn "dùng thiết bị khác". Họ quét QR bằng máy mình, và trình duyệt báo thành công. Nên app phải hỏi tiếp: passkey *của ai*, và có xác minh Face ID hay mật khẩu *thật* không.
- **Ba cái bẫy:** danh sách passkey rỗng nghĩa là "nhận tất cả", không phải "không nhận ai". Bảng trượt nằm ở lớp trên cùng nên vẫn hiện dù phần tử cha đã ẩn. Và máy đang khóa mà vẫn báo "đã nhận tin" thì bạn mất luôn thông báo.
- **Giới hạn:** đây là cánh cửa, không phải két sắt. Nó chặn người cầm máy, không chặn người rút được dữ liệu từ máy.
- **Thử phá:** trong `src/client/lock.ts`, bỏ `!allowed.includes(found.id)`. Test nào đỏ, và nó kể câu chuyện gì?

## 13. Việc chưa xong thì đừng ghi là đã xong

- **Chặn ai:** chính app. Trước đây bấm đổi mã khôi phục rồi hủy Face ID thì app đã ghi "mã cũ bỏ rồi", dù server chưa hề đổi. Lần sau mở app bị chặn, máy không có passkey thì kẹt luôn.
- **Thế nào:** chỉ ghi "chưa cất mã mới" sau khi server nhận. Nếu app tắt đúng lúc đó, phiên bản bản sao trên server cho biết sự thật.
- **Bài học thêm:** link mời chỉ là địa chỉ app. Bí mật ghép cặp mà nằm trong link thì ai đọc được tin nhắn Zalo cũng có.
- **Thử phá:** trong `newRecoveryCode` (`src/client/account.ts`), thêm `codeConfirmed: false` vào lệnh `saveVault`. Test nào đỏ?

## 14. Im lặng cũng là một lỗ hổng

- **Chặn ai:** kẻ có mã khôi phục của bạn đăng nhập ở máy khác. Trước đây máy bạn chỉ lẳng lặng về màn chào, nhìn như app bị lỗi.
- **Thế nào:** máy còn khóa mà hết phiên thì nói rõ "Bạn đã bị đăng xuất" và cách xử lý. Phát hiện được tấn công cũng quan trọng như chặn nó.
- **Gửi lại tin kẹt:** tin chưa gửi cất ở dạng bản mã. Gửi lại bừa thì số thứ tự bị lệch và app tự báo động giả; báo giả nhiều lần thì lúc thật chẳng ai tin.
- **Hỏng khi:** kẻ đó nhanh tay đổi mã khôi phục và Face ID trước bạn.
- **Thử phá:** trong `restore` (`src/client/room.ts`), luôn dùng `id` cũ. Test nào đỏ?

## 15. Cảnh báo phải hiểu được mới có ích

- **Chặn ai:** server giấu hay sửa tin, và thói quen "thấy cảnh báo là bỏ qua".
- **Thế nào:** cảnh báo có nút "Nghĩa là gì?" và không tắt được. Tự tắt được thì kẻ tấn công chỉ cần chờ bạn bấm tắt.
- **Tắt thông báo:** phải đợi server xóa địa chỉ nhận xong mới nói "đã tắt". Nói trước là nói dối.
- **Thử phá:** trong `turnOffPush` (`src/client/push.ts`), đưa dòng `localStorage.setItem` lên đầu. Test nào đỏ?

## 16. Thêm tính năng mà không nới luật cũ

- **Chuyện gì:** lời nhớ giờ tự viết được. Nhưng lời nhớ được hiện trên màn hình khóa, và luật ở bài 9 là chỉ hiện câu có sẵn.
- **Cách dễ mà sai:** cho hiện luôn câu tự viết. Khi đó người gửi (hoặc một lỗi trong app) đặt được chữ bất kỳ lên màn hình khóa của bạn, ai đứng cạnh cũng đọc được.
- **Cách đã chọn:** tin chỉ mang nhãn `rieng`; màn hình khóa đổi nhãn đó thành một câu chung. Câu thật chỉ hiện trong chat, sau màn khóa.
- **Cất ở đâu:** câu tự viết nằm trong kho mã hóa của máy, không ở `localStorage`, để đăng xuất là mất theo.
- **Thử phá:** trong `src/client/notice.ts`, truyền nội dung tin làm tham số thứ ba của `missText`. Test nào đỏ?

## 17. Trình duyệt riêng tư và câu báo lỗi sai bệnh

- **Chuyện gì:** trên Brave, bật thông báo báo `AbortError` và app bảo "mở lại app". Làm bao nhiêu lần cũng vô ích: Brave cố ý tắt đường thông báo qua Google.
- **Vì sao Brave tắt:** máy chủ thông báo biết máy bạn nhận thông báo lúc nào, dù không biết nội dung. Đó là siêu dữ liệu (metadata); bật hay không là quyền của người dùng, nên app chỉ chỉ chỗ.
- **Hai lỗi chồng nhau:** bật xong vẫn hỏng, vì server chỉ nhận địa chỉ của Apple. Sửa xong lỗi đầu phải đi tiếp tới cuối đường.
- **Thử phá:** trong `isAllowedPushEndpoint` (`src/worker/push.ts`), bỏ phần kiểm tra `url.pathname`. Test nào đỏ?

## 18. Bảo mật quá phiền thì người ta bỏ dùng

- **Chuyện gì:** trước đây cứ rời app là khóa, nên quay lại trả lời một tin cũng phải quét Face ID. Giờ chỉ khóa khi app bị tắt hẳn.
- **Còn chặn ai:** người lấy được điện thoại đang mở lúc app đã tắt. Còn khi máy khóa thì chính iPhone chặn.
- **Cái giá:** ai cầm máy đang mở mà app còn chạy nền thì đọc được hết. Sắp đưa máy cho người khác thì vuốt tắt app trước.
- **Thế nào:** trạng thái "đã mở khóa" chỉ nằm trong bộ nhớ. Ghi nó vào `localStorage` thì nó sống lâu hơn app, và màn khóa thành vô dụng.
- **Vì sao không lo mã hóa:** màn khóa chặn người cầm máy; mã hóa đầu cuối chặn server. Hai kẻ khác nhau, nới cái này không yếu cái kia.
- **Thử phá:** trong `src/client/lock.ts`, đổi `locked: true` ở `state` ban đầu thành `false`. Test nào đỏ?

## 19. Thêm một tính năng là thêm người được biết chuyện của bạn

- **Chuyện gì:** phần học có thẻ từ, tiến độ và giọng đọc. Ba thứ này có mức riêng tư khác nhau.
- **Dữ liệu chung và dữ liệu riêng:** bộ thẻ thì ai xem cũng được, nên để trong code. Còn bạn hay quên từ nào là chuyện riêng, nên mã hóa trên máy như tin nhắn.
- **Kẻ ít ai ngờ:** một số giọng đọc của Chrome chạy trên mạng, nên từ bạn đang học được gửi cho Google. CSP không chặn được, vì chính trình duyệt gửi chứ không phải trang web. App chỉ dùng giọng có `localService`.
- **Thư viện ngoài:** `ts-fsrs` chạy trong app nên đọc được mọi thứ app đọc được, kể cả khóa. Vì vậy phải khóa đúng phiên bản, xem nó kéo theo gì, và không cho nó chạy script lúc cài. Đó là rủi ro chuỗi cung ứng.
- **Dùng chung máy:** tiến độ ghi kèm mã tài khoản, nên người đăng nhập sau không thấy của người trước.
- **Thử phá:** trong `src/client/speech.ts`, bỏ `.filter((voice) => voice.localService)`. Test nào đỏ?

## 20. Cách bạn tải dữ liệu cũng kể chuyện về bạn

- **Chuyện gì:** giọng đọc được thu sẵn thành hơn 2.600 đoạn. Nếu mỗi từ một file thì nhanh, nhưng server thấy `brot.mp3` là biết bạn đang học từ Brot, dù tiến độ đã mã hóa.
- **Thế nào:** gói cả ngôn ngữ vào một file và tải một lần. Server chỉ biết bạn học tiếng Đức.
- **Cái giá:** tốn khoảng 21 MB thay vì vài KB. Riêng tư thường phải trả bằng thứ khác.
- **Giấy phép cũng là một loại rủi ro:** giọng AI "học" từ người thật. Phải xem nó học từ ai, và có được phép không.
- **Thử phá:** trong `unpackAudio` (`src/study/audio.ts`), bỏ dòng kiểm tra `MAGIC`. Test có đỏ không? Vì sao? Gợi ý: đọc tiếp dòng `JSON.parse`.

## 21. Giao diện đẹp cũng có thể làm yếu bảo mật

- **Chuyện gì:** làm lại UI cho ít chữ, nhiều hình. Cách tiện nhất là tải font và bộ icon từ trang khác, nhưng phải nới CSP và cho trang đó biết ai đang mở app.
- **Thế nào:** dùng font có sẵn của iPhone (`ui-rounded`), icon tự vẽ nằm trong code. CSP không đổi.
- **Một dòng HTML cũng có giá:** muốn app tràn lên tai thỏ, mẹo phổ biến là thêm thẻ `black-translucent`. Nhưng thẻ này chỉ có tác dụng khi xóa app cài lại, mà xóa app có thể mất khóa giải mã. Nên chỉ đổi màu bằng CSS.
- **Chữ nào không được bỏ:** mã khôi phục, vị trí chính xác, so bốn hình, xóa tài khoản. Icon dễ hiểu sai, mà hiểu sai ở đây là mất tin nhắn hoặc lộ vị trí.
- **Thử phá:** thêm `<link>` tới một font của Google vào `index.html`, mở app và xem bảng Console. Dòng nào của CSP đã chặn?

## 22. Khóa API: dùng lúc làm, đừng mang theo lúc chạy

- **Chuyện gì:** giọng đọc mới do AI của Microsoft tạo, gọi qua Vercel bằng một khóa tính tiền theo lượt. Ai lấy được khóa là tiêu tiền của bạn.
- **Thế nào:** chỉ script trên máy bạn dùng khóa, rồi cất kết quả vào `de.bin`. App và server không hề biết có khóa, nên có bị hack cũng không lộ. Lúc học cũng không có gì gửi cho Vercel.
- **Cái bẫy:** `npm run secrets:upload` đẩy **mọi dòng** trong `.env.deploy` lên Cloudflare. Để khóa ở đó thì sớm muộn cũng lên server. Vì vậy khóa để làm việc nằm ở file riêng, `.env.tts`.
- **Xóa dòng chưa đủ:** khóa đã nằm trong file thì có thể còn trong bản sao lưu máy. Xong việc thì thu hồi khóa trên trang Vercel, và đặt hạn mức chi tiêu từ đầu.
- **Thử phá:** chạy `npm run build`, rồi `grep -r VERCEL_AI dist`. Có thấy gì không? Nếu đổi tên khóa thành `VITE_...` và dùng trong `src/client` thì sao?

## 23. Muốn khoe chuỗi ngày, không cần kể từng ngày

- **Chuyện gì:** lửa chung cần biết người kia đã học những ngày nào. Cách dễ nhất là gửi cả danh sách, và bản thiết kế đầu cũng định vậy.
- **Lộ gì:** người kia thấy hết ngày nào bạn lười. Server không đọc được, nhưng bản mã cứ dài dần ra, nên **nhìn cỡ là đoán được số ngày**.
- **Thế nào:** chỉ gửi ngày đầu và ngày cuối của chuỗi. Phần chung là đoạn giao nhau, tính ra vẫn đúng. Gửi ít hơn thì vừa kín hơn vừa dễ code hơn.
- **Bạn cũng có thể là kẻ tấn công:** người kia sửa app để khai đã học từ năm 1970. Nhưng đoạn giao không bao giờ dài hơn chuỗi của chính bạn, nên khai gian vô ích. Thiết kế tốt là khiến nói dối không được lợi gì.
- **Vẫn lộ:** server thấy *lúc nào* có bản mới, nên đoán được giờ bạn học xong. Đó là metadata, mã hóa không giấu được.
- **Cái bẫy đổi máy:** máy mới chưa có tiến độ mà vội gửi chuỗi rỗng là xóa mất lửa của cả hai. Nên phải đọc bản đang có trước, rồi mới ghi.
- **Thử phá:** trong `shareRun` (`src/client/room.ts`), bỏ `!this.paged ||`. Rồi trong `parseRun` (`src/study/days.ts`), bỏ `&& to <= shift(today, 1)`. Test nào đỏ?

## 24. Dữ liệu sai cũng là lỗi, dù code đúng

- **Chuyện gì:** câu kiểm tra lấy ba nghĩa khác làm đáp án sai. Bộ thẻ có 56 nghĩa dùng chung, ví dụ "tạm biệt" là cả *tschüs* lẫn *Auf Wiedersehen*. Bốc bừa thì có câu hai đáp án đúng, và app mắng người trả lời đúng.
- **Thế nào:** test chạy qua **mọi** thẻ, không chỉ vài thẻ ví dụ. Vài thẻ ví dụ thì lúc nào cũng đẹp.
- **Liên hệ bảo mật:** kẻ tấn công luôn tìm đúng trường hợp bạn không thử. Thử được hết thì thử hết.
- **Thử phá:** trong `sameMeaning` (`src/study/quiz.ts`), chỉ giữ `a === b`. Test nào đỏ, và từ nào bị bắt?

## 25. Mã QR lạ: ai quét thì người đó đăng nhập

- **Chuyện thật:** người mới tinh bấm "Tạo tài khoản mới" mà iPhone đòi quét QR. Lỗi do app: nó hỏi passkey cũ trước, mà máy chưa có passkey nào thì iPhone chỉ còn cách mời dùng máy khác.
- **Chặn ai:** người quét hộ, kể cả người tốt. Quét lúc *tạo* thì passkey nằm trên máy họ, họ vào được tài khoản của bạn mãi. Quét lúc *đăng nhập* thì ngược lại: họ vừa đưa tài khoản của chính họ sang máy bạn.
- **Thế nào:** lúc tạo, server chỉ xin passkey của chính máy này (`localDevice`). Lúc đăng nhập thì không tắt QR được, nên app dặn bằng lời.
- **Giới hạn:** đây là lời *xin* trình duyệt, server không kiểm chứng được. Nó chặn người dùng thật lỡ tay, không chặn người tự sửa trình duyệt của mình, mà người đó cũng chỉ hại được chính mình.
- **Bài học thêm:** chữa một lỗi (trùng tài khoản) bằng cách làm khó người mới là chữa sai chỗ. Và đoán không chắc thì chỉ nên hướng dẫn, đừng chặn.
- **Thử phá:** trong `src/worker/auth.ts`, bỏ dòng `preferredAuthenticatorType`. Test nào đỏ?

## 26. Đóng cửa chưa phải là thôi nghe

- **Chuyện gì:** đăng xuất một máy thì server đóng kết nối của nó. Nhưng đóng chỉ nghĩa là server thôi *nói*; máy kia vẫn *gửi* tới được, và server vẫn làm theo.
- **Chặn ai:** kẻ đang cầm máy bạn vừa đăng xuất từ xa. Họ sửa app để lờ đi tín hiệu đóng, rồi gửi tin, đổi tên, xóa vị trí dưới tên bạn.
- **Thế nào:** kết nối không còn mở thì bỏ qua mọi thứ nó gửi, kiểm tra ngay dòng đầu, trước khi đọc nội dung.
- **Manh mối:** một dòng lỗi vô hại trong log CI, "send() after close()". Vá bằng `try/catch` thì hết lỗi nhưng lỗ hổng còn nguyên. Lỗi lạ là để hỏi vì sao, không phải để giấu.
- **Thử phá:** trong `webSocketMessage` (`src/worker/RoomDO.ts`), bỏ dòng kiểm tra `readyState`. Test nào đỏ?

## 27. Bộ nhớ của phòng có thể bị xóa bất cứ lúc nào

- **Chuyện gì:** Cloudflare cho Durable Object "ngủ" khi rảnh, và có thể khởi động lại nó. Biến trong bộ nhớ (`Map`, thuộc tính của class) mất hết, chỉ SQLite còn lại.
- **Chặn ai:** mạng chập chờn. Máy gửi mất hồi âm, gửi lại cùng tin, đúng lúc phòng vừa thức dậy. Nếu việc chống lặp nằm trong bộ nhớ, tin sẽ hiện hai lần.
- **Thế nào:** chống lặp dựa vào `UNIQUE (sender, id)` trong SQLite, nên sống sót qua giấc ngủ. Còn bộ đếm gửi nhanh (`recent`) thì cố ý để trong bộ nhớ: phòng chỉ ngủ khi đã im khoảng 10 giây, tức cửa sổ đếm đã trôi qua, và ghi bộ đếm xuống SQLite sẽ tốn thêm dòng ghi cho mọi lệnh.
- **Câu hỏi nên tự hỏi:** "nếu dòng này mất giữa chừng thì sao?" Thứ gì sai đi khi mất (tin đôi, tin mất) phải nằm trong storage. Thứ gì chỉ hơi phiền (một thông báo thừa) thì để bộ nhớ cũng được.
- **Thử phá:** trong `receive` (`src/worker/RoomDO.ts`), thay câu `SELECT seq, at FROM messages WHERE sender = ? AND id = ?` bằng một `Map` id → seq trong bộ nhớ. Test "gửi lại cùng id không tạo tin đôi" vẫn xanh, chỉ test "phòng ngủ dậy giữa chừng" đỏ. Vì sao test cũ không bắt được?

---

## 28. Test xanh vẫn có thể canh giữ một luật sai

- **Chuyện gì:** tối nào hai bạn cũng học, mà lửa cứ lên 1 rồi tắt. Ngày đổi đúng 0 giờ, nên bài học khuya bị cắt đôi hoặc rơi sang hôm sau, và ngày hôm trước bị trống.
- **Vì sao test không báo:** có hẳn một test ghi "qua nửa đêm thì đếm lại từ đầu". Code làm đúng luật, nhưng luật không khớp với cách người ta sống.
- **Thế nào:** ngày học đổi lúc 4 giờ sáng (`DAY_START` trong `src/study/days.ts`). Mọi nơi đều hỏi `dayOf`, nên sửa một chỗ là đủ.
- **Cách tìm ra:** mô phỏng "ngày nào cũng học lúc 8 giờ sáng" thì luôn xanh. Phải cho giờ học, câu sai và chỗ bỏ dở chạy ngẫu nhiên mới thấy. Và phải dò đúng bản đang chạy trên điện thoại (`origin/main`), không phải nhánh cũ trên máy.
- **Thử phá:** đổi `DAY_START` thành 0 rồi chạy `npx vitest run test/unit/study`. Chuỗi trong test "đêm nào cũng học" ra bao nhiêu?

## 29. Phép kiểm tra biết trước đáp án thì không kiểm tra gì

- **Chuyện gì:** script thu giọng cho máy nghe lại từng từ để bắt lỗi, mà nhiều từ đọc kiểu Anh vẫn lọt.
- **Vì sao:** script báo trước cho máy nghe là "tiếng Đức". Nghe "Bed", nó tự sửa thành *Bett* rồi chấm đúng. Bỏ gợi ý thì lỗi hiện ra ngay.
- **Trong security cũng vậy:** test tấn công mà gọi thẳng hàm đã lọc sẵn đầu vào thì luôn xanh. Người kiểm phải đứng ở chỗ của kẻ tấn công, không phải chỗ của người viết code. Vì thế test phải **đỏ** trước đã.
- **Tham số bị bỏ qua trong im lặng:** script xin đọc chậm 0,9, model nhận mà không làm và không báo lỗi. Cờ bảo mật cũng hay hỏng kiểu này, nên phải đo kết quả chứ đừng tin là đã bật.
- **Hai lớp chặn tiền:** script tự dừng ở `--max-usd`, còn khóa có ngân sách trên Vercel. Lớp đầu ngăn code chạy quá tay, lớp sau ngăn kẻ trộm khóa. Kẻ trộm không chạy script của bạn.
- **Thử phá:** trong `matches` (`scripts/make-audio.py`), so cả hai vế với `hard_ends=True`. *Bett* và "Bed" có còn bị phân biệt không? Vì sao chỉ được nới một chiều?

## Vibe coding cho chuẩn

1. **Nói rõ muốn gì trước khi code.** Dự án này bắt đầu bằng phỏng vấn và bản thiết kế.
2. **Bắt AI chứng minh.** "Chạy được rồi" không tính; test đỏ rồi xanh mới tính.
3. **Test là hợp đồng.** Bạn không cần đọc hết code, nhưng phải đọc hết tên test.
4. **Mỗi lần một việc nhỏ.** Lần này gộp cả app vào một PR là ngoại lệ, và khó review hơn hẳn.
5. **Để một AI khác soi.** Người viết hay bỏ sót lỗi của chính mình.
6. **Không giải thích được thì chưa merge.**

## Trước khi mở cho mọi người

- [ ] Tự làm hết các bài "thử phá" ở trên.
- [ ] Hai iPhone thật dùng ổn trong một tuần.
- [ ] Có trang quyền riêng tư và đã kiểm tra quy định về dữ liệu cá nhân.
- [ ] Nhờ ít nhất một người khác đọc `src/crypto` và `src/worker`.
