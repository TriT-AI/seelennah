# Chat, PR 2: sticker động. Kế hoạch kỹ thuật

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** gõ "vui" là hiện sticker động, một chạm là gửi, và server không biết thêm gì.

**Architecture:** sticker là tin chỉ gồm một emoji có trong bảng cố định, nên không đổi giao thức. Cả bộ hình nằm trong một file, tải khi mở màn chat, theo đúng dạng gói giọng đọc. Dò từ khóa chạy trên máy.

**Tech Stack:** React 19, CSS thuần, Vitest, Playwright, XCUITest. Script làm hình: `uv` với Pillow, chỉ chạy tay, không chạy lúc build.

**Spec:** [2026-12-26-chat-bo-cuc-sticker-design.md](../specs/2026-12-26-chat-bo-cuc-sticker-design.md), phần PR 2.

## Global Constraints

- Mọi luật ở `CLAUDE.md`. Không đổi server, giao thức hay CSP; hình đưa vào `<img>` bằng `data:`.
- 27 sticker, gói dưới **2,5 MB**, một file duy nhất.
- Dải gợi ý tối đa 5 hình. Trong danh sách tin tối đa 5 hình chuyển động.
- Không ghi từ khóa hay sticker đã gửi ra `localStorage`. Chỉ ghi công tắc.
- Bảng từ khóa và năm luật khớp: chép đúng từ spec.

## Review Focus

- Tải gói hỏng: tải lại theo giờ, **không** theo việc người dùng gõ hay nhận sticker, vì lúc tải lại cũng là dấu vết (Task 2).
- Gõ "hiểu" đi ngang qua "hi": dải không được nhấp nháy (Task 3).
- Tin của người ấy là "constructor", "__proto__" hay emoji kèm chữ: không thành sticker (Task 1).
- Đang giữ lời nhớ 4 giây mà bấm sticker: lời nhớ tới trước (Task 3).
- Giảm chuyển động bật giữa chừng: hình phải dừng mà không cần mở lại app (Task 3).

## Task 1: bảng sticker và dò từ khóa

**Files:** tạo `src/chat/stickers.ts`, `test/unit/stickers.test.ts`

**Interfaces, Produces:**
- `STICKERS: Record<string, string>`: emoji → tên tiếng Việt.
- `stickerOf(text: string): string | null`: emoji trong bảng, nếu cả tin chỉ có nó.
- `suggest(text: string): { list: string[]; whole: boolean }`: `whole` là cả ô chỉ có đúng từ khóa.

- [ ] Test hỏng trước: mọi dòng trong bảng của spec; "không vui", "ngu", "hơn", "nhỏ", "vuitton", "chưa đói" → rỗng; "buồn ngủ" → 😴 đứng đầu, không có 😢; "vui quá haha" → 😂 đứng đầu, tối đa 5; từ khóa cách 7 từ → rỗng; chữ dạng tách dấu (NFD) vẫn khớp; `stickerOf` với "__proto__", "😂 vui", "😂😂" → null, "❤" và "❤️" → "❤️"; hộp của mọi sticker dài bằng hộp của "ừ"; ô dài 2.000 ký tự xét dưới 20 ms.
- [ ] Viết code, chạy xanh, commit.

## Task 2: gói hình

**Files:** tạo `scripts/make-stickers.mjs`, `scripts/make-stickers.py`, `src/chat/stickers.bin`, `src/chat/NOTO-LICENSE.txt`, `src/client/stickerPack.ts`, `test/unit/sticker-pack.test.ts`

**Interfaces, Produces:**
- Khóa trong gói: `<emoji>` là hình động, `<emoji> still` là khung đứng yên.
- `type Art = { moving: string; still: string }` (URL `data:`), `useStickerPack(): Map<string, Art> | null`.
- `hintsOn(): boolean`, `setHints(on: boolean): void`, khóa `sticker-hint`.

- [ ] Test hỏng trước: gói có đủ 27 hình, mỗi hình hai bản, đều là WebP thật; dưới 2,5 MB; tải hỏng thì thử lại sau 30 giây dù không ai gõ gì; nhiều nơi cùng gọi thì chỉ tải một lần.
- [ ] Viết script, tạo gói, viết code, chạy xanh, commit.

## Task 3: giao diện

**Files:** tạo `src/client/screens/ChatSticker.tsx`; sửa `Chat.tsx`, `Icon.tsx`, `Settings.tsx`, `styles.css`; test `e2e/sticker-flow.spec.ts` (mới), `e2e/flow.spec.ts`

- [ ] e2e hỏng trước, trên hai máy ghép cặp thật:
  - Ghi mọi yêu cầu mạng: gói tải khi mở chat, trước khi gõ. Sau đó gõ hết từ khóa, mở ☺, gửi và nhận đủ 27 sticker: **0** yêu cầu mới.
  - `localStorage` không có emoji hay từ khóa nào.
  - Gõ "vui", chạm gợi ý: gửi, ô trống, con trỏ vẫn ở ô soạn. Gõ "hôm nay vui quá": gửi sticker, chữ còn nguyên, dải ẩn tới khi chữ đổi.
  - 27 sticker trong danh sách: đúng 5 hình động. Giảm chuyển động: 0.
  - Chặn file gói: tin vẫn hiện emoji to.
  - Tắt "Gợi ý sticker": không gợi ý, ☺ vẫn gửi được.
- [ ] Dải chỉ hiện khi từ khóa đứng yên 250 ms, và nhường chỗ cho thẻ xem trước link.
- [ ] Viết code, chạy xanh, commit.

## Task 4: iPhone, tài liệu, kiểm tra cuối

- [ ] `test5_Chat`: gõ "vui", chụp dải, chạm gửi, mở ☺, nhận sticker.
- [ ] `docs/protocol.md`: một dòng ở mục Tin nhắn, một dòng ở Giới hạn đã biết. Bài học 28.
- [ ] Toàn bộ test, xem ảnh, phá thử từng lớp chặn, mở PR. Chủ dự án tự gộp.
