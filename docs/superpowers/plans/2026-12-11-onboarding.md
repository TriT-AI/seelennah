# Kế hoạch: lần đầu dùng app

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người được mời bấm link trong Zalo tự đi tới app trên màn hình chính, người mới không bị kẹt ở passkey, và mỗi màn chỉ có một việc với rất ít chữ.

**Architecture:** Sửa ngay trên các màn hiện có. Bước 0 làm tuần tự: viết test tổng (thấy hỏng), sửa test cũ sang chữ mới, dựng sẵn phần dùng chung. Sau đó 3 phần chạy song song trong 3 worktree, mỗi phần chỉ sửa file của mình. Cuối cùng gộp lại: test tổng qua, rồi review cả luồng.

**Tech Stack:** React 19, vitest, Playwright (WebKit dùng giả lập iPhone 15, Chromium dùng passkey ảo), Cloudflare Workers.

**Spec:** `docs/superpowers/specs/2026-12-11-onboarding-design.md`

## Global Constraints

- Không nới CSP (`public/_headers` giữ nguyên), không thêm thư viện, không dùng `dangerouslySetInnerHTML`, không dùng ảnh chụp màn hình.
- Chỉ đọc user agent trên máy. Không gửi kết quả nhận diện lên server, không ghi log.
- Địa chỉ của nút "Mở Safari" chỉ dựng từ `location.host`, không bao giờ đọc query hay hash.
- Tin mời chỉ có câu chữ cố định và `location.origin`.
- Giao diện tiếng Việt, đúng từng chữ như spec. Vừa 375–440 px, cả nền sáng lẫn tối, nút cao ít nhất 44 px.
- Mỗi màn có nhiều nhất một dòng chữ phụ.
- Mỗi phần chỉ sửa các file liệt kê trong mục **Files** của mình.

## Review Focus

- **Link có tham số lạ** (`/?u=https://evil.example#x`): `href` của nút "Mở Safari" vẫn là `x-safari-https://{host}/`. Test ở bước 0, mục 1.
- **User agent vừa có `FBAN` vừa có `MessengerForiOS`:** phải ra "Messenger", không ra "Facebook". Test ở Task 1.
- **Đang mở bảng "Đã có tài khoản" mà đăng nhập hỏng:** chỉ còn bảng cứu, không chồng hai bảng. Test ở Task 2.
- **Tạo lại mã từ Cài đặt, hoặc mở Cài đặt → Đọc tin ở máy mới:** không hiện thanh tiến độ. Test ở Task 3.
- **Máy không có `navigator.share`:** sao chép đúng `"{câu mời} {origin}"`. Test ở bước 0 (sửa `flow.spec.ts`) và Task 3.

---

### Task 0: Test tổng và phần dùng chung (tuần tự, làm trước)

**Files:**
- Create: `e2e/onboarding.spec.ts`, `e2e/onboarding-flow.spec.ts`, `src/client/screens/Install.tsx`, `src/client/Steps.tsx`, `src/client/styles/install.css`, `src/client/styles/welcome.css`, `src/client/styles/setup.css`
- Modify: `e2e/flow.spec.ts`, `e2e/layout.spec.ts`, `playwright.config.ts`, `package.json` (script `preview:test`), `src/client/Icon.tsx`, `src/client/main.tsx`, `src/client/screens/Welcome.tsx` (chỉ khối cài app)

**Interfaces (Produces):**
- `InstallScreen(): JSX.Element` trong `screens/Install.tsx`. Ở bước này chỉ là khối "Cài app trước nhé" chuyển nguyên sang, kèm component `Intro` riêng. `Welcome.tsx` gọi `if (isIPhone() && !isStandalone(window)) return <InstallScreen />;`.
- `Steps({ at }: { at: 1 | 2 | 3 }): JSX.Element | null` trong `Steps.tsx`. Ở bước này trả `null`, Task 3 sẽ làm thật.
- Icon mới trong `Icon.tsx`: `more` (`"M5 12h.01M12 12h.01M19 12h.01"`), `open` (`"M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"`).
- Cổng e2e đọc từ biến môi trường: `E2E_PORT` (mặc định 4173). `baseURL = http://localhost:${E2E_PORT}`. Script `preview:test` dùng `--port ${E2E_PORT:-4173}`. Mọi test so địa chỉ phải lấy từ `baseURL`, không ghi cứng `4173`.

