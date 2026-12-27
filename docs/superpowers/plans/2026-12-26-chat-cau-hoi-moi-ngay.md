# Câu hỏi mỗi ngày và đếm ngày yêu

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi ngày hai máy hiện cùng một câu hỏi và chỉ mở câu trả lời khi cả hai đã trả lời; hai máy cùng đếm ngày yêu.

**Architecture:** `RoomDO` có bảng `daily` riêng và một hàm đọc duy nhất quyết định bản mã nào được giao. Câu hỏi chọn trên máy bằng khóa cặp. Ngày yêu đi trong bản mã `profile`, server không đổi.

**Tech Stack:** Durable Object SQLite, React 19, HKDF có sẵn, Vitest, Playwright, XCUITest. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-26-chat-cau-hoi-moi-ngay-design.md`

## Global Constraints

- Câu trả lời 1 đến 300 ký tự; `box` tối đa 2.000 ký tự; lịch sử 30 ngày mỗi lần.
- Ngày là ngày UTC theo giờ server; chỉ nhận hôm nay và hôm qua; câu gửi trước được giữ.
- Bản mã của người kia chỉ ra khi người hỏi đã có câu cho đúng ngày đó, ở mọi đường đọc.
- Sửa `docs/protocol.md` trước `src/crypto/message.ts`.

## Review Focus

1. Hồi âm bị mất rồi gửi lại với chữ khác: máy phải hiện câu server đang giữ, không phải câu vừa gõ. → Task 2
2. Qua nửa đêm UTC lúc bảng đang mở: câu đang soạn gửi đúng ngày của nó. → Task 3
3. Đồng hồ máy sai vài giờ: ngày phải theo giờ server. → Task 2
4. Người ấy đang dùng bản app cũ: không lỗi ở cả hai máy. → Task 2
5. Tên 40 ký tự ở màn 375 px: số ngày không bị cắt. → Task 3

## Task 1: Server

**Files:** Modify `docs/protocol.md`, `src/worker/RoomDO.ts`; Test `test/worker/daily.test.ts`

**Produces:** lệnh `{t:"daily", day, box}`, `{t:"daily-old", before}`; khung `{t:"daily", day, mine, theirs, locked}`, `{t:"daily-old", days}`, `{t:"daily-error", day, code}`; trang `sync` đầu và nối lại có thêm `now` và `daily`.

- [ ] Test tấn công theo mục "Kiểm tra" của thiết kế, thấy hỏng, viết code, chạy xanh, commit.

## Task 2: Logic và Room

**Files:** Create `src/chat/daily.ts`, `src/chat/questions.ts`, `src/client/love.ts`; Modify `src/crypto/message.ts`, `src/client/room.ts`, `src/client/vault.ts`, `src/client/App.tsx`; Test `test/unit/daily.test.ts`, `test/unit/love.test.ts`, `test/unit/room-daily.test.ts`

**Produces:** `questionFor(key, day)`, `questionText(q)`, `parseAnswer(v)`, `focusOf(daily, now)`; `room.answerDaily(day, text)`, `room.olderDaily(before)`, `room.setLove(day)`; `snapshot.daily`, `snapshot.love`

- [ ] Test, thấy hỏng, viết code, chạy xanh, commit.

## Task 3: Giao diện, iPhone, bài học

**Files:** Create `src/client/screens/ChatDaily.tsx`, `e2e/daily-flow.spec.ts`, `docs/learning/31-nho-ben-khong-dang-tin-lam-trong-tai.md`; Modify `Chat.tsx`, `ChatMore.tsx`, `FaceId.tsx`, `styles.css`, `ios/UITests/Journey.swift`

- [ ] e2e hai máy, phá thử từng lớp, toàn bộ test, iPhone, mở PR.
