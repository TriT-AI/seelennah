# Thiết kế: lần đầu dùng app

- Ngày: 2026-12-11
- Trạng thái: đã làm, chờ thử trên iPhone thật
- Bản phác: `.superpowers/brainstorm/92547-1797022542/content/` (`install-flow.html`, `welcome.html`, `setup.html`)

**[Chủ dự án]** là điều chủ dự án đã quyết. Phần còn lại là đề xuất đã được duyệt ở bước bàn bạc, hoặc ghi rõ *(người làm tự quyết)*.

## Mục đích

- Người được mời bấm link trong Zalo/Messenger tự đi được tới app trên màn hình chính, không cần ai chỉ. [Chủ dự án]
- Người mới không bị kẹt ở đăng nhập passkey. [Chủ dự án]
- Đẹp và ít chữ: mỗi màn một việc, nhiều nhất một dòng phụ, dùng hình thay chữ. [Chủ dự án]

**Không làm:** màn khóa, màn so bốn hình, lời nhắc thông báo. Không đổi thứ tự mở khóa trong `App.tsx` (đồng bộ khóa, bắt cất mã trước khi vào app). Không dùng ảnh chụp màn hình. iPad đi Safari (máy tự xưng là Mac) để sau.

**Coi là thất bại nếu:**
- người mới phải đọc một đoạn văn mới biết làm gì;
- app đoán sai trình duyệt mà người dùng không có lối thoát;
- có thêm thứ gì đọc được rời khỏi máy;
- phải nới CSP.

## Ai tới, từ đâu

Đường chính: người A gửi link qua Zalo/Messenger, người B bấm vào. [Chủ dự án]

| Tình huống | Màn |
|---|---|
| iPhone, trong Zalo, Messenger, Facebook, Instagram, Line | **Mở bằng Safari** |
| iPhone, Chrome / Edge / Firefox | **Mở bằng Safari** (giữ một bộ hình duy nhất là của Safari) |
| iPhone, Safari | **Cài Seelennah**: 3 ô (iOS 26 trở lên) hoặc 2 ô (iOS 18 trở xuống) |
| iPhone, app lạ không nhận ra | **Cài Seelennah**, thêm dòng nhỏ "Không thấy nút ⋯? Mở bằng Safari." |
| Mở từ màn hình chính, Android, máy tính | **Màn chào** |

## Mối đe dọa

| Ai | Muốn gì | Cách | Chặn |
|---|---|---|---|
| Kẻ gửi link giả | Đưa người dùng sang trang giả để lấy mã khôi phục | Gửi `seelennah…/?u=trang-gia`, mong nút "Mở Safari" mở địa chỉ lạ | Địa chỉ của nút luôn dựng từ `location.origin`, không đọc query hay hash. Test: URL có tham số lạ, nút vẫn trỏ về đúng origin |
| Người tốt bụng quét hộ QR | Vô tình đưa tài khoản *của họ* sang máy này | Người mới bấm đăng nhập, iPhone mời quét QR | Người mới không đi qua đường đăng nhập (nút chính là "Bắt đầu"). Bảng cứu nhắc "Thấy mã QR thì đừng nhờ ai quét." Test e2e cũ: người mới không bao giờ bị gọi passkey bắt buộc |
| Ai đó đọc log hoặc server | Biết người dùng xài app gì, bản iOS nào | Gom kết quả nhận diện trình duyệt | Chỉ đọc user agent trên máy, không gửi, không ghi log |
| Người nhận tin mời | Đọc bí mật trong tin | Tin mời có kèm mã | Câu chữ trong tin là hằng số, chỉ có địa chỉ app. Test: nội dung chia sẻ không chứa mã mời |

`x-safari-https://` là chuyển trang, không thuộc phạm vi CSP, nên `public/_headers` giữ nguyên. `e2e/csp.spec.ts` phải vẫn qua.

## Các cách đã cân nhắc

| Việc | Các cách | Chọn |
|---|---|---|
| Cách làm | (1) Sửa ngay trên các màn hiện có. (2) Gom thành luồng `onboarding/` riêng | **(1).** Cách (2) phải viết lại phần mở khóa trong App.tsx, chỗ nhạy cảm nhất, chỉ để đổi giao diện [Chủ dự án] |
| Trong Zalo | A: một nút "Mở Safari". B: hình chỉ nút ⋯, kèm "Chép link" | **A, lấy B làm dự phòng** [Chủ dự án] |
| Trong Safari | A: mũi tên + 3 ô. B: hình tự lật. C: giữ như cũ | **A** [Chủ dự án] |
| Màn chào | A: "Bắt đầu" là nút chính. B: hỏi tên ngay, bàn phím gợi ý passkey | **A** [Chủ dự án] |
| Đăng nhập hỏng | Đoạn văn; bảng có nút | **Bảng có 3 nút** [Chủ dự án] |
| Home lần đầu | A: hai thẻ theo vai. B: hỏi "ai gửi link". C: giữ như cũ | **A** [Chủ dự án]. B sai với người tự tải app rồi rủ người kia |
| Hình minh họa | Vẽ bằng nét SVG/CSS; ảnh chụp màn hình | **Vẽ bằng code**: CSP giữ nguyên, tự đổi màu theo chế độ tối, không lỗi thời khi iOS đổi ảnh |
| Cách giao việc | 3 PR; 1 PR với 3 phần làm song song | **1 PR, 3 phần song song**, test tổng viết trước [Chủ dự án] |

