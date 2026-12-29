# Theme và Momo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm bốn theme có mèo Momo (PR 1), rồi cho Momo cổ vũ và kêu meow khi học (PR 2).

**Architecture:** Theme là thuộc tính `data-theme` trên `<html>`, chỉ đổi biến CSS. `public/theme.js` đặt thuộc tính trước lần vẽ đầu tiên, `src/client/theme.ts` lo phần còn lại. Momo là một ảnh WebP duy nhất, một component, chuyển động bằng CSS. Quyết định "lúc này Momo làm gì, có meow không" là một hàm thuần để test được.

**Tech Stack:** React 19, CSS `light-dark()`, Web Audio, Vitest, Playwright. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-29-hoc-bai-ban-design.md` (mục 6, 7, 8, 10)

## Global Constraints

- Không nới CSP: không script nội tuyến, không `dangerouslySetInnerHTML`, không gọi ra ngoài.
- Không đổi server, `src/crypto`, `docs/protocol.md`, lịch ôn hay tiến độ.
- Tương phản chữ tối thiểu 4,5:1 ở mọi theme, sáng và tối. der, die, das giữ nguyên màu.
- Theme Mặc định trông và kêu y như hiện nay.
- Momo **không có trong DOM** khi đang hỏi. Meow không chồng lên giọng đọc.
- Chữ tiếng Việt, ngắn. Vừa 375–440 px. Nút tối thiểu 44 px.
- `src/client/momo.webp` chỉ được commit sau khi chủ dự án cho đăng.
- e2e mới đặt tên `*-flow.spec.ts` để chạy bằng Chromium. Chạy với `E2E_PORT` riêng.

## Review Focus

1. Giá trị `theme` lạ trong `localStorage` (bản cũ, gõ tay): về Mặc định, không lỗi. → Task 1
2. Đổi iPhone sang tối lúc app đang mở: màu và thanh trạng thái đổi theo. → Task 1
3. Hình Momo tải hỏng: không hiện ô ảnh vỡ, học vẫn bình thường. → Task 3
4. Bấm Tiếp hoặc rời bài trong lúc meow: giọng đọc của thẻ cũ không bật lên ở thẻ mới. → Task 5
5. Từ dài trên iPhone 375×667: Momo không che chữ hay nút. → Task 5

## File Structure

| File | Việc |
|---|---|
| `src/client/theme.ts` (mới) | Danh sách theme, đọc, chọn, hook |
| `src/client/styles/themes.css` (mới) | Biến màu của bốn theme |
| `public/theme.js` (mới) | Đặt `data-theme` trước lần vẽ đầu |
| `src/client/screens/SettingsTheme.tsx` (mới) | Bảng chọn giao diện |
| `src/client/Momo.tsx`, `styles/momo.css` (mới) | Component và chuyển động |
| `src/client/cheer.ts` (mới) | Hàm thuần: Momo làm gì, có meow không |
| Sửa | `index.html`, `main.tsx`, `styles.css`, `Icon.tsx`, `Settings.tsx`, `Study.tsx`, `StudySession.tsx`, `sounds.ts`, `README.md` |

---

# PR 1: theme và Momo ở màn ngoài

### Task 1: Bốn theme

**Files:**
- Create: `src/client/theme.ts`, `src/client/styles/themes.css`, `public/theme.js`
- Modify: `index.html`, `src/client/main.tsx`, `src/client/styles.css` (`:root`, `.flame__warm`, `.flame__cool`, `.hero__days`)
- Test: `test/unit/theme.test.ts`

**Interfaces — Produces:**

```ts
export type ThemeId = "macdinh" | "dau" | "matcha" | "oaihuong" | "latte";
export const THEMES: readonly { id: ThemeId; name: string; top: readonly [light: string, dark: string] }[];
export function savedTheme(): ThemeId;          // giá trị lạ → "macdinh"
export function chooseTheme(id: ThemeId): void; // lưu khóa "theme", áp dụng, báo cho hook
export function applyTheme(id: ThemeId): void;  // data-theme và hai thẻ meta theme-color
export function useTheme(): ThemeId;
export const hasMomo = (id: ThemeId): boolean => id !== "macdinh";
```

- [ ] **Step 1: Viết test hỏng.** Đọc `themes.css` bằng `readFileSync`, tách `--tên: light-dark(a, b)` hoặc `--tên: a`.

```ts
const PAIRS = [
  ...["text", "muted"].flatMap((ink) => ["bg", "top", "surface", "soft"].map((on) => [ink, on])),
  ["on-accent", "accent"], ["ink", "warm"], ["ink", "cool"],
  ...["danger", "der", "die", "das"].flatMap((ink) => ["surface", "bg", "soft"].map((on) => [ink, on])),
]; // danger, der, die, das lấy từ :root của styles.css
test.each(THEMED)("theme %s: chữ nào cũng đọc được", (id) => {
  for (const mode of [0, 1]) for (const [ink, on] of PAIRS)
    expect(contrast(color(id, ink, mode), color(id, on, mode)), `${id} ${ink}/${on} ${mode}`).toBeGreaterThanOrEqual(4.5);
});
test("không theme nào đổi màu der, die, das", () => { expect(css).not.toMatch(/--(der|die|das)\s*:/); });
test("màu thanh trạng thái trong THEMES khớp --top trong CSS", …);   // cả năm theme
test("theme.js biết đúng các theme có trong THEMES", …);             // so danh sách mã, trừ "macdinh"
test("giá trị lạ trong máy thì về mặc định", () => {
  for (const bad of [null, "", "xyz", "__proto__", "constructor"]) { store(bad); expect(savedTheme()).toBe("macdinh"); }
});
```

- [ ] **Step 2:** `npx vitest run --project unit test/unit/theme.test.ts`. Expected: FAIL, thiếu `theme.ts`.
- [ ] **Step 3: Viết `themes.css`** với màu ở bảng mục 7 của spec, selector `[data-theme="dau"]` (không kèm `:root`, để ô màu mẫu trong Cài đặt dùng được). `--ink` và `--on-accent` theo quy tắc dưới bảng. `--line`: Dâu `#eed5db`/`#4a2e37`, Matcha `#dbe4cb`/`#32422b`, Oải hương `#e2d9f2`/`#372e57`, Latte `#e8d9c7`/`#43342a`. Mỗi theme thêm:

