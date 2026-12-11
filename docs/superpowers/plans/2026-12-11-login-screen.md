# PR 1: màn hình đăng nhập

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Đăng nhập và mã khôi phục nằm ngay màn đầu; tạo tài khoản mới phải thử passkey cũ trước.

**Architecture:** `findAccount()` trong `account.ts` quyết định có tài khoản cũ hay không; `Welcome.tsx` chỉ chọn màn. Server không đổi.

**Spec:** [2026-12-11-login-and-lock-design.md](../specs/2026-12-11-login-and-lock-design.md), mục 4.

## Global Constraints

- Tiếng Việt, vừa iPhone 375–440 px, không thư viện mới.
- PR 2 và PR 3 có kế hoạch riêng, viết khi PR trước xong.

## Review Focus

- Mất mạng hoặc 429 lúc thử passkey: báo lỗi, không mở màn tạo mới.
- Passkey của tài khoản đã xóa: vẫn tạo mới được.
- Máy còn khóa của tài khoản cũ: vẫn cảnh báo trước khi tạo mới.

### Task 1: `findAccount`

**Files:** `src/client/account.ts`, `test/unit/find-account.test.ts`

**Interfaces:** `findAccount(): Promise<boolean>`: `true` là đã đăng nhập; `false` là không có; lỗi khác ném ra.

- [ ] Test: đúng passkey → `true`; `NotAllowedError`, `AbortError` và `ApiError invalid` → `false`; lỗi mạng và `slow_down` → ném. Chạy, thấy hỏng.
- [ ] Viết hàm, chạy lại `npx vitest run test/unit/find-account.test.ts`.

### Task 2: màn đầu

**Files:** `src/client/screens/Welcome.tsx`, `e2e/flow.spec.ts`, `e2e/layout.spec.ts`, `docs/learning/01-bai-hoc-bao-mat.md`

- [ ] E2E: nút theo mục 4 của spec; "Tạo tài khoản mới" khi đã có passkey thì vào tài khoản cũ; bố cục kiểm cả ba nút. Chạy, thấy hỏng.
- [ ] Sửa màn hình, gỡ bước `signin`. Chạy `npm test`, `npm run typecheck`, `npm run e2e`.
- [ ] Ghi bài học, commit.
