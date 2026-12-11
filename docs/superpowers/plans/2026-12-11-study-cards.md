# Học ngoại ngữ, PR 1: học thẻ

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Học và ôn khoảng 350 thẻ tiếng Đức A1.1 ngay trong app, tiến độ lưu mã hóa trên máy.

**Architecture:** `src/study` là phần thuần: thẻ, lịch ôn FSRS, đếm ngày. `src/client/study.ts` cất tiến độ vào IndexedDB, mã hóa như vault. `Study.tsx` là màn hình, mở từ màn chat mà không ngắt kết nối. Server không đổi.

**Tech Stack:** `ts-fsrs` (khóa phiên bản), React, IndexedDB, Web Speech API.

**Spec:** [2026-12-11-study-design.md](../specs/2026-12-11-study-design.md), mục 3, 4, 8.

## Global Constraints

- Không nới CSP, không gọi mạng ngoài, không câu hay hình nào của sách.
- Giọng đọc phải có `localService === true`.
- Vừa 375–440 px, nút tối thiểu 44 px, tiếng Việt.
- 10 từ mới mỗi ngày; ôn từ 10 thẻ thì tính một ngày.

## Heuristic của Nielsen, áp vào màn học

| Heuristic | Thể hiện |
|---|---|
| Thấy trạng thái | Thanh tiến độ trong lượt học; tin mới tới lúc đang học thì hiện ở đầu màn |
| Lời quen thuộc | Quên, Khó, Được, Dễ; không nói "FSRS" |
| Tự do thoát | Mỗi thẻ lưu ngay, thoát lúc nào cũng được; hoàn tác lần chấm vừa rồi |
| Nhất quán | Dùng lại `Header`, `card`, kiểu nút sẵn có |
| Ngừa lỗi | Chưa lật thì chưa có nút chấm |
| Nhận ra, khỏi nhớ | Dưới mỗi nút chấm ghi bao lâu nữa gặp lại |
| Linh hoạt | Một nút chính cho mọi ngày; bấm vào bài để học riêng |
| Tối giản | Mỗi màn một việc, một nút chính |
| Báo lỗi rõ | Không lưu được thì nói và cho thử lại |
| Trợ giúp | Mục "Học thế nào?" gập sẵn |

## Review Focus

- Quên rồi gặp lại trong cùng lượt: thẻ phải quay lại, không biến mất.
- Qua nửa đêm: số từ mới được đặt lại, chuỗi không đứt nếu hôm qua có học.
- Tài khoản khác đăng nhập trên cùng máy: không thấy tiến độ cũ.
- Máy không có giọng tiếng Đức: ẩn nút nghe, không lỗi.
- Tin nhắn đến lúc đang học: phải thấy.

### Task 1: lịch ôn

**Files:** `src/study/types.ts`, `src/study/schedule.ts`, `src/study/days.ts`; test `test/unit/study/*.test.ts`

**Interfaces:** `grade(old, rating, now): CardState`, `preview(old, now): Record<Rating, Date>`, `isDue(state, now)`, `plan(cards, states, now, newLimit): { due, fresh }`, `dayOf(date)`, `streak(days, today)`

- [x] Test: quên thì sớm hơn dễ; thẻ tới hạn lên trước; giới hạn từ mới; chuỗi qua tháng, đứt, hôm nay chưa học. Thấy hỏng, viết code, thấy qua.

### Task 2: cất tiến độ

**Files:** `src/client/vault.ts` (tách hàm mã hóa dùng chung), `src/client/study.ts`; test `test/unit/study/progress.test.ts`

**Interfaces:** `loadStudy(userId): Promise<Study>`, `saveStudy(study)`, `reviewed(study, cardId, state, now): Study`

- [x] Test: khác tài khoản thì trống; đếm từ mới và ngày học. Thấy hỏng, viết code, thấy qua.

### Task 3: bộ thẻ tiếng Đức

**Files:** `src/study/parse.ts`, `src/study/decks/index.ts`, `src/study/decks/de.ts`; test `test/unit/study/decks.test.ts`

- [x] Test: bảy bài, mã không trùng, thẻ đủ nghĩa và ví dụ, dòng sai định dạng thì báo. Viết thẻ. Đối chiếu máy để không trùng câu trong sách.

### Task 4: giọng đọc và màn học

**Files:** `src/client/speech.ts`, `src/client/screens/Study.tsx`, `Chat.tsx`, `Home.tsx`, `Settings.tsx`, `styles.css`; test `test/unit/study/speech.test.ts`, `e2e/flow.spec.ts`

**Interfaces:** `pickVoice(voices, lang): SpeechSynthesisVoice | null`

- [x] Test giọng trên mạng bị từ chối. E2E: học, chọn sai mạo từ, hoàn tác, thoát vẫn còn tiến độ, thấy tin mới, vừa các cỡ máy. Thấy hỏng, viết code, chạy toàn bộ test.
- [x] Chụp màn hình sáng và tối, soát theo bảng heuristic. Bài học, commit.