```css
--flame-warm: var(--warm); --flame-cool: var(--cool);
--days-warm: light-dark(var(--accent), var(--warm)); --days-cool: light-dark(var(--accent), var(--cool));
```

- [ ] **Step 4: Sửa `styles.css`.** Đổi `:root` thành `:root, [data-theme="macdinh"]`. Thêm bốn biến trên với đúng giá trị đang viết cứng, rồi cho `.flame__warm`, `.flame__cool`, `.hero__days` dùng biến. Màu xám lúc Bé Lửa ngủ hoặc sợ giữ nguyên.
- [ ] **Step 5: Viết `theme.ts` và `public/theme.js`.** `theme.js` chỉ đọc `localStorage`, so với danh sách mã, đặt `dataset.theme`. `index.html` gọi `<script src="/theme.js"></script>` trong `<head>`, trước CSS; không `defer`, để chặn lần vẽ đầu. `main.tsx` import `themes.css` ngay sau `styles.css` và gọi `applyTheme(savedTheme())` trước `createRoot`. Hai thẻ meta giữ `media`, chỉ đổi `content`, nên iPhone tự chọn khi đổi sáng tối.
- [ ] **Step 6:** Chạy lại lệnh ở Step 2, rồi `npm run typecheck`. Expected: PASS.
- [ ] **Step 7: Commit** `Theme: bốn bộ màu, đặt trước lần vẽ đầu nên không nháy`.

### Task 2: Chọn giao diện trong Cài đặt

**Files:**
- Create: `src/client/screens/SettingsTheme.tsx`, `e2e/theme-flow.spec.ts`
- Modify: `src/client/screens/Settings.tsx` (nhóm mang tên người dùng, sau "Tên gọi"), `src/client/Icon.tsx` (thêm `theme`: nét hình giọt màu), `styles/themes.css`