## Người dùng thấy gì

Chữ trong ngoặc kép là chữ thật trên màn hình. Màu, font, nút dùng lại `styles.css`. Mọi màn phải vừa 375–440 px, cả nền sáng lẫn nền tối.

### Phần 1: Cài app

**Mở bằng Safari** (trong Zalo và các app tương tự)
- Hai vòng tròn, tiêu đề "Mở bằng Safari".
- Dòng phụ: "{Tên app} không cài app được." Với Chrome/Edge/Firefox thì là "Cài Seelennah bằng Safari nhé."
- Nút chính "Mở Safari" là một thẻ `<a>` trỏ tới `x-safari-https://{host}/`.
- Bấm nút mà sau 2 giây trang vẫn hiện (`document.visibilityState === "visible"`), hoặc bấm dòng "Không mở được?", thì hiện phần dự phòng:
  - mũi tên nhún và vòng tỏa chỉ lên nút ⋯ ở góc trên phải;
  - 2 bước có số: "Bấm ⋯ ở góc trên", "Chọn mở bằng trình duyệt";
  - nút "Chép link", chép `location.origin`.
- Tên mục trong menu của từng app phải kiểm trên máy thật rồi sửa lại cho đúng.

**Cài Seelennah** (Safari)
- Tiêu đề "Cài Seelennah", dòng phụ "3 chạm, khoảng 10 giây" (2 ô thì "2 chạm").
- Mũi tên nhún chỉ xuống đúng vị trí nút trên thanh dưới thật: góc phải với ⋯ (iOS 26), chính giữa với Chia sẻ (iOS 18).
- Các ô có số, kèm hình giống nút trong iPhone:
  - iOS 26: "Bấm ⋯ bên dưới", "Chia sẻ", "Thêm vào MH chính";
  - iOS 18: "Bấm Chia sẻ bên dưới", "Thêm vào MH chính".
- Đọc phiên bản qua `Version/(\d+)` trong user agent. Không đọc được thì coi là iOS 26 *(người làm tự quyết)*.
- Bỏ các dòng "Đã có tài khoản?…" và "Đang xem trong Zalo…".

### Phần 2: Màn chào và bảng cứu

**Màn chào**
- Hai vòng tròn, "Seelennah", "Gần nhau trong tâm hồn.", "Chỉ hai bạn đọc được."
- Nút chính "Bắt đầu" dẫn vào bước Tên.
- Nút chữ "Tôi đã có tài khoản" mở bảng (dùng lại `Sheet.tsx`) với 2 lựa chọn:
  - **Passkey**, dòng phụ "Máy dùng chung iCloud với máy cũ". Bấm là gọi `signIn()`.
  - **Mã khôi phục**, dòng phụ "Mất máy cũ, hoặc khác iCloud". Bấm là sang bước nhập mã như hiện nay.
- Bị đăng xuất mà máy vẫn còn khóa (`hasVault`):
  - một dòng in đậm "Bạn đã bị đăng xuất.";
  - dòng "Không phải bạn?" mở phần giải thích cũ.

**Bảng cứu** "Máy này chưa có passkey"
- Dòng phụ "Thấy mã QR thì đừng nhờ ai quét."
- Ba nút: "Tạo tài khoản mới" (sang bước Tên), "Dùng mã khôi phục", "Thử lại".
- "Thử lại" gọi lại passkey, nên máy chưa có passkey sẽ lại thấy QR. Vẫn giữ nút này, vì người dùng có thể lỡ tay hủy hoặc vừa bật passkey xong, và dòng nhắc QR nằm ngay phía trên. [Chủ dự án]
- Hiện khi `signIn` hỏng vì `NotAllowedError`/`AbortError`, hoặc `ApiError` mã `invalid`. Khi mã là `invalid` thì đổi tiêu đề thành "Passkey này không còn tài khoản" *(người làm tự quyết)*.
- Bảng này thay cho câu chữ trong `signInError`. Lỗi mạng và các lỗi khác vẫn hiện như cũ.
- Nếu bảng "Tôi đã có tài khoản" đang mở thì đóng nó trước, rồi mới mở bảng cứu. Không chồng hai bảng lên nhau.
- Hướng dẫn bật passkey (`PasskeyHelp`) vẫn hiện trong bảng khi lỗi là lỗi passkey.