- [ ] **Bước 1: Cho e2e đọc cổng từ `E2E_PORT`**

  Sửa `playwright.config.ts` và `package.json`. Chạy `E2E_PORT=4174 npx playwright test e2e/csp.spec.ts`: phải qua.

- [ ] **Bước 2: Viết test tổng `e2e/onboarding.spec.ts`** (project WebKit)

  Đặt user agent bằng `test.use({ userAgent })`.

  ```ts
  const iphone = (tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
  const ZALO = iphone("Mobile/15E148 Zalo iOS");
  const SAFARI_26 = iphone("Version/26.0 Mobile/15E148 Safari/604.1");
  const SAFARI_18 = iphone("Version/18.6 Mobile/15E148 Safari/604.1");
  ```

  1. **"trong Zalo: một nút mở Safari, link lạ cũng không đổi được đích"** (user agent `ZALO`)
     - `goto("/?u=https://evil.example#x")`;
     - thấy heading "Mở bằng Safari" và chữ "Zalo không cài app được.";
     - link "Mở Safari" có `href` = `x-safari-https://localhost:${port}/`;
     - bấm "Không mở được?" thì thấy nút "Chép link".
  2. **"Safari iOS 26: 3 bước"** (user agent `SAFARI_26`)
     - thấy heading "Cài Seelennah", chữ "3 chạm, khoảng 10 giây";
     - `getByRole("listitem")` có đủ ba chữ "Bấm ⋯ bên dưới", "Chia sẻ", "Thêm vào MH chính";
     - không có nút "Bắt đầu".
  3. **"Safari iOS 18: 2 bước"** (user agent `SAFARI_18`)
     - thấy "2 chạm, khoảng 10 giây", các mục "Bấm Chia sẻ bên dưới" và "Thêm vào MH chính";
     - không có chữ "Bấm ⋯ bên dưới".
  4. **"mở từ màn hình chính: người mới là đường chính"** (`navigator.standalone = true`)
     - các nút là `["Bắt đầu", "Tôi đã có tài khoản"]`;
     - bấm "Tôi đã có tài khoản" thì `getByRole("dialog", { name: "Đã có tài khoản" })` có hai nút, tên bắt đầu bằng "Passkey" và "Mã khôi phục".
  5. **Bố cục**: lặp trên `[[375, 667], [440, 956]] × ["light", "dark"] × [ZALO, SAFARI_26, "standalone"]`:
     - `scrollWidth === width`;
     - mỗi nút và link cao ít nhất 44 px và nằm trong màn hình.

- [ ] **Bước 3: Viết test tổng `e2e/onboarding-flow.spec.ts`** (project Chromium, vì tên file có chữ `flow`)

  Chép hàm `newPhone` tối giản từ `flow.spec.ts`: passkey ảo, đếm `asked`, giả `face-id`.

  1. **"người mới đi hết một mạch, không bị hỏi passkey bắt buộc"**
     - Bấm "Bắt đầu". Màn Tên có heading "Bạn tên gì?" và `getByLabel("Bước 1/3")`.
     - Điền "Tên gọi", bấm "Tạo bằng passkey".
     - Màn mã có heading "Cất mã này" và "Bước 2/3". Có 9 `.code li`. Bấm "Đã cất".
     - Màn đọc tin có heading "Đổi máy, vẫn đọc được tin" và "Bước 3/3". Bấm "Để sau".
     - Tới Home: thấy nút tên bắt đầu bằng "Tôi mời" và nút tên bắt đầu bằng "Tôi được mời".
     - `asked` không chứa `"bắt buộc"`.
  2. **"đăng nhập hỏng: bảng cứu, không phải đoạn văn"** (máy mới, `faceId(page, false)`)
     - Bấm "Tôi đã có tài khoản", rồi nút "Passkey".
     - Chỉ còn đúng 1 `dialog`, tên là "Máy này chưa có passkey". Thấy chữ "Thấy mã QR thì đừng nhờ ai quét."
     - Có ba nút "Tạo tài khoản mới", "Dùng mã khôi phục", "Thử lại".
     - Bấm "Tạo tài khoản mới" thì thấy `getByLabel("Tên gọi")`.