**Interfaces:**
- Consumes: `THEMES`, `chooseTheme`, `useTheme`.
- Produces: `export function ThemeSheet({ onClose }: { onClose: () => void }): JSX.Element`

- [ ] **Step 1: Viết e2e hỏng.** Dùng `newPhone`, `keepCode` từ `phone.ts`, dải địa chỉ `ipBase` chưa file nào dùng.

```ts
test("đổi giao diện: đổi ngay, mở lại vẫn còn, không nháy màu cũ", …)
// Cài đặt → "Giao diện" → radio "Matcha" → html[data-theme=matcha], nền body là rgb(245, 247, 238)
// Tải lại; addInitScript ghi dataset.theme ở requestAnimationFrame đầu tiên → "matcha"
test("đang mở app mà máy chuyển sang tối thì màu theo", …)   // emulateMedia dark → nền rgb(17, 23, 15)
test("bảng chọn vừa ba cỡ iPhone, sáng và tối", …)           // layout(page, testInfo, "giao-dien", scheme)
```

- [ ] **Step 2:** `E2E_PORT=4191 npx playwright test --project chromium theme-flow`. Expected: FAIL, chưa có nút "Giao diện".
- [ ] **Step 3: Viết `ThemeSheet`** bằng `Sheet` có sẵn: tiêu đề "Giao diện", `role="radiogroup"`, năm dòng `role="radio"` có `aria-checked`, tên theme và ô mẫu `data-theme={id}` gồm nền cùng hai chấm `--warm`, `--cool`. Chạm là đổi ngay, bảng vẫn mở. Mũi tên lên xuống chuyển lựa chọn.
- [ ] **Step 4: Thêm dòng "Giao diện"** trong Cài đặt, bên phải là tên theme đang dùng (`.row__state`).
- [ ] **Step 5:** Chạy lại Step 2. Expected: PASS. Mở ảnh trong `test-results`, xem từng theme sáng và tối.
- [ ] **Step 6: Commit** `Cài đặt: chọn giao diện`.

### Task 3: Momo ở màn Học và Cài đặt

**Files:**
- Create: `src/client/Momo.tsx`, `src/client/styles/momo.css`, `src/client/momo.webp` (đã cắt sẵn), `docs/learning/34-hinh-dep-cung-la-du-lieu.md`
- Modify: `src/client/main.tsx`, `theme.ts`, `screens/Study.tsx` (`Fire`), `screens/SettingsTheme.tsx`, `README.md`
- Test: `test/unit/momo.test.ts`, `e2e/momo-flow.spec.ts`

**Interfaces:**
- Consumes: `useTheme`, `hasMomo`.
- Produces:

```ts
export type MomoMood = "idle" | "nod" | "cheer" | "tilt";
export function Momo(props: { mood?: MomoMood; size: "hero" | "peek" | "inline" }): JSX.Element | null; // null: theme Mặc định, hoặc hình hỏng
export function preloadMomo(): void; // tải một lần, giữ tham chiếu ảnh
```

- [ ] **Step 1: Viết test hỏng.**

```ts
// unit
test("hình Momo dưới 200 KB", …);                       // statSync
test("theme Mặc định không vẽ Momo và không tải hình", …); // renderToStaticMarkup === ""
// e2e
test("theme Dâu tây: Momo ngồi cạnh Bé Lửa ở màn Học", …);  // đúng 1 ảnh .momo, alt=""
test("theme Mặc định: không có Momo, không lượt tải nào", …);
test("hình hỏng: không có ô ảnh vỡ, vẫn học được", …);      // page.route("**/momo*.webp", abort) → 0 .momo, nút "Học 10 từ hôm nay" bấm được
test("màn Học vừa ba cỡ iPhone", …);                        // layout(…, "hoc-momo", scheme)
```