### Phần 3: Ba bước và Home

**Thanh tiến độ** 3 nấc, đặt dưới header. Chỉ hiện trên ba màn này khi đang tạo tài khoản mới. Không hiện khi tạo lại mã từ Cài đặt, khi khôi phục, hay ở màn `MakeCode`. App cần biết "đang tạo mới": thêm cờ `fresh` vào `view` "code" và "faceId" trong `App.tsx`, chỉ bật từ `onSignedUp` *(người làm tự quyết)*.

1. **Tên**
   - Tiêu đề "Bạn tên gì?", dòng phụ "Người ấy sẽ thấy tên này."
   - Ô "Tên gọi" giữ `autocomplete="nickname webauthn"` và gợi ý passkey như cũ.
   - Nút "Tạo bằng passkey", dưới nút là dòng "Không cần mật khẩu. Xác nhận bằng Face ID." (máy khác iOS: "… bằng khuôn mặt, vân tay hoặc mã PIN.").
   - Giữ cảnh báo `hasVault`.
   - Bỏ dòng "Đã có tài khoản? Quay lại…".
   - Máy chưa bật passkey thì hiện thẻ "Bật passkey trước đã", là chuỗi nút đúng như trong Cài đặt (`Cài đặt › Tên bạn › iCloud › Mật khẩu`, rồi `Đồng bộ hóa iPhone này` kèm hình công tắc), cuối thẻ là "Xong thì quay lại đây." Mỗi hệ máy trong `PasskeyHelp` đổi sang dạng chuỗi nút này. Chữ "Đồng bộ hóa iPhone này" phải còn, vì `layout.spec` dò nó.
2. **Cất mã này**
   - Dòng phụ "Mất máy, chỉ mã này mở lại được tin nhắn."
   - Mã xếp 9 ô, lưới 3×3.
   - Một câu cảnh báo "Ai có mã là đọc được hết. Đừng gửi ai."
   - Hai nút "Sao chép" và "Đã cất".
3. **Đổi máy, vẫn đọc được tin**
   - Hai vòng tròn, "Passkey trên iCloud sẽ mở được tin nhắn ở máy mới." Máy khác iOS: "Passkey sẽ mở được tin nhắn ở máy mới."
   - Cảnh báo một dòng "Nhớ bật xác thực hai yếu tố cho iCloud." (khác iOS: "… cho tài khoản giữ passkey.").
   - Hai nút "Bật" và "Để sau".

**Home lần đầu** (chưa có cặp)
- Hai vòng tròn: vòng của mình có chữ cái đầu, vòng còn lại để trống. Dòng phụ "Ghép với người ấy".
- Hai thẻ bấm được:
  - **Tôi mời**, "Tạo mã cho người ấy quét", dẫn tới `pairUp("invite")`;
  - **Tôi được mời**, "Quét mã trên máy người ấy", dẫn tới `pairUp("join")`.
- Bên dưới là "Nên ghép khi ở cạnh nhau hoặc đang gọi điện."
- Thẻ "Cặp đã hủy" vẫn nằm phía trên như cũ.
- Nút "Học tiếng Đức" xuống thành một dòng chữ nhỏ ở cuối màn.
- `Pair.tsx`: "Người ấy chọn **Tôi được mời** rồi quét."

**Tin mời**
- `shareAppLink` gửi `{ title: "Seelennah", text: "Cài Seelennah để nhắn riêng với mình nhé 💛", url: location.origin }`.
- Máy không có bảng chia sẻ thì sao chép `"{text} {url}"`.

## Cách làm: 1 PR, 3 phần song song [Chủ dự án]

**Bước 0, làm tuần tự trước khi chia việc:**
- `e2e/onboarding.spec.ts`, **test tổng**, chạy xong phải thấy hỏng (xem dưới).
- Sửa test cũ sang chữ mới, cũng phải hỏng:
  - `flow.spec.ts`: hàm `signUp` / `keepCode` dùng "Bắt đầu", "Đã cất"; các bước ghép cặp dùng "Tôi mời", "Tôi được mời"; các chỗ dò "Tạo tài khoản mới" trên màn chào đổi thành "Bắt đầu";
  - `layout.spec.ts`: danh sách nút của màn chào là `["Bắt đầu", "Tôi đã có tài khoản"]`, bỏ test "trong Safari…" cũ (test tổng thay chỗ).
- Phần dùng chung, để 3 nhánh không đụng nhau:
  - icon mới trong `Icon.tsx`: `more` (⋯), `open` (↗);
  - ba file CSS rỗng `src/client/styles/{install,welcome,setup}.css`, import sẵn trong `main.tsx`;
  - component `Steps` (thanh tiến độ) để trống trong `src/client/Steps.tsx`.