- [ ] **Bước 4: Sửa test cũ sang chữ mới**

  Trong `flow.spec.ts`, thêm hai hàm phụ:

  ```ts
  const haveAccount = (page: Page, way: "Passkey" | "Mã khôi phục") =>
    page.getByRole("button", { name: "Tôi đã có tài khoản" }).click()
      .then(() => page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${way}`) }).click());
  ```

  Rồi đổi:
  - `signUp`: "Tạo tài khoản mới" → "Bắt đầu".
  - `keepCode`: "Tôi đã lưu mã" → "Đã cất".
  - Mọi chỗ bấm "Đăng nhập bằng passkey" trên màn chào → `haveAccount(page, "Passkey")`.
  - Chỗ bấm "Dùng mã khôi phục" trên màn chào (dòng 657, 676) → `haveAccount(page, "Mã khôi phục")`. Dòng 831 thuộc màn khóa, giữ nguyên.
  - Chỗ chờ màn chào hiện ra (`signOut`, dòng 669, 845) → nút "Tôi đã có tài khoản".
  - Dòng 765 "Tạo tài khoản mới" → "Bắt đầu".
  - "Mời người ấy" → `{ name: /^Tôi mời/ }`, "Tôi có mã mời" → `{ name: /^Tôi được mời/ }`.
  - Dòng 752 "Bật bằng passkey" → `{ name: "Bật", exact: true }`.
  - Dòng 89: clipboard phải bằng `` `Cài Seelennah để nhắn riêng với mình nhé 💛 ${baseURL}` ``.
  - Dòng 848: `alert` "không còn tài khoản" → `getByRole("dialog", { name: "Passkey này không còn tài khoản" })`.

  Trong `layout.spec.ts`:
  - danh sách nút → `["Bắt đầu", "Tôi đã có tài khoản"]`;
  - xóa test "trong Safari thì hướng dẫn cài app trước";
  - test 16px và test passkey: đi qua "Tôi đã có tài khoản" → "Mã khôi phục", và qua "Bắt đầu".

- [ ] **Bước 5: Dựng phần dùng chung**

  - Thêm icon `more` và `open`.
  - Tạo ba file CSS rỗng (mỗi file một dòng chú thích nói của phần nào), import trong `main.tsx` ngay sau `./styles.css`.
  - Tạo `Steps.tsx` trả `null`.
  - Chuyển khối cài app sang `Install.tsx`.

  Chạy `npm run typecheck && npm test`: phải qua (chưa đổi hành vi).

- [ ] **Bước 6: Chạy test tổng, phải thấy hỏng đúng chỗ**

  Chạy `npx playwright test e2e/onboarding.spec.ts e2e/onboarding-flow.spec.ts`.
  Đúng là mọi test trừ bố cục hỏng vì thiếu chữ mới. Lỗi phải là thiếu chữ, không phải lỗi build hay lỗi cấu hình.

- [ ] **Bước 7: Commit**

  ```bash
  git add -A e2e src/client playwright.config.ts package.json
  git commit -m "Test tổng cho lần đầu dùng app, và khung để ba phần làm song song"
  ```

---

Task 1, 2, 3 chạy song song, mỗi task trong một worktree tách từ commit của Task 0. Cổng e2e: Task 1 dùng `E2E_PORT=4174`, Task 2 dùng `4175`, Task 3 dùng `4176`. Mỗi worktree chạy `npm ci` trước.

Mỗi task chỉ chạy test của mình, cộng `npm test` và `npm run typecheck`. Test tổng chưa qua ở đây là bình thường.

### Task 1: Cài app (Zalo và Safari)

**Files:**
- Modify: `src/client/platform.ts`, `src/client/screens/Install.tsx`, `src/client/styles/install.css`
- Test: `test/unit/platform.test.ts`, `e2e/install.spec.ts` (WebKit)

**Interfaces:**
- Consumes: `Icon` gồm `more`, `open`, `share`, `add`, `copy`; `Orbs`.
- Produces:
  - `inAppOf(userAgent: string): { name: string; browser: boolean } | null`;
  - `safariMajor(userAgent: string): number | null`;
  - `safariLink(host: string): string`, trả `` `x-safari-https://${host}/` ``.