- [ ] **Step 2:** Chạy hai file test. Expected: FAIL, thiếu `Momo.tsx`.
- [ ] **Step 3: Viết `Momo.tsx` và `momo.css`.** Ảnh `alt=""`, `draggable={false}`, `onError` thì trả `null`. Cỡ: `hero` cao `calc(var(--f) * 7.2)`, `peek` 96 px, `inline` 52 px. `idle`: thở `scaleY(1.015)` trong 3 giây, gốc ở đáy. `nod`: nhún một lần 0,5 giây. `cheer`: nhảy hai lần 0,9 giây kèm ba tim bằng CSS. `tilt`: nghiêng 6 độ rồi giữ. Luật `prefers-reduced-motion` sẵn có đã dừng tất cả; `tilt` lúc đó đứng thẳng.
- [ ] **Step 4: Gắn vào app.** `preloadMomo()` gọi trong `main.tsx` khi `hasMomo(savedTheme())`, và trong `chooseTheme`. Trong `Fire`: Momo bên trái, Bé Lửa bên phải, canh đáy; màn kết thúc cũng vậy. Trong `ThemeSheet`: Momo `hero` ở đầu bảng khi theme có Momo.
- [ ] **Step 5: README** thêm vào mục Công nghệ: "Hình mèo Momo không thuộc giấy phép AGPL. Muốn dùng lại thì phải hỏi." Viết bài học 34: vì sao tải hình lúc mở app thay vì lúc trả lời.
- [ ] **Step 6:** Chạy lại Step 2 và `npm test`. Expected: PASS.
- [ ] **Step 7: Hỏi chủ dự án về quyền đăng hình nếu chưa có câu trả lời, rồi commit** `Momo ngồi ở màn Học và bảng Giao diện`.
- [ ] **Step 8: Cổng PR 1.** Chạy song song `npm run typecheck`, `npm test`; sau đó `E2E_PORT=4191 npm run e2e`, rồi `npm run iphone`. Xem ảnh. Mở PR, không merge.

---

# PR 2: Momo cổ vũ và meow

### Task 4: Tiếng meow

**Files:**
- Modify: `src/client/sounds.ts`
- Test: `test/unit/sounds.test.ts`

**Interfaces — Produces:**
- `Note` có thêm `glide: number` (giây trượt từ `hz * bend` tới `hz`; mặc định 0.045 như hiện nay).
- `Sound` có thêm `"meow"` (tham số thứ hai chọn một trong ba biến thể, chia lấy dư) và `"meowLong"`.
- `play(sound: Sound, combo?: number, after?: number): void`, `after` là số giây chờ.
- `export const MEOW_MS = 550;`

- [ ] **Step 1: Viết test hỏng.**

```ts
test("meow: lên rồi xuống, dứt trước khi giọng đọc bắt đầu", () => {
  for (const i of [0, 1, 2]) {
    const [up, down] = notes("meow", i);
    expect(up!.bend).toBeLessThan(1);      // trượt lên
    expect(down!.bend).toBeGreaterThan(1); // trượt xuống
    expect(end(notes("meow", i)) * 1000).toBeLessThanOrEqual(MEOW_MS);
  }
});
test("ba tiếng meow khác nhau, hết vòng thì lặp lại", () => {
  expect(new Set([0, 1, 2].map((i) => JSON.stringify(notes("meow", i)))).size).toBe(3);
  expect(notes("meow", 3)).toEqual(notes("meow", 0));
});
test("tiếng cũ không đổi", () => { for (const n of notes("right")) expect(n.glide).toBe(0.045); });
```