**Phân file** (mỗi phần chỉ sửa file của mình):

| Phần | File được sửa | Test riêng |
|---|---|---|
| 1 · Cài app | `platform.ts`, `screens/Install.tsx` (mới), chỗ gọi Install trong `Welcome.tsx` (chỉ khối `if (isIPhone() && !isStandalone…)`), `styles/install.css` | `test/unit/platform.test.ts`, `e2e/install.spec.ts` |
| 2 · Màn chào + bảng cứu | `Welcome.tsx` (màn `start` và `signup`), `errors.ts`, `styles/welcome.css` | `test/unit/client.test.ts` (phần đăng nhập hỏng), `e2e/welcome.spec.ts` |
| 3 · Ba bước + Home | `App.tsx` (cờ `fresh`), `Steps.tsx`, `RecoveryCode.tsx`, `FaceId.tsx`, `PasskeyHelp.tsx`, `Home.tsx`, `Pair.tsx`, `share.ts`, `styles/setup.css` | unit cho `share.ts`, `e2e/setup.spec.ts` |

Phần 2 và 3 cùng đụng màn Tên. Để tránh đụng nhau, bước 0 tạo sẵn `Steps({ at })` (lúc đầu trả `null`). Phần 2 đặt `<Steps at={1} />` vào màn Tên, phần 3 vẽ thật thanh tiến độ. Bước 0 cũng chuyển khối cài app sang `screens/Install.tsx`, để phần 1 không phải sửa `Welcome.tsx` *(người làm tự quyết)*.

Mỗi phần chạy trong worktree riêng, làm TDD (test hỏng, code, test qua), có một lần review riêng. Gộp xong thì: test tổng qua, `npm test`, `npm run e2e`, `npm run typecheck` đều qua, rồi review cả luồng một lượt. Bài học ghi vào `docs/learning/`.

**Test tổng** gồm hai file, vì Playwright chỉ có passkey ảo trên Chromium và chỉ chạy file tên có `flow` trên đó *(người làm tự quyết)*:
- `e2e/onboarding.spec.ts` (WebKit, iPhone): mục 1, 2, 3, 6.
- `e2e/onboarding-flow.spec.ts` (Chromium): mục 4, 5. Chép hàm `newPhone` tối giản từ `flow.spec.ts`.

1. iPhone, user agent có `Zalo`:
   - thấy "Mở bằng Safari";
   - link "Mở Safari" có `href` đúng là `x-safari-https://localhost:4173/`, kể cả khi URL có `?u=https://evil.example`;
   - bấm "Không mở được?" thì thấy "Chép link".
   - Test tổng không bấm thẳng vào link, vì trình duyệt test xử lý scheme lạ không ổn định. Chuyện tự hiện dự phòng sau 2 giây do test riêng của phần 1 lo.
2. iPhone Safari `Version/26` thấy 3 ô; `Version/18` thấy 2 ô. Không thấy nút "Bắt đầu".
3. Mở từ màn hình chính:
   - các nút là "Bắt đầu" và "Tôi đã có tài khoản";
   - bấm "Tôi đã có tài khoản" thì thấy hai lựa chọn "Passkey" và "Mã khôi phục".
4. Trọn đường người mới (Chromium, passkey ảo), từ "Bắt đầu" tới Home:
   - thanh tiến độ ở nấc 1, 2, 3 trên ba màn;
   - Home có "Tôi mời" và "Tôi được mời";
   - không lần nào bị gọi passkey bắt buộc.
5. Đăng nhập hỏng (giả `NotAllowedError`) thì thấy bảng "Máy này chưa có passkey" với ba nút "Tạo tài khoản mới", "Dùng mã khôi phục", "Thử lại". Bấm "Tạo tài khoản mới" thì tới ô "Tên gọi".
6. Mỗi màn mới, ở 375×667 và 440×956, cả nền sáng lẫn tối:
   - không cuộn ngang;
   - nút cao ít nhất 44 px;
   - nút nằm trong màn hình.

## Thử trên iPhone thật trước khi merge

- [ ] Trong Zalo và Messenger: nút "Mở Safari" có mở được Safari không. Ghi lại tên đúng của mục "mở bằng trình duyệt" trong menu ⋯ của từng app.
- [ ] Safari iOS 26 và iOS 18: mũi tên có chỉ đúng nút không.
- [ ] Mở app lần đầu từ màn hình chính: đi hết "Bắt đầu" → Home mà không phải đọc hướng dẫn.
- [ ] Máy chưa có passkey: bấm Passkey trong bảng "Tôi đã có tài khoản", hủy bảng QR thì thấy bảng cứu.