- [ ] **Bước 1: Test đơn vị trong `platform.test.ts`**

  `inAppOf` theo bảng sau (thứ tự dò: Messenger trước Facebook):

  | User agent chứa | Kết quả |
  |---|---|
  | `Zalo` | `{ name: "Zalo", browser: false }` |
  | `FBAN/MessengerForiOS` (có cả `FBAN`) | `{ name: "Messenger", browser: false }` |
  | `FBAN/FBIOS` | `{ name: "Facebook", browser: false }` |
  | `Instagram` | `{ name: "Instagram", browser: false }` |
  | ` Line/` | `{ name: "Line", browser: false }` |
  | `CriOS` | `{ name: "Chrome", browser: true }` |
  | `EdgiOS` | `{ name: "Edge", browser: true }` |
  | `FxiOS` | `{ name: "Firefox", browser: true }` |
  | Safari thuần | `null` |

  `safariMajor`: `Version/26.0` → 26, `Version/18.6` → 18, không có `Version/` → `null`.
  `safariLink("seelennah.app")` → `"x-safari-https://seelennah.app/"`.

- [ ] **Bước 2: Test e2e `install.spec.ts`**

  1. **"bấm Mở Safari mà vẫn ở lại trang: 2 giây sau tự chỉ cách khác"**
     - Dùng `page.clock.install()`, cùng một `addInitScript` chặn `click` lên `a[href^="x-safari"]` bằng `preventDefault` ở pha capture.
     - Bấm "Mở Safari", tua 2000 ms: thấy "Chép link", "Bấm ⋯ ở góc trên", "Chọn mở bằng trình duyệt".
  2. **"Chrome trên iPhone: bảo cài bằng Safari"** (`CriOS`): thấy chữ "Cài Seelennah bằng Safari nhé."
  3. **"Chép link chỉ chép địa chỉ app"**: vào `/?u=x`, sau "Không mở được?" bấm "Chép link". Clipboard đúng bằng `baseURL`, không có `?u`.
  4. **"app lạ trên iPhone: vẫn có lối thoát"** (user agent iPhone không có `Version/` và không khớp bảng): màn "Cài Seelennah" có dòng "Không thấy nút ⋯? Mở bằng Safari."

- [ ] **Bước 3: Chạy test, phải hỏng**

  Chạy `npx vitest run test/unit/platform.test.ts` và `E2E_PORT=4174 npx playwright test e2e/install.spec.ts e2e/onboarding.spec.ts`.

- [ ] **Bước 4: Viết code**

  `InstallScreen` đọc `navigator.userAgent`, rồi rẽ hai nhánh:

  **`OpenInSafari`** (khi `inAppOf` không null)
  - Hai vòng tròn, heading "Mở bằng Safari".
  - Dòng phụ: "{name} không cài app được." Nếu `browser` thì là "Cài Seelennah bằng Safari nhé."
  - Nút chính là `<a className="button">` có `href={safariLink(location.host)}`, chữ "Mở Safari" kèm icon `open`. Khi bấm, hẹn 2000 ms; hết giờ mà `document.visibilityState === "visible"` thì bật phần dự phòng.
  - Nút chữ "Không mở được?" bật phần dự phòng ngay.
  - Phần dự phòng gồm:
    - vòng tỏa và mũi tên nhún cố định ở góc trên phải;
    - hai bước có số "Bấm ⋯ ở góc trên" và "Chọn mở bằng trình duyệt";
    - nút phụ "Chép link" (`navigator.clipboard.writeText(location.origin)`), chép xong đổi thành "Đã chép".

  **`AddToHome`**
  - Heading "Cài Seelennah".
  - Có `safariMajor(ua) !== null && < 26` thì 2 bước, còn lại 3 bước. Dòng phụ "{3|2} chạm, khoảng 10 giây".
  - `<ol>` gồm các ô có số và icon:
    - 3 bước: `more` "Bấm ⋯ bên dưới", `share` "Chia sẻ", `add` "Thêm vào MH chính";
    - 2 bước: `share` "Bấm Chia sẻ bên dưới", `add` "Thêm vào MH chính".
  - Mũi tên nhún `position: fixed` sát đáy: bên phải nếu 3 bước, chính giữa nếu 2 bước.
  - User agent không có `Version/` thì thêm dòng nhỏ "Không thấy nút ⋯? Mở bằng Safari."

  Hiệu ứng (`@keyframes`) đặt trong `install.css`. Dùng `@media (prefers-reduced-motion: reduce)` để tắt nhún và tỏa.

