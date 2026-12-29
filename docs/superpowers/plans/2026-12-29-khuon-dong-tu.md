# Khuôn động từ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Động từ nào cần cách hay giới từ thì thẻ nói rõ (*helfen + Dativ*, *warten auf + Akkusativ*), và khi ôn thì được hỏi.

**Architecture:** Một file chữ gắn khuôn vào mã thẻ có sẵn, đọc thành `Deck.frames`. Thêm dạng bài `frame` vào `exerciseFor`; kết quả đi đúng đường của các dạng bài khác, nên lịch ôn, hoàn tác và bản sao không đổi gì.

**Tech Stack:** Không thêm thư viện. Không đổi server, không đổi `src/crypto`.

**Spec:** `docs/superpowers/specs/2026-12-29-hoc-bai-ban-design.md` (mục 4, "Khuôn động từ")

## Quyết định

| Quyết định | Vì sao | Sai thì mất gì |
|---|---|---|
| Chỉ gắn khuôn cho động từ có tân ngữ hay giới từ cố định | *schlafen* không có gì để hỏi | Không |
| Mỗi khuôn có nghĩa riêng ("chờ ai, chờ cái gì") | *kaufen* đi được với hai kiểu; nói rõ nghĩa thì chỉ một đáp án đúng | Không |
| Chỉ hỏi khi người học đã gặp điểm Akkusativ và điểm Dativ đầu tiên | Chưa học thì hai chữ đó vô nghĩa | Ai không học ngữ pháp thì chỉ thấy khuôn trên thẻ, không bị hỏi |
| Động từ + Akkusativ cũng được hỏi | Chỉ hỏi Dativ thì cứ chọn Dativ là đúng | Vài câu dễ |
| Đáp án sai sinh ra từ khuôn, không bốc ngẫu nhiên | Đúng lỗi người Việt hay mắc: bỏ giới từ, hoặc nhầm cách | Không |
| Câu mới dùng giọng của máy | Thu giọng tốn tiền | Câu có khuôn nghe kém hơn câu thu sẵn |

## Review Focus

1. Tiến độ cũ: mã thẻ không đổi, thẻ có khuôn vẫn giữ lịch ôn. → Task 1
2. Mã thẻ gõ sai trong file khuôn: hỏng lúc test, không hỏng trên máy người dùng. → Task 1
3. Trả lời sai khuôn trên màn 375×667: đáp án, nghĩa và nút Tiếp đều thấy được. → Task 2
4. Người học chưa gặp ngữ pháp: không bao giờ gặp câu hỏi khuôn. → Task 2

### Task 1: Nội dung và hàm thuần

**Files:** Create `src/study/frames.ts`, `src/study/decks/deFrames.ts`, `test/unit/study/frames.test.ts`. Modify `src/study/types.ts`, `src/study/exercise.ts`, `src/study/decks/de.ts`.

**Interfaces, produces:**
- `type Frame = { text: string; wrong: string[]; meaning: string; example: string; exampleMeaning: string }`
- `parseFrames(lang: string, cards: Card[], text: string): Map<string, Frame>`
- `Deck` thêm `frames: Map<string, Frame>` và `frameNeeds: string[]` (các điểm ngữ pháp phải gặp trước)
- `exerciseFor(card, level, hear, random?, framed = false)`: từ bậc 2, `framed` thì có thêm `"frame"`

Khuôn một dòng: `mã thẻ | khuôn | nghĩa | câu | nghĩa câu`. Hai cột cuối trống thì lấy câu ví dụ của thẻ. Khuôn viết tắt: `A`, `D`, `DA`, `auf A`.

- [ ] Test hỏng trước: đọc bốn kiểu khuôn và đáp án sai của từng kiểu; ném lỗi kèm dòng khi mã lạ, trùng, thiếu cột, khuôn lạ; bậc 0 và 1 không ra `frame`; nội dung thật: ít nhất 90 động từ, giới từ chỉ đi với cách nó cho phép, câu có đúng giới từ đó.
- [ ] Viết code và nội dung, đọc lại từng câu, chạy, commit.

### Task 2: Trên thẻ và khi ôn

**Files:** Modify `src/client/screens/StudySession.tsx`, `src/client/styles/grammar.css`, `e2e/study.ts`. Create `e2e/frame-flow.spec.ts`.

- [ ] e2e hỏng trước: thẻ từ mới có khuôn; chưa học ngữ pháp thì không hỏi; học rồi thì hỏi, sai thì hiện khuôn đúng kèm câu; vừa 375 đến 440, sáng và tối.
- [ ] Viết code, chạy, xem ảnh, commit.

### Task 3: Kiểm cả PR

- [ ] Phá thử, `npm test`, typecheck, e2e đủ bộ trên CI, `npm run iphone`, xem ảnh, PR, gộp.
