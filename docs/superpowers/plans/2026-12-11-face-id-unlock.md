# PR 2: Face ID mở được tin nhắn

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Máy mới chỉ cần Face ID là đọc được tin cũ; server vẫn không đọc được gì.

**Architecture:** Passkey sinh một bí mật bằng PRF, máy dùng nó khóa `backupKey` rồi gửi bản đã khóa lên server. Đăng nhập xong, máy lấy bản đó về và tự mở.

**Spec:** [2026-12-11-login-and-lock-design.md](../specs/2026-12-11-login-and-lock-design.md), mục 5. Giao thức: `docs/protocol.md`.

## Global Constraints

- Kết quả PRF không bao giờ rời máy. Không thư viện mới, không tự viết thuật toán.
- Không có PRF thì mã khôi phục vẫn dùng được như cũ.

## Review Focus

- Máy đang giữ khóa của tài khoản khác: không tự ghi đè.
- Đổi mã khôi phục trong lúc máy khác đang bật Face ID: không lưu khóa cũ.
- Đăng nhập được nhưng mở khóa hỏng: về màn nhập mã, không báo lỗi đăng nhập.

### Task 1: mã hóa và gọi passkey

**Files:** `docs/protocol.md`, `src/crypto/wrap.ts`, `src/client/passkey.ts`; test `test/unit/crypto/wrap.test.ts`, `test/unit/passkey.test.ts`

**Interfaces:**
- `wrapBackupKey(prf, backupKey, userId, credentialId): Promise<string>`, `unwrapBackupKey(prf, wrapped, userId, credentialId): Promise<Bytes>`, `PRF_INPUT`
- `scanPasskey(options): Promise<{ response, prf: Bytes | null }>`, `createPasskey(options, name)`

- [ ] Test sai PRF, sai người, sai passkey, bị sửa; `response` không còn PRF; đầu vào PRF của server bị bỏ qua. Thấy hỏng, viết code, thấy qua.

### Task 2: server

**Files:** `migrations/0002_wrapped_key.sql`, `src/worker/auth.ts`, `src/worker/pairs.ts`, `src/worker/input.ts`, `package.json`; test `test/worker/wrapped-key.test.ts`

- [ ] Test bằng passkey phần mềm ký thật: không đăng nhập, phiên cũ, passkey người khác, phiên bản cũ, đổi mã. Thấy hỏng, viết code, thấy qua.
- [ ] `deploy`: sửa database trước, đưa code lên sau.

### Task 3: giao diện

**Files:** `src/client/account.ts`, `src/client/FaceId.tsx`, `App.tsx`, `PushPrompt.tsx`, các màn Home, Chat, Settings, Unlock; test `e2e/flow.spec.ts`

**Interfaces:** `enableFaceId(): Promise<void>`, `unlockWithFaceId(): Promise<void>`; `Me.passkeys: { id, hasKey }[]`

- [ ] E2E: bật, đăng xuất, đăng nhập chỉ bằng Face ID; đổi mã thì phải nhập mã. Thấy hỏng, viết code, chạy toàn bộ test.
- [ ] Bài học, cập nhật bản thiết kế gốc, commit.