- [ ] **Bước 5: Chạy lại, phải qua**

  Chạy `npx vitest run test/unit/platform.test.ts`, `E2E_PORT=4174 npx playwright test e2e/install.spec.ts`, rồi `npm test && npm run typecheck`. Test tổng ở mục 1, 2, 3 và phần bố cục cho `ZALO` và `SAFARI_26` cũng phải qua.

- [ ] **Bước 6: Commit**: `"Cài app: một nút mở Safari từ Zalo, mũi tên chỉ đúng nút trong Safari"`

### Task 2: Màn chào và bảng cứu

**Files:**
- Modify: `src/client/screens/Welcome.tsx` (màn `start` và `signup`; không đụng `InstallScreen`), `src/client/errors.ts`, `src/client/account.ts` (chỉ câu chữ ở dòng 120), `src/client/styles/welcome.css`
- Test: `test/unit/client.test.ts`, `e2e/welcome.spec.ts` (Chromium nên tên file phải có `flow`: đặt là `e2e/welcome-flow.spec.ts`)

**Interfaces:**
- Consumes: `Sheet` (`title`, `onClose`, `children`); `Steps({ at: 1 })` (đang trả `null`, Task 3 làm thật); `signIn`, `signUp`, `suggestAccount`, `recover`, `replacePasskey` trong `account.ts`.
- Produces: `rescueOf(error: unknown): "missing" | "gone" | null` trong `errors.ts`. Xóa `signInError`.

- [ ] **Bước 1: Test đơn vị trong `client.test.ts`**

  - Thay hai test `signInError` bằng bảng của `rescueOf`:

    | Lỗi | Kết quả |
    |---|---|
    | `NotAllowedError` | `"missing"` |
    | `AbortError` | `"missing"` |
    | `ApiError(400, "invalid")` | `"gone"` |
    | `TypeError` | `null` |
    | `ApiError(429, "slow_down")` | `null` |

  - Dòng `"đã đổi thành câu chữ"` trong bảng `isPasskeyError` thì xóa.
  - Câu lỗi của `suggestAccount` không còn chứa "Đăng nhập bằng passkey" mà chứa "Tôi đã có tài khoản". Thêm assert này vào `suggest-account.test.ts`, ở test đang kiểm `UserError`.

- [ ] **Bước 2: Test e2e `welcome-flow.spec.ts`**

  1. **"đang mở bảng Đã có tài khoản mà hỏng: chỉ còn bảng cứu"**
     - `faceId(false)`, bấm "Tôi đã có tài khoản" rồi "Passkey".
     - `getByRole("dialog")` đếm được đúng 1, tên là "Máy này chưa có passkey".
  2. **"Thử lại gọi lại passkey"**
     - Vẫn giữ `faceId(false)`, đứng trong bảng cứu, bấm "Thử lại".
     - `asked` tăng thêm 1, và bảng cứu "Máy này chưa có passkey" hiện lại, vẫn chỉ có 1 `dialog`.
  3. **"Dùng mã khôi phục trong bảng cứu dẫn tới ô nhập mã"**: thấy `getByLabel("Mã khôi phục")`.
  4. **"bị đăng xuất: một dòng, giải thích nằm sau Không phải bạn?"**
     - Đăng ký, xóa cookie phiên, tải lại trang.
     - Thấy "Bạn đã bị đăng xuất." Không thấy "30 ngày" cho tới khi bấm "Không phải bạn?".
  5. **"màn Tên: một dòng phụ, không nhắc lại đường đăng nhập"**
     - Thấy "Bạn tên gì?", "Người ấy sẽ thấy tên này.", "Không cần mật khẩu.".
     - Không có "Đã có tài khoản? Quay lại".

