# Chat, PR 1: dọn vị trí nút. Kế hoạch kỹ thuật

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** nút trong chat nằm ở chỗ quen thuộc, và không chạm nhầm nào gửi đi thứ không rút lại được.

**Architecture:** `Room` giữ lời nhớ 4 giây trước khi mã hóa và gửi, vì mọi tin đều đi qua `Room` nên thứ tự luôn đúng. Ô soạn chỉ còn "+" và Gửi; ba việc còn lại nằm trong bảng "+". Header thành một hàng, canh trái.

**Tech Stack:** React 19, CSS thuần, Vitest, Playwright, XCUITest. Không thêm thư viện.

**Spec:** [2026-12-26-chat-bo-cuc-sticker-design.md](../specs/2026-12-26-chat-bo-cuc-sticker-design.md), phần PR 1.

## Global Constraints

- Mọi luật ở `CLAUDE.md`. Không đổi giao thức, server hay CSP.
- Giữ lời nhớ đúng **4 giây**. Hoàn tác thì không khung nào rời máy.
- Vừa 375 đến 440 px. Vùng chạm từ 44 pt.
- Chữ trong app ngắn gọn, tiếng Việt.

## Review Focus

- Bấm Lời nhớ rồi khóa máy ngay: `Room` đang ngắt kết nối lúc app ẩn, nên tin phải đi trước khi ngắt (Task 1).
- Bấm Hoàn tác đúng lúc hết giờ, hoặc bấm hai lần: tin đi nhiều nhất một lần (Task 1).
- Người ấy gửi emoji kèm hàng nghìn dấu chồng, 60 emoji, "™", "123": không được phóng to (Task 2).
- Tên 40 ký tự, đang mất mạng, ở 375 px: không tràn, không đè nút (Task 3).
- Máy mới chưa chọn câu nhớ nào: "Lời nhớ" mở bảng chọn, không gửi câu tùy tiện (Task 3).

## Task 1: `Room` giữ tin và rút lại được

**Files:** `src/client/room.ts`, `test/unit/room.test.ts`

**Interfaces, Produces:**
- `export const HOLD_MS = 4_000`
- `Snapshot.held: string | null`: chữ của tin đang giữ.
- `Room.hold(text: string, extra?: Extra): void`, `Room.undoHeld(): void`

- [ ] **Step 1: viết test hỏng**
  - `tấn công: rút lại trong 4 giây thì không khung nào rời máy`: `hold`, 3.999 ms, `undoHeld`, thêm 60 giây → `ws.count("msg") === 0`, `held === null`, không có tin trong `messages`, outbox không bị ghi.
  - `hết 4 giây thì gửi đúng một lần; rút lại sau đó không còn tác dụng`.
  - `gửi tin khác lúc đang giữ: lời nhớ đi trước`: `hold("nhớ")`, `sendText("chữ")` → `messages` có `n` 1 là lời nhớ, 2 là tin chữ.
  - `ẩn app lúc đang giữ: gửi xong mới ngắt`: ẩn → `ws.count("msg") === 1`, `readyState === 1`; server `ack` → `readyState === 3`.
  - `ẩn app mà server im: 2 giây sau vẫn ngắt`, và `quay lại trong lúc chờ thì không bị ngắt`.
  - `trong lúc chờ ngắt, tin tới không được xác nhận`: không có khung `got`.
- [ ] **Step 2:** `npx vitest run --project unit test/unit/room.test.ts` → đỏ, "hold is not a function".
- [ ] **Step 3: viết code**
  - Hẹn giờ 4 giây gọi `releaseHeld()`: đặt `held` về null **trước** rồi mới `sendText`, nên không gửi hai lần.
  - `sendText` do người dùng gọi (`resend`) thì `releaseHeld()` trước khi tính `n`.
  - `onActive` lúc ẩn: `releaseHeld()`; còn tin `sending` và socket đang mở thì hẹn ngắt sau `LINGER_MS = 2_000`, `ack` cuối cùng tới thì ngắt luôn. Không còn tin nào thì ngắt ngay như hôm nay.
  - `stop()` và trạng thái `replaced`: bỏ tin đang giữ, vì phòng không còn dùng được ở đây.
- [ ] **Step 4:** chạy lại → xanh, cả file.
- [ ] **Step 5:** commit "Chat: giữ lời nhớ 4 giây để rút lại được; ẩn app thì gửi nốt rồi mới ngắt".

