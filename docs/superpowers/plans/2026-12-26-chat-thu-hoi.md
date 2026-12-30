# PR 2: nút Thu hồi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người gửi thu hồi được tin của mình trong 24 giờ, và bản mã mất khỏi phòng.

**Architecture:** Lệnh `undo` đã mã hóa đi như một tin thường, kèm `drop` (và `photo`) để `RoomDO` xóa trắng bản mã trong cùng một lượt ghi. Phần đọc đã có từ PR #86. Máy gửi chỉ bỏ nội dung sau khi server xác nhận.

**Tech Stack:** Durable Object SQLite, React 19, Vitest, Playwright, XCUITest. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-26-chat-tha-tim-thu-hoi-design.md`, mục "Thu hồi chạy thế nào"

## Global Constraints

- Server chỉ xóa khi: tin của chính người gọi, chưa quá 24 giờ (`UNDO_MS`), bản mã còn đó. Không đủ điều kiện thì vẫn nhận tin `undo` và không xóa gì.
- `drop` hoặc `photo` sai khuôn thì từ chối cả khung. `photo` mà không có `drop` cũng vậy.
- Tin `undo` vẫn tính vào hạn mức ngày.
- Sửa `docs/protocol.md` trước.

## Review Focus

1. Lệnh thu hồi nằm chờ vì mất mạng tới quá 24 giờ: nội dung không được mất khỏi máy mình khi người ấy vẫn đọc được. → Task 2
2. Tắt app lúc lệnh còn kẹt: mở lại vẫn gửi đủ `drop` và `photo`. → Task 2
3. Người ấy đang mở ảnh to đúng lúc ảnh bị thu hồi: ảnh phải đóng lại. → Task 3
4. Hồi âm bị mất nên gửi lại lệnh: không lỗi, không reo thông báo lần nữa. → Task 1
5. Tin vừa gửi bị thu hồi trong 5 giây chờ xác nhận: không reo. → Task 1

## Task 1: Server

**Files:** Modify `docs/protocol.md`, `src/worker/RoomDO.ts`; Create `test/worker/withdraw.test.ts`

**Produces:** khung `{t: "msg", id, box, drop?: string, photo?: string}`; hồi âm `ack` không đổi.

- [ ] Test: xóa đúng tin và đúng ảnh; tin của người khác, quá 24 giờ, mã không có, trỏ vào chính nó, ảnh của người khác đều không bị đụng mà `undo` vẫn được nhận; khuôn sai bị từ chối; gửi lại cùng id chỉ một hàng; thông báo.
- [ ] Viết, chạy xanh, commit.

## Task 2: Room

**Files:** Modify `src/client/room.ts`, `src/client/vault.ts`; Test `test/unit/room.test.ts`

**Produces:** `Outgoing = { id; box; drop?; photo? }`; `room.undo(m: Message): Promise<void>`; `Message.undoing?: "sending" | "failed"`

- [ ] Test: khung có `drop` và `photo`; chưa có hồi âm thì nội dung còn và `undoing` bật; có hồi âm thì mất; hồi âm quá 24 giờ thì tin trở lại; mở lại app gửi đủ; mất mạng thì tin xếp sau vẫn liền số.
- [ ] Viết, chạy xanh, commit.

## Task 3: Giao diện, iPhone, bài học

**Files:** Modify `ChatMessageMenu.tsx`, `Chat.tsx`, `styles.css`, `ios/UITests/Journey.swift`; Create `e2e/withdraw-flow.spec.ts`, `docs/learning/30-xoa-that-la-xoa-o-dau.md`

- [ ] Menu có "Thu hồi" cho tin của mình, trong 24 giờ, đã gửi; hỏi lại một câu.
- [ ] e2e hai máy: chữ, ảnh, tin đang được trích, mất mạng, mở lại app, đọc thẳng `sync` không thấy bản mã.
- [ ] Phá thử từng lớp, toàn bộ test, iPhone, mở PR.
