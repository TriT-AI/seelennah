# Kế hoạch: tạo tài khoản bằng passkey

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Người mới tạo được tài khoản ngay, và biết cách bật passkey nếu máy chưa bật.

**Architecture:** Server yêu cầu passkey của chính máy này. Màn tạo tài khoản thay `get()` bằng gợi ý passkey (conditional mediation). Hướng dẫn là một `<details>` chọn nội dung theo hệ máy.

**Tech Stack:** React, Hono, @simplewebauthn 14, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-11-passkey-signup-design.md`

## Global Constraints

- Không nới CSP, không thêm thư viện, giao diện tiếng Việt, vừa 375–440 px.
- PRF và `clientExtensionResults` không bao giờ rời máy, kể cả qua đường gợi ý.

## Review Focus

- Bấm "Tạo" khi yêu cầu gợi ý còn đang tải: gợi ý không được hủy ngang việc tạo (Task 2).
- Bấm "Quay lại" rồi đăng nhập: gợi ý cũ phải dừng (Task 2).
- Trình duyệt không hỗ trợ gợi ý, hoặc mất mạng lúc gợi ý: im lặng, vẫn tạo được (Task 2).
- Máy báo sai là chưa có passkey: vẫn bấm "Tạo" được (Task 3).
- iPad tự xưng là Mac: vẫn phải ra hướng dẫn iPhone/iPad (Task 3).

### Task 1: Passkey chỉ nằm trên máy này

**Files:** `src/worker/auth.ts`, `test/worker/auth.test.ts`

- [ ] Test tấn công: `/api/auth/signup/options` trả `authenticatorSelection.authenticatorAttachment === "platform"` và `hints` là `["client-device"]`. Thấy hỏng.
- [ ] Thêm `preferredAuthenticatorType: "localDevice"` vào `registrationOptions`. Chạy lại, commit.

### Task 2: Tạo mới không mời quét QR

**Files:** `src/client/passkey.ts`, `src/client/account.ts`, `src/client/screens/Welcome.tsx`; đổi `test/unit/find-account.test.ts` thành `test/unit/suggest-account.test.ts`; `e2e/flow.spec.ts`

**Interfaces:**
- `scanPasskey(options, suggest = false)`: `suggest` bật `useBrowserAutofill`.
- `suggestAccount(stop: AbortSignal): Promise<boolean>` thay `findAccount`. True khi người dùng chọn passkey và đã vào. False khi bị dừng, không hỗ trợ, hoặc chưa tới bước chọn mà hỏng. Ném lỗi có câu chữ nếu đã chọn mà server không nhận.

- [ ] Test: chọn passkey thì true, và gọi với `useBrowserAutofill: true`; hủy/không hỗ trợ/mất mạng thì false; dừng trước khi tải xong thì không gọi `startAuthentication`; dừng sau thì hủy; server từ chối thì ném `UserError`; không request nào chứa `prf`.
- [ ] E2E: ghi lại `mediation` của mỗi lần `credentials.get()`; tạo tài khoản xong phải không có lần nào bắt buộc. Thấy hỏng.
- [ ] Viết code. Ô tên dùng `autoComplete="nickname webauthn"`. Chạy lại, commit.

### Task 3: Hướng dẫn bật passkey

**Files:** tạo `src/client/PasskeyHelp.tsx`; `platform.ts`, `passkey.ts`, `errors.ts`, `useAction.ts`, các màn dùng passkey; `test/unit/platform.test.ts`, `test/unit/client.test.ts`, `e2e/layout.spec.ts`

**Interfaces:**
- `systemOf(nav: { userAgent: string; maxTouchPoints: number }): "ios" | "android" | "mac" | "windows" | "other"`
- `passkeyMissing(): Promise<boolean>`: true chỉ khi trình duyệt nói rõ là không có.
- `isPasskeyError(error: unknown): boolean`, xét cả `error.cause`.
- `useAction()` trả thêm `cause: unknown`.
- `<PasskeyHelp error={cause} />`; `<PasskeyHelp missing />` mở sẵn.

- [ ] Test hệ máy (gồm iPad), lỗi passkey, câu chữ mới. E2E bố cục: máy báo chưa có passkey thì hướng dẫn mở sẵn và nút "Tạo bằng passkey" vẫn bấm được.
- [ ] Viết code, commit.

### Task 4: Đổi chữ và bài học

- [ ] "Face ID" thành "passkey" như spec, sửa e2e. Cập nhật bài 10, thêm bài 23 trong `docs/learning/01-bai-hoc-bao-mat.md`.
- [ ] `npm run typecheck`, `npm test`, `npm run e2e`, xem ảnh chụp màn hình 375 px. Commit.
