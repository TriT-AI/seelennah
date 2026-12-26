# PR 1: thả tim, trả lời, đọc được tin thu hồi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nhấn giữ một tin thì thả biểu tượng, trả lời hoặc sao chép được; máy hiểu tin đã thu hồi, dù chưa có nút thu hồi.

**Architecture:** Ba trường mới trong bản mã `msg`. Luật thuần nằm ở `src/chat/marks.ts`; `Room` giữ đủ mọi tin để đếm số thứ tự, và chỉ đưa ra giao diện các tin hiện thành bong bóng. Server không đổi dòng nào ở PR này.

**Tech Stack:** React 19, Vitest, Playwright, XCUITest. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-26-chat-tha-tim-thu-hoi-design.md`

## Global Constraints

- `src/worker` không đổi. Không có cờ nào ngoài bản mã cho biết đây là thả tim hay trả lời.
- Sáu biểu tượng: ❤️ 😂 😮 😢 😡 👍. Thời hạn thu hồi 24 giờ, so bằng giờ server ghi cho hai tin.
- `docs/protocol.md` sửa trước khi viết code đọc trường mới.
- Vừa 375 px, nút chạm tối thiểu 44 px, chữ tiếng Việt ngắn.

## Review Focus

1. Cả trang 50 tin toàn thả tim: màn không được đứng ở "Gửi lời chào đầu tiên". → Task 2
2. Nhấn giữ trúng link, ảnh hay nút: mở bảng, không mở link lúc nhả tay. → Task 3
3. Cuộn danh sách bắt đầu từ trên bong bóng: không mở bảng. → Task 3
4. Thả tim lúc mất mạng: có chỗ bấm thử lại dù tin thả tim không hiện ra. → Task 2, 3
5. Gửi tin trả lời mà tin quá dài: chữ lẫn thanh trả lời đều còn. → Task 3

## Task 1: Luật thuần

**Files:** Create `src/chat/marks.ts`, `test/unit/marks.test.ts`; Modify `docs/protocol.md`

**Produces:**
- `REACTIONS: readonly string[]`, `UNDO_MS = 86_400_000`
- `type Ref = { from: string; id: string }`, `React = Ref & { e: string }`, `Undo = { id: string; n: number }`
- `parseRef(value, people)`, `parseReact(value, people)`, `parseUndo(value)`: đúng khuôn hoặc `null`
- `reactText(e: string): string`
- `undone(target, undos): Undo | null`, `target`/`undos` có `{from, id, seq?, at}`
- `reactionsOf(list): Map<string, { from: string; e: string; failed: boolean }[]>`, khóa `from:id` của tin gốc

- [ ] Test từng khuôn hỏng trong thiết kế, luật 24 giờ (đúng 24 giờ được, hơn 1 ms thì không), lệnh của người khác, lệnh đứng trước tin; đổi và bỏ biểu tượng theo `n`.
- [ ] Viết, chạy xanh, commit.

## Task 2: Room

**Files:** Modify `src/client/room.ts`, `src/client/notice.ts`; Test `test/unit/room.test.ts`, `test/unit/notice.test.ts`

**Produces:** `Message` thêm `re?: Ref`, `reactions?: {from, e}[]`, `reactFailed?: boolean`, `withdrawn?: true`; `Extra` thêm `react?`, `re?`; `room.react(target: Message, e: string): Promise<void>`; `room.find(ref: Ref, pages = 10): Promise<boolean>`

- [ ] Test: tin trống không có `undo` thì báo động; có `undo` của người kia vẫn báo động; đúng người thì "đã thu hồi" và không báo động; server còn bản mã thì nội dung vẫn biến mất; thu hồi một `undo` thì báo động.
- [ ] Test: hộp thả tim dài bằng tin "ừ", khung gửi đi chỉ có `t, id, box`; `react`/`undo` không hiện ra nhưng thiếu nó thì báo động; `react` kèm `miss` bị bỏ cả hai; `re` kèm `prank` thì chỉ bỏ `re`.
- [ ] Test: trang toàn thả tim thì tự tải tiếp, tối đa 10 trang; `find` dừng ở 10 trang.
- [ ] `notice.ts`: `miss` kèm `react` hay `undo` thì câu chung.
- [ ] Viết, chạy xanh, commit.

## Task 3: Giao diện

**Files:** Create `src/client/screens/ChatMessageMenu.tsx`, `src/client/useLongPress.ts`, `e2e/reply-flow.spec.ts`; Modify `Chat.tsx`, `Icon.tsx`, `styles.css`

**Produces:** `MessageMenu`, `ReplyBar`, `Quote`, `excerpt(m)`; `useLongPress(onHold)` trả về các hàm nghe sự kiện cho bong bóng.

- [ ] e2e hai máy theo mục "Dùng thật" của thiết kế, trừ phần thu hồi.
- [ ] Chữ trong thân bản nháp CV và thư vẫn bôi đen được: nhấn giữ ở đó không mở bảng.
- [ ] Viết, chạy xanh, xem ảnh sáng và tối, commit.

## Task 4: iPhone, bài học, kiểm tra cuối

- [ ] `test5_Chat`: nhấn giữ, thả ❤️, trả lời, bàn phím mở ra.
- [ ] Bài học 29. Phá thử từng lớp. Toàn bộ test. Mở PR, chủ dự án quyết định gộp.