- [ ] **Bước 3: Chạy test, phải hỏng**

  Chạy `npx vitest run test/unit/client.test.ts test/unit/suggest-account.test.ts` và `E2E_PORT=4175 npx playwright test e2e/welcome-flow.spec.ts`.

- [ ] **Bước 4: Viết code**

  **Màn chào (`start`)**
  - `Intro` giữ nguyên.
  - Nút chính "Bắt đầu" dẫn tới `setStep("signup")`.
  - Nút `plain` "Tôi đã có tài khoản" mở `Sheet` tên "Đã có tài khoản", gồm hai nút dạng thẻ:
    - **Passkey**, dòng phụ "Máy dùng chung iCloud với máy cũ";
    - **Mã khôi phục**, dòng phụ "Mất máy cũ, hoặc khác iCloud".
  - Bấm Passkey: đóng bảng, chạy `signIn()`. Nếu `rescueOf(e)` khác `null` thì mở bảng cứu, không đẩy lỗi vào `run`. Các lỗi khác vẫn để `run` hiện như cũ.

  **Bảng cứu**
  - `Sheet` có title "Máy này chưa có passkey" (khi `"gone"` là "Passkey này không còn tài khoản").
  - Dòng phụ "Thấy mã QR thì đừng nhờ ai quét."
  - `<PasskeyHelp error={cause} />` khi lỗi là lỗi passkey.
  - Ba nút: "Tạo tài khoản mới" (sang `signup`), "Dùng mã khôi phục" (sang `recover`), "Thử lại" (đóng bảng rồi gọi lại `signIn`).

  **Khi `hasVault`**
  - Hiện `<p><b>Bạn đã bị đăng xuất.</b></p>` cùng `<details><summary>Không phải bạn?</summary>…</details>`.
  - Trong `details` là hai câu giải thích cũ.

  **Màn Tên (`signup`)**
  - Header có nút quay lại, `<Steps at={1} />`, heading "Bạn tên gì?", dòng phụ "Người ấy sẽ thấy tên này.".
  - Ô "Tên gọi" giữ nguyên thuộc tính.
  - Giữ cảnh báo `hasVault` và `<PasskeyHelp>`.
  - Nút "Tạo bằng passkey", dưới nút là dòng "Không cần mật khẩu. Xác nhận bằng Face ID." (iOS) hoặc "Không cần mật khẩu. Xác nhận bằng khuôn mặt, vân tay hoặc mã PIN." (hệ khác).
  - Bỏ dòng "Đã có tài khoản? Quay lại để đăng nhập."

  **Câu lỗi trong `account.ts:120`**: "Chưa vào được bằng passkey này. Quay lại, bấm “Tôi đã có tài khoản”, hoặc cứ tạo tài khoản mới."

- [ ] **Bước 5: Chạy lại, phải qua**

  Test của task, cộng `npm test && npm run typecheck`. Test tổng ở mục 4 (WebKit) và mục 2 (Chromium) phải qua.

- [ ] **Bước 6: Commit**: `"Màn chào: người mới bấm Bắt đầu, đăng nhập hỏng thì có nút để đi tiếp"`

### Task 3: Ba bước, Home và tin mời

**Files:**
- Modify: `src/client/App.tsx` (thêm cờ `fresh`), `src/client/Steps.tsx`, `src/client/screens/RecoveryCode.tsx`, `src/client/FaceId.tsx`, `src/client/PasskeyHelp.tsx`, `src/client/screens/Home.tsx`, `src/client/screens/Pair.tsx` (chỉ câu "Người ấy chọn…"), `src/client/share.ts`, `src/client/styles/setup.css`
- Test: `test/unit/share.test.ts` (mới), `e2e/setup-flow.spec.ts` (Chromium)