- [ ] **Step 2:** `npx vitest run --project unit test/unit/sounds.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết.** Biến thể 0: nốt lên 980 Hz (`bend` 0,62, `glide` 0,12, `decay` 0,2), nốt xuống 560 Hz ở 0,13 giây (`bend` 1,75, `glide` 0,28, `decay` 0,4). Biến thể 1 cao hơn 12%, biến thể 2 thấp hơn 12%. `meowLong` như biến thể 0, nốt xuống kéo dài 0,8 giây.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Cho chủ dự án nghe thử** trên máy thật. Không giống mèo thì thay bằng bản thu CC0 và ghi nguồn trong README; tên hàm giữ nguyên.
- [ ] **Step 6: Commit** `Âm thanh: ba tiếng meow`.

### Task 5: Momo phản hồi trong bài

**Files:**
- Create: `src/client/cheer.ts`
- Modify: `src/client/screens/StudySession.tsx` (`check`, `flip`, `showCard`, chỗ vẽ thẻ), `screens/Study.tsx` (`Fire` khi `party`), `styles/momo.css`
- Test: `test/unit/cheer.test.ts`, `e2e/momo-flow.spec.ts`

**Interfaces:**
- Consumes: `Momo`, `hasMomo`, `useTheme`, `play("meow", n)`, `MEOW_MS`.
- Produces: `export function cheer(correct: boolean, streak: number, momo: boolean): { mood: MomoMood | null; meow: boolean }`. `streak` tính cả câu vừa đúng.

- [ ] **Step 1: Viết test hỏng.**

```ts
test("đúng thì gật, cứ 3 câu liền thì nhảy và meow, sai thì nghiêng đầu", () => {
  expect(cheer(true, 1, true)).toEqual({ mood: "nod", meow: false });
  expect(cheer(true, 3, true)).toEqual({ mood: "cheer", meow: true });
  expect(cheer(true, 4, true)).toEqual({ mood: "nod", meow: false });
  expect(cheer(true, 6, true)).toEqual({ mood: "cheer", meow: true });
  expect(cheer(false, 0, true)).toEqual({ mood: "tilt", meow: false });
});
test("theme Mặc định: không gì đổi", () => { for (const n of [0, 1, 3]) expect(cheer(n > 0, n, false)).toEqual({ mood: null, meow: false }); });
```

```ts
// e2e: học một bài thật, theme Dâu tây
test("đang hỏi thì không có Momo, trả lời xong mới có", …);
test("cả bài học không tải thêm hình Momo nào", …);          // đếm request momo*.webp từ lúc bấm Học: 0
test("rời thẻ lúc đang meow: thẻ mới không đọc từ của thẻ cũ", …); // giả Audio.play để ghi lại lượt đọc; bấm Dừng học trong 550 ms → không có lượt đọc nào sau đó
test("375×667, từ dài nhất bộ thẻ: Momo không đè chữ hay nút", …);  // boundingBox không giao nhau
```

- [ ] **Step 2:** Chạy cả hai. Expected: FAIL.
- [ ] **Step 3: Viết `cheer.ts`, rồi gắn vào `StudySession`.** Trong `check` và `flip(correct !== null)`: gọi `cheer`. Có meow thì phát `meow` thay cho `right`, và `say` chờ `MEOW_MS`; thẻ tự sang sau `RIGHT_MS + MEOW_MS`. Bộ hẹn giờ của `say` là một ref riêng, xóa trong `showCard` và khi gỡ component.
- [ ] **Step 4: Vẽ.** Bài kiểm tra trả lời đúng: `peek` ló lên giữa đáy thẻ, `pointer-events: none`, thẻ chừa 96 px bên dưới. Sai, hoặc lật thẻ đã chọn mạo từ: `inline` cạnh dòng "Nhớ lại nè" / "Đúng rồi ✓". Bàn phím đang mở (`.keyboard`): ẩn `peek`.
- [ ] **Step 5: Màn kết thúc.** `play("done")` như cũ, thêm `play("meowLong", 0, 1.2)` khi theme có Momo; Momo `hero` với `cheer`.
- [ ] **Step 6:** Chạy lại Step 2, thêm `--repeat-each=4` cho e2e vì bài học có yếu tố ngẫu nhiên. Expected: PASS cả bốn lượt.
- [ ] **Step 7: Commit** `Học: Momo cổ vũ khi đúng, động viên khi sai`.
- [ ] **Step 8: Cổng PR 2.** Như Task 3 Step 8. Trên iPhone thật nhờ chủ dự án nghe: meow rồi mới tới giọng đọc, gạt nút im lặng thì meow im.