## Task 2: tin chỉ có emoji thì hiện to

**Files:** tạo `src/client/emoji.ts`, `test/unit/emoji.test.ts`; sửa `Chat.tsx` (`MessageList`), `styles.css`

**Interfaces, Produces:** `emojiOnly(text: string): boolean`

- [ ] **Step 1: test hỏng.** Đúng: `😂`, `❤️`, `😂😍🥳`, `😂 😍`, `👩🏽‍❤️‍💋‍👨🏽`, `🇻🇳`, `✌🏽`. Sai: chuỗi rỗng, `😂😂😂😂`, `vui 😂`, `123`, `1️⃣`, `™`, `😂\n😂`, `😂` kèm 1.000 dấu U+0301, `😂` lặp 60 lần.
- [ ] **Step 2:** chạy → đỏ vì chưa có file.
- [ ] **Step 3:** một biểu thức chính quy khớp cả chuỗi, tối đa 3 emoji, chuỗi ZWJ tối đa 4 nối. Bubble thêm lớp `bubble--emoji` khi tin không mang trường mở rộng nào.
- [ ] **Step 4:** xanh. **Step 5:** commit "Chat: tin chỉ có emoji thì hiện to".

## Task 3: header, ô soạn, bảng "+", thanh Hoàn tác

**Files:** `Chat.tsx`, tạo `src/client/screens/ChatMore.tsx`, `Icon.tsx`, `TabBar.tsx`, `styles.css`; test `e2e/flow.spec.ts`, `e2e/media-flow.spec.ts`, `e2e/jobs.spec.ts`, `e2e/phone.ts`

**Interfaces, Consumes:** `connection.hold`, `connection.undoHeld`, `state.held`.
**Produces:** `MoreSheet({ partner, phrase, held, onPhoto, onMiss, onChangeMiss, onPrank, onClose })`; trong `e2e/phone.ts`: `more(page, name: "Ảnh" | "Lời nhớ" | "Đổi lời nhớ" | "Quậy")`.

- [ ] **Step 1: sửa e2e theo thiết kế, chạy để thấy đỏ**
  - `flow`: Lời nhớ rồi Hoàn tác, người ấy không nhận gì; Lời nhớ rồi gửi tin ngay thì tới trước; Lời nhớ rồi ẩn app thì tới ngay; "Đổi" thay cho nhấn giữ.
  - `flow`: chạm tên người ấy không mở gì; bắt đầu gõ thì `x` và `width` của ô nhập không đổi.
  - `jobs`: header canh trái (vòng tròn cách mép tối đa 24 px), tên không đè nút Cài đặt, vùng chạm của nhãn khoảng cách cao từ 44 px đo bằng `elementFromPoint`.
  - `media`: chọn ảnh qua "+".
- [ ] **Step 2: viết code**
  - Icon mới tự vẽ: `plus`, `chat`; `settings` thành bánh răng.
  - Bỏ `HOLD_MS` cũ, `MISS_TIP`, `missTip`, `missPaused`, nút 💗, nút ảnh, nút chân mèo.
  - Thanh Hoàn tác: `Sắp gửi “<câu>”` và nút `Hoàn tác`, `role="status"`.
  - Rời màn chat (tab khác, Cài đặt) thì gửi luôn: gọi `connection.releaseHeld()`.
- [ ] **Step 3:** `npm run typecheck`, rồi ba file e2e trên → xanh.
- [ ] **Step 4:** commit "Chat: nút về chỗ quen, bảng +, hoàn tác lời nhớ".

## Task 4: iPhone, bài học, kiểm tra cuối

**Files:** `ios/UITests/Journey.swift`, `docs/learning/27-rut-lai-truoc-khi-gui.md`; xóa `ios/run-chat.sh`

- [ ] `test5_Chat` thêm: mở "+", Lời nhớ, Hoàn tác, một emoji, Lời nhớ rồi về màn hình chính ngay và `partner wait` nhận được. Xóa `test5b_ChatReview`.
- [ ] `npm test`, `npm run typecheck`, `npm run e2e`, `npm run iphone`; xem ảnh ở 402 pt và ảnh e2e ở 375 px.
- [ ] Bài học: vì sao rút lại trước khi gửi khác với xóa sau khi gửi; app ẩn thì ngắt kết nối và cái bẫy đi kèm.
- [ ] Tự review toàn nhánh, sửa, rồi mở PR. Chủ dự án tự gộp.