**Interfaces:**
- Consumes: `Steps` đang trả `null` (task này làm thật); `Welcome` đã đặt `<Steps at={1} />` (Task 2).
- Produces:
  - `Steps({ at })` vẽ `<ol className="progress" aria-label={`Bước ${at}/3`}>` gồm 3 `li`; `li` thứ i có class `on` khi i ≤ `at`.
  - `RecoveryCodeScreen({ code, onConfirmed, fresh = false })`.
  - `FaceIdScreen({ userId, onDone, fresh = false })`.
  - Trong `App.tsx`, `View` có `{ at: "code"; …; fresh?: boolean }` và `{ at: "faceId"; …; fresh?: boolean }`. Chỉ `onSignedUp` đặt `fresh: true`; `onConfirmed` chuyển `fresh` sang màn `faceId`.
  - `INVITE_TEXT = "Cài Seelennah để nhắn riêng với mình nhé 💛"` được export từ `share.ts`.

- [ ] **Bước 1: Test đơn vị `share.test.ts`**

  Giả `location.origin = "https://seelennah.app"`.
  - **Có `navigator.share`:** được gọi với đúng `{ title: "Seelennah", text: INVITE_TEXT, url: "https://seelennah.app" }`, và hàm trả `false`.
  - **Không có `navigator.share`:** clipboard nhận `"Cài Seelennah để nhắn riêng với mình nhé 💛 https://seelennah.app"`, hàm trả `true`.
  - **Người dùng tự đóng bảng (`AbortError`):** không ném lỗi.

- [ ] **Bước 2: Test e2e `setup-flow.spec.ts`**

  1. **"tạo lại mã từ Cài đặt: không có thanh tiến độ"**
     - Đăng ký, vào Cài đặt → "Tạo mã khôi phục mới" → "Tạo mã mới".
     - Thấy "Cất mã này", và `getByLabel(/^Bước/)` đếm được 0.
  2. **"Cài đặt → Đọc tin ở máy mới: không có thanh tiến độ, nút là Bật"**.
  3. **"máy chưa bật passkey: chỉ đường bằng chuỗi nút"**
     - iOS, giả `isUserVerifyingPlatformAuthenticatorAvailable → false`, đứng ở màn Tên.
     - Thấy theo thứ tự "Cài đặt", "Tên bạn", "iCloud", "Mật khẩu", "Đồng bộ hóa iPhone này", "Xong thì quay lại đây."
  4. **"Home lần đầu: học tiếng Đức chỉ là dòng nhỏ"**
     - Nút "Học tiếng Đức" có class `link`.
     - Thấy chữ "Ghép với người ấy" và "Nên ghép khi ở cạnh nhau hoặc đang gọi điện."
  5. **"người mời thấy đúng tên thẻ người kia phải bấm"**: bấm "Tôi mời" → "Tạo mã mời", thấy "Người ấy chọn Tôi được mời rồi quét."

- [ ] **Bước 3: Chạy test, phải hỏng**

  Chạy `npx vitest run test/unit/share.test.ts` và `E2E_PORT=4176 npx playwright test e2e/setup-flow.spec.ts`.

- [ ] **Bước 4: Viết code**

  **`RecoveryCode.tsx`**
  - Title "Cất mã này", `{fresh && <Steps at={2} />}`, dòng phụ "Mất máy, chỉ mã này mở lại được tin nhắn."
  - Lưới `.code` 3×3 giữ nguyên.
  - Một câu cảnh báo "Ai có mã là đọc được hết. Đừng gửi ai."
  - Nút "Sao chép" (chép xong thành "Đã sao chép") và nút "Đã cất".

  **`FaceId.tsx`**
  - Title "Đổi máy, vẫn đọc được tin", `{fresh && <Steps at={3} />}`, hai vòng tròn.
  - Dòng phụ "Passkey trên iCloud sẽ mở được tin nhắn ở máy mới." (máy khác iOS: "Passkey sẽ mở được tin nhắn ở máy mới.").
  - Cảnh báo "Nhớ bật xác thực hai yếu tố cho iCloud." (máy khác iOS: "Nhớ bật xác thực hai yếu tố cho tài khoản giữ passkey.").
  - Nút "Bật" và nút "Để sau".

  **`PasskeyHelp.tsx`**
  - `GUIDES` đổi thành `{ name, path: string[], toggle?: string, note?: string }`:

    | Hệ | `path` | `toggle` | `note` |
    |---|---|---|---|
    | ios | Cài đặt, Tên bạn, iCloud, Mật khẩu | Đồng bộ hóa iPhone này | "iOS 17: Mật khẩu và Chuỗi khóa." |
    | mac | Cài đặt hệ thống, Tên bạn, iCloud, Mật khẩu | Đồng bộ hóa máy Mac này | |
    | android | Cài đặt, Bảo mật, Khóa màn hình | | "Đăng nhập tài khoản Google trên máy." |
    | windows | Cài đặt, Tài khoản, Tùy chọn đăng nhập | Windows Hello | |
    | other | (rỗng) | | "Bật khóa màn hình và trình quản lý mật khẩu." |

  - Vẽ `path` thành các chip nối bằng "›". `toggle` là một chip kèm hình công tắc vẽ bằng CSS.
  - Summary là "Bật passkey trước đã", cuối thẻ là "Xong thì quay lại đây."

  **`Home.tsx`** (khi `!me.room`)
  - Hai vòng tròn, dòng phụ "Ghép với người ấy".
  - Hai thẻ `button.pair-card`:
    - **Tôi mời**, dòng phụ "Tạo mã cho người ấy quét", gọi `pairUp("invite")`, icon `heart` trên nền warm;
    - **Tôi được mời**, dòng phụ "Quét mã trên máy người ấy", gọi `pairUp("join")`, icon `scan` trên nền cool.
  - Dòng gợi ý đặt dưới hai thẻ.
  - "Học tiếng Đức" thành `button.link` ở cuối màn khi chưa có cặp.
  - Thẻ "Cặp đã hủy" giữ nguyên.

  **`Pair.tsx`**: "Người ấy chọn <b>Tôi được mời</b> rồi quét."

  **`share.ts`**: thêm `text: INVITE_TEXT`. Bản dự phòng chép `` `${INVITE_TEXT} ${url}` ``.

- [ ] **Bước 5: Chạy lại, phải qua**

  Test của task, cộng `npm test && npm run typecheck`.

- [ ] **Bước 6: Commit**: `"Ba bước có thanh tiến độ, Home chia vai Tôi mời và Tôi được mời"`

---

### Task 4: Gộp, test tổng qua, review cả luồng (tuần tự, sau cùng)

**Files:**
- Create: `docs/learning/04-lan-dau-dung-app.md`
- Modify: `docs/superpowers/specs/2026-12-11-onboarding-design.md` (trạng thái)

- [ ] **Bước 1:** Gộp ba nhánh vào `feat/onboarding` theo thứ tự 1, 2, 3. Nếu xung đột thì chỉ có thể ở file của Task 0. Sửa xung đột thì giữ phần của cả hai bên.
- [ ] **Bước 2:** Chạy `npx playwright test e2e/onboarding.spec.ts e2e/onboarding-flow.spec.ts`: mọi test phải qua.
- [ ] **Bước 3:** Chạy `npm test && npm run typecheck && npm run e2e`: tất cả phải qua, kể cả `csp.spec.ts`.
- [ ] **Bước 4:** Review cả luồng, đi theo hành trình Zalo → Safari → Bắt đầu → 3 bước → Home, và đối chiếu từng chữ với spec. Mở `npm run dev` ở 375 và 440 px, cả nền sáng lẫn tối, để nhìn tận mắt.
- [ ] **Bước 5:** Viết `docs/learning/04-lan-dau-dung-app.md`, gồm ba ý:
  - vì sao user agent chỉ dùng để chỉ đường mà không dùng để chặn;
  - vì sao địa chỉ của nút "Mở Safari" không được lấy từ URL (giống lỗi chuyển hướng mở, open redirect);
  - vì sao "Thử lại" vẫn có thể hiện QR mà vẫn giữ.
- [ ] **Bước 6:** Commit, push, mở PR. Mô tả PR có danh sách "Thử trên iPhone thật" chép từ spec.
