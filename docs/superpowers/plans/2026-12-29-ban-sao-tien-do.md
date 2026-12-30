# Bản sao tiến độ mã hóa Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mất máy hay đổi máy thì tiến độ học vẫn còn, và server không biết bạn đã học từ nào.

**Architecture:** Mỗi người có một `studyKey` riêng, cất trong vault và trong bản sao khóa như `jobKey`. Tiến độ chia thành ô: mỗi chủ đề một ô, thêm một ô ngày học. Server giữ bản mã và số phiên bản. Máy kéo về, gộp, rồi chỉ ghi lại những ô đã đổi.

**Tech Stack:** libsodium (XChaCha20-Poly1305), WebCrypto (HKDF), Hono, D1, React 19, Vitest, Playwright. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-29-hoc-bai-ban-design.md` (dòng PR 4 của mục 9), dựa trên `docs/superpowers/specs/2026-12-11-study-design.md` (mục 5, 6, 7)

## Quyết định cần chủ dự án duyệt

| Quyết định | Vì sao | Đổi lại |
|---|---|---|
| **Chia 2 PR.** A: giao thức, khóa, API. B: gộp, đồng bộ, màn Học | Phần mã hóa và server được soát riêng. PR A chưa đổi gì với người dùng | Thêm một lượt CI |
| **Gộp theo số lần ôn (`reps`), bằng nhau mới xét lần ôn gần nhất.** Thiết kế cũ chỉ xét lần gần nhất | Máy mới chưa kéo xong mà bạn học lại một từ đã thuộc: theo cách cũ, lần học mới xóa cả lịch sử dài. Cách này cũng không sợ máy sai giờ | Hai máy cùng ôn một từ lúc mất mạng thì lần ôn ở nhánh ngắn hơn bị bỏ. Từ đó chỉ được hỏi sớm hay muộn hơn chút |
| **Tự bật, không hỏi** | Server chỉ thêm được bản mã. Đợi người dùng tự bật thì lúc mất máy mới nhớ ra | Server biết bạn dùng phần Học, lúc nào, và cỡ từng ô (làm tròn 1 KB, khoảng 13 từ) |
| **Trần mỗi người: 32 ô, 200.000 ký tự** (thiết kế cũ: 100 ô) | Học hết 7 chủ đề mất khoảng 100.000 ký tự, còn chỗ cho ngữ pháp và lộ trình | Kẻ tạo 50 tài khoản mỗi ngày làm đầy 500 MB của D1 sau khoảng 17 ngày, nay là 25 ngày |
| **Khóa ở máy khác hoặc ô không đọc được: hỏi trước khi xóa** (thiết kế cũ: app tự xóa) | Tự xóa thì một lỗi tạm thời cũng thành mất thật | Thêm một dòng chữ và một nút, chỉ hiện khi có lỗi |

## Mối đe dọa

| Ai | Muốn gì | Cách làm | Chặn bằng |
|---|---|---|---|
| Người đọc được D1 | Biết bạn học gì, yếu gì | Mở ô, đoán tên ô | Bản mã bằng `studyKey`; tên ô là HKDF; cỡ làm tròn |
| Người kia trong cặp | Xem tiến độ riêng | Dùng khóa phòng | `studyKey` không liên quan khóa phòng và không gửi vào phòng |
| Tài khoản khác | Đọc, ghi, xóa ô của bạn | Gửi `slot` hay `user_id` của bạn | `user_id` chỉ lấy từ phiên |
| Server gian | Làm mất tiến độ | Trả bản cũ, tráo ô, tráo người | Gộp không bao giờ lùi; AAD có `userId` và `slot` |
| Người dùng phá | Làm đầy D1 | Nhồi ô | Hai trần nằm trong chính câu SQL ghi |

**Không chặn được:** máy mới không biết server đã giấu ô hay trả bản cũ, vì nó chưa có gì để so.

## Global Constraints

- Sửa `docs/protocol.md` trước khi đổi `src/crypto`. Không tự viết thuật toán mã hóa.
- Từ đã học, độ nhớ, ngày học và `studyKey` không tới server hay log ở dạng đọc được. Lỗi không mang theo nội dung.
- `studyKey`: 32 byte ngẫu nhiên. `slot` = HKDF-SHA256(`studyKey`, info `seelennah/study-slot/v1:<tên ô>`), 16 byte, 22 ký tự base64url.
- `box`: XChaCha20-Poly1305, AAD là JSON `["seelennah/study/v1", userId, slot]`, đệm khối 1.024 byte, JSON tối đa 32.000 byte, 40 đến 45.000 ký tự.
- API mới dùng `requireUser`. Trần 32 ô và 200.000 ký tự mỗi người.
- Đồng bộ hỏng thì vẫn học được như thường. Không bao giờ chờ mạng để lưu trên máy.
- Không đổi dạng `Study` đang lưu trên máy, không đổi lịch FSRS.
- Chữ tiếng Việt, ngắn. Vừa 375–440 px. Không nới CSP, không `dangerouslySetInnerHTML`.
- e2e mới tên `study-copy-flow.spec.ts`, chạy với `E2E_PORT` riêng.

## Review Focus

1. Máy mới, học lại một từ đã thuộc trước khi kéo xong: lịch sử dài phải thắng. → Task 4
2. Kéo về xong đúng lúc đang học, hay vừa bấm Hoàn tác: bài đang học không bị đổi. → Task 6
3. Máy chạy app cũ đang giữ `studyKey` như trường lạ, cập nhật app rồi đổi tên: khóa không được rơi. → Task 2
4. Máy kia chạy app mới hơn, có chủ đề hay từ máy này chưa biết: máy này ghi lại không được xóa chúng. → Task 5
5. Đăng xuất hay đổi tài khoản lúc đang đồng bộ: không ghi ô của người này vào tài khoản người kia. → Task 5

## File Structure

| File | Việc |
|---|---|
| `docs/protocol.md` | Thêm mục "Tiến độ học", sửa "Bản sao khóa" và "Giới hạn đã biết" |
| `src/crypto/slot.ts` (mới) | Đóng và mở một ô: đệm, trần, AAD. Tách từ `jobs.ts` |
| `src/crypto/study.ts` (mới) | Khóa, tên ô, đóng và mở ô tiến độ |
| `src/crypto/backup.ts`, `src/client/{vault,account}.ts` | Mang `studyKey` qua mọi lần ghi bản sao khóa |
| `src/client/ownKey.ts` (mới) | Luật "khóa của server thắng", dùng chung cho hai khóa. Tách từ `jobKey.ts` |
| `src/client/studyKey.ts` (mới) | `ensureStudyKey` |
| `src/worker/slots.ts` (mới) | Câu SQL ghi ô có trần và phiên bản. Tách từ `jobs.ts` |
| `src/worker/study.ts`, `migrations/0007_study_slot.sql` (mới) | API và bảng |
| `src/study/copy.ts` (mới) | Gộp, nén, đọc ô. Hàm thuần |
| `src/client/studySync.ts` (mới) | Kéo, gộp, ghi, thử lại khi 409 |
| `src/client/study.ts`, `src/client/screens/Study.tsx` | Gọi đồng bộ, hiện trạng thái |

---

# PR A: khóa, ô và API

Nhánh `feat/ban-sao-tien-do-nen`, tách từ `origin/main`.

### Task 1: Giao thức và mã hóa ô

**Files:**
- Modify: `docs/protocol.md`, `src/crypto/jobs.ts`
- Create: `src/crypto/slot.ts`, `src/crypto/study.ts`
- Test: `test/unit/crypto/study.test.ts`

**Interfaces:**
- Produces:
  - `slot.ts`: `MAX_JSON_BYTES = 32_000`, `sealSlot(key: Bytes, aad: string, value: unknown): Promise<string>`, `openSlot(key: Bytes, aad: string, box: string): Promise<unknown>`
  - `study.ts`: `type StudySlotName = "days" | \`lesson:${string}\``, `newStudyKey(): Bytes`, `studySlot(key: Bytes, name: StudySlotName): Promise<string>`, `sealStudySlot(key: Bytes, userId: string, slot: string, value: unknown): Promise<string>`, `openStudySlot(key: Bytes, userId: string, slot: string, box: string): Promise<unknown>`
- `jobs.ts` giữ nguyên mọi tên đang export, kể cả `MAX_JSON_BYTES`.

- [ ] **Step 1: Sửa `docs/protocol.md`.** Thêm mục "Tiến độ học" sau "Tìm việc", cùng khuôn: Khóa, Ô dữ liệu, API ô, luật gộp. Lấy số từ Global Constraints. Thêm `studyKey` vào "Bản sao khóa" và vào danh sách trường đã biết. "Giới hạn đã biết" ghi: server biết ai dùng phần Học, lúc nào, cỡ ô; máy mới không biết server trả bản cũ.
- [ ] **Step 2: Viết test tấn công**

```ts
test("đóng rồi mở lại đúng nội dung")
test("khóa phòng và jobKey không mở được ô tiến độ", …rejects.toThrow())
test("tráo sang ô khác của cùng người: không mở được")
test("tráo sang người khác: không mở được")
test("sửa một byte bất kỳ của box: không mở được")   // nonce, giữa, cuối
test("box của Tìm việc không mở được như ô tiến độ dù cùng khóa và slot") // nhãn AAD khác nhau
test("studySlot: 22 ký tự, hai tên khác nhau ra hai slot, không chứa tên ô")
test("tên ô lạ bị từ chối")                // "lesson:", "lesson:../x", "khac" → bad_slot_name
test("1 từ và 5 từ ra cùng cỡ box")        // đệm 1.024 byte
test("JSON 32.001 byte: too_big; undefined: no_value")
```

`lesson:` phải theo sau bởi `/^[a-z]{2}-[\w-]{1,40}$/` (mã chủ đề hiện có, ví dụ `de-…`).

- [ ] **Step 3: Chạy, thấy hỏng.** `npx vitest run --project unit test/unit/crypto/study.test.ts` → FAIL, chưa có `src/crypto/study.ts`.
- [ ] **Step 4: Viết `slot.ts` và `study.ts`, cho `jobs.ts` dùng `slot.ts`.**
- [ ] **Step 5: Chạy lại cả thư mục.** `npx vitest run --project unit test/unit/crypto` → PASS, `jobs.test.ts` không sửa dòng nào.
- [ ] **Step 6: Commit** `Tiến độ học: giao thức và mã hóa ô`

### Task 2: `studyKey` đi theo bản sao khóa

**Files:**
- Modify: `src/crypto/backup.ts`, `src/client/vault.ts` (type `Vault`), `src/client/account.ts`, `src/client/jobKey.ts`
- Create: `src/client/ownKey.ts`, `src/client/studyKey.ts`
- Test: `test/unit/study-key.test.ts`. `test/unit/job-key.test.ts` không được sửa.

**Interfaces:**
- Consumes: `newStudyKey` (Task 1)
- Produces:
  - `backup.ts`: `OWN_KEYS = ["jobKey", "studyKey"] as const`, `type OwnKey = (typeof OWN_KEYS)[number]`, `BackupData.studyKey?: string`
  - `ownKey.ts`: `ownKey(field: OwnKey, create: () => Bytes, slotsPath: string, elsewhere: string): () => Promise<Bytes>`. Giữ nguyên luật và bộ nhớ đệm theo tài khoản của `ensureJobKey`.
  - `studyKey.ts`: `STUDY_KEY_ELSEWHERE: string`, `ensureStudyKey(): Promise<Bytes>`

- [ ] **Step 1: Viết test**, dùng khung "nhiều máy, một server" của `job-key.test.ts`:

```ts
test("đổi tên, đổi mã khôi phục, 'Không còn mã' đều giữ studyKey và jobKey")
test("mở bằng mã khôi phục trên máy mới: vault có studyKey")
test("hai máy cùng tạo khóa: máy sau dùng khóa của máy trước")
test("server đã có ô mà bản sao không có khóa: báo STUDY_KEY_ELSEWHERE, không tạo khóa, không PUT")
test("Review Focus 3: studyKey nằm trong backupExtra, cùng backupVersion, đổi tên: bản sao vẫn còn studyKey")
test("mã khôi phục đã đổi ở máy khác: báo lỗi, không tạo khóa")
```

- [ ] **Step 2: Chạy, thấy hỏng.** `npx vitest run --project unit test/unit/study-key.test.ts` → FAIL.
- [ ] **Step 3: Thêm trường và gom năm chỗ mang khóa trong `account.ts`** (`sealed`, `openVault`, `freshVault`, `syncWithBackup`, `saveEverywhere`) theo `OWN_KEYS`. Trong `sealed`, mỗi khóa lấy `vault[k] ?? vault.backupExtra?.[k]`. Vì sao: khi `studyKey` thành trường đã biết, `unknownFields` lọc nó khỏi `backupExtra`, nên không lấy ở đây là mất.
- [ ] **Step 4: Tách `ownKey.ts`, viết `studyKey.ts`.**
- [ ] **Step 5: Phá thử.** Bỏ phần `?? vault.backupExtra?.[k]` → test Review Focus 3 phải đỏ. Trả lại.
- [ ] **Step 6: Chạy** `npx vitest run --project unit` và `npm run typecheck` → PASS.
- [ ] **Step 7: Commit** `Tiến độ học: khóa riêng trong bản sao khóa`

### Task 3: API ô tiến độ

**Files:**
- Create: `migrations/0007_study_slot.sql`, `src/worker/slots.ts`, `src/worker/study.ts`
- Modify: `src/worker/jobs.ts`, `src/worker/app.ts` (gắn route)
- Test: `test/worker/study-slots.test.ts`. `test/worker/jobs-slots.test.ts` không được sửa.

**Interfaces:**
- Produces:
  - Bảng `study_slot`, cùng cột, khóa chính và `ON DELETE CASCADE` như `jobs_slot`.
  - `slots.ts`: `writeSlot(db: D1Database, table: "jobs_slot" | "study_slot", limits: { slots: number; chars: number }, row: { userId: string; slot: string; box: string; version: number }): Promise<"ok" | "stale" | "full">`. Tên bảng chỉ nhận hai hằng này, không bao giờ lấy từ request.
  - `GET /api/study` → `{slots: [{slot, box, version}]}`; `PUT /api/study/:slot` body `{box, version}` → `{version}`, 400 `invalid`, 409 `stale` hoặc `full`; `DELETE /api/study` → `{ok: true}`

- [ ] **Step 1: Viết test tấn công**, theo khuôn `jobs-slots.test.ts`:

```ts
test("chưa đăng nhập: cả ba API đều 401")
test("sai Origin khi PUT và DELETE: 403, không ghi, không xóa")
test("B không đọc, không ghi đè, không xóa được ô của A dù biết slot và version")
test("user_id trong body hay query bị bỏ qua")
test.each(["slot 21 ký tự", "box 39 ký tự", "box 45.001 ký tự", "version âm, lẻ, chữ"])("%s: 400")
test("version cũ: 409 stale, ô giữ nguyên; ô chưa có mà version khác 0: stale")
test("hai PUT song song cùng version: đúng một cái thành công")
test("ô thứ 33: full; đủ 32 ô vẫn ghi đè được; gửi song song không vượt 32")
test("tổng vượt 200.000 ký tự: full; gửi song song không vượt")
test("trần của Học và Tìm việc tính riêng: đầy bên này không chặn bên kia")
test("DELETE /api/study không xóa ô Tìm việc, và ngược lại")
test("xóa tài khoản: ô tiến độ mất, ô của người khác còn")
```

- [ ] **Step 2: Chạy, thấy hỏng.** `npx vitest run --project worker test/worker/study-slots.test.ts` → FAIL (404, chưa có bảng).
- [ ] **Step 3: Viết migration, tách `writeSlot`, viết `study.ts`, gắn route.**
- [ ] **Step 4: Chạy** `npx vitest run --project worker` → PASS, kể cả `jobs-slots` và `open-routes`.
- [ ] **Step 5: Phá thử ba chỗ**, mỗi chỗ phải có test đỏ: bỏ `user_id` khỏi điều kiện ghi; bỏ điều kiện `version`; bỏ `requireUser`.
- [ ] **Step 6: Chạy đủ** `npm test`, `npm run typecheck`, e2e đủ bộ. Commit `Tiến độ học: API ô mã hóa`. Mở PR A.

---

# PR B: gộp, đồng bộ, màn Học

Nhánh `feat/ban-sao-tien-do`, tách từ `origin/main` sau khi PR A gộp.

### Task 4: Gộp và nén

**Files:**
- Create: `src/study/copy.ts`
- Modify: `src/client/study.ts` (chỉ khi cần export `DAY_GOAL` cho `copy.ts` mà không tạo vòng import; khi đó dời hằng này sang `src/study/days.ts`)
- Test: `test/unit/study/copy.test.ts`

**Interfaces:**
- Produces:
  - `type Progress = { cards: States; levels: Record<string, Level>; days: string[]; today: { day: string; words: string[] } }`. `Study` là `Progress` cộng `userId`.
  - `mergeProgress(a: Progress, b: Progress): Progress`
  - `type LessonSlot = { v: 1; name: \`lesson:${string}\`; cards: CardRow[] }`, `type DaysSlot = { v: 1; name: "days"; days: string[]; today: Progress["today"] }`
  - `type CardRow = [id, level | null, stability, difficulty, scheduled_days, reps, lapses, learning_steps, state, due, last]`
  - `toSlots(progress: Progress, lessonOf: (id: string) => string | undefined): (LessonSlot | DaysSlot)[]`. Hàng xếp theo `id`, ngày xếp tăng dần, để cùng tiến độ thì cùng JSON.
  - `fromSlot(value: unknown, now: Date): Progress | "newer" | null`. `"newer"`: `v` lớn hơn 1, do app mới hơn ghi. `null`: sai khuôn.

Luật gộp: thẻ có `reps` lớn hơn thắng, rồi tới `last` lớn hơn, rồi tới chuỗi JSON lớn hơn. Độ nhớ đi theo thẻ thắng. Ngày lấy hợp. `today` cùng ngày thì hợp, khác ngày thì lấy ngày sau; hợp đủ `DAY_GOAL` từ thì ngày đó vào `days`.

- [ ] **Step 1: Viết test**

```ts
test("gộp 200 cặp ngẫu nhiên: đổi thứ tự, gộp ba bên, gộp với chính nó đều cho cùng kết quả")
test("Review Focus 1: từ đã ôn 8 lần, máy mới học lại 1 lần sau đó: giữ bản 8 lần và độ nhớ của nó")
test("server trả bản cũ: gộp xong bằng đúng bản trên máy")
test("máy sai giờ, last ở năm 2030, reps ít hơn: không thắng")
test("6 từ ở máy này, 4 từ khác ở máy kia, cùng ngày: hôm nay tính là đã học")
test("5 từ trùng nhau ở hai máy: không tính hai lần")
test("toSlots rồi fromSlot: tiến độ không đổi, kể cả từ chưa có độ nhớ")
test("chủ đề nào học hết với số lớn nhất cũng dưới 32.000 byte; 5 năm ngày học cũng vậy")
test("học hết mọi chủ đề: tổng ký tự mọi box dưới 200.000")
test("fromSlot: v = 2 → 'newer'; thiếu cards → null; một hàng hỏng → chỉ bỏ hàng đó; id '__proto__' không đụng tới Object.prototype")
test("ngày sai dạng hay sau ngày mai thì bỏ")
```

- [ ] **Step 2: Chạy, thấy hỏng.** `npx vitest run --project unit test/unit/study/copy.test.ts` → FAIL.
- [ ] **Step 3: Viết `copy.ts`.**
- [ ] **Step 4: Chạy lại** → PASS.
- [ ] **Step 5: Commit** `Tiến độ học: gộp hai máy và nén ô`

### Task 5: Đồng bộ

**Files:**
- Create: `src/client/studySync.ts`
- Test: `test/unit/study-sync.test.ts`

**Interfaces:**
- Consumes: `ensureStudyKey`, `STUDY_KEY_ELSEWHERE` (Task 2); `studySlot`, `sealStudySlot`, `openStudySlot` (Task 1); `mergeProgress`, `toSlots`, `fromSlot` (Task 4); API (Task 3)
- Produces:
  - `type SyncResult = { state: "saved" | "waiting" | "elsewhere" | "stale" | "unreadable"; remote: Progress | null }`. `remote` là phần đọc được từ server, để người gọi tự gộp.
  - `pullStudy(userId: string): Promise<Progress | null>`: chỉ đọc. Vault chưa có `studyKey` thì trả `null` và không gọi mạng.
  - `syncStudy(study: Study, lessonOf: (id: string) => string | undefined): Promise<SyncResult>`: không bao giờ ném lỗi. Một lúc chỉ một lượt chạy.
  - `restartCopy(study: Study, lessonOf): Promise<SyncResult>`: `DELETE /api/study` rồi `syncStudy`. Server hết ô thì `ensureStudyKey` tự được phép tạo khóa mới nếu chưa có.

Luật ghi: nội dung ghi = ô đang có trên server gộp với phần của máy, kể cả hàng có `id` máy không biết. Nội dung không đổi thì không `PUT`. 409 `stale` thì kéo lại từ đầu, tối đa 3 lượt. Ô mở được mà tên lạ thì để yên. Ô mang tên của ta mà không mở được hay sai khuôn thì không ghi đè, trả `unreadable`. Ô `"newer"` thì không ghi đè, trả `waiting`: máy cũ không được mời người dùng xóa dữ liệu của app mới.

- [ ] **Step 1: Viết test** với server giả trong bộ nhớ có `version` thật:

```ts
test("máy A học, máy B trống đồng bộ: B có đủ thẻ, độ nhớ, ngày")
test("A và B cùng ghi, B nhận 409: cuối cùng server có phần của cả hai")
test("đồng bộ lần hai không đổi gì: một GET, không PUT")
test("học thêm một từ: chỉ PUT ô chủ đề đó và ô ngày")
test("Review Focus 4: ô có từ và chủ đề máy này chưa biết: ghi xong vẫn còn")
test("server trả bản cũ hoặc danh sách trống: phần trên máy không mất")
test("một ô bị sửa: trả unreadable, không PUT ô đó, các ô khác vẫn đồng bộ")
test("ô do app mới hơn ghi (v = 2): không PUT ô đó, trả waiting")
test("mất mạng, 500, 409 full: trả waiting, không ném lỗi")
test("Review Focus 5: đổi tài khoản giữa GET và PUT: không PUT nào được gửi")
test("mọi thân request đã gửi không chứa mã từ, tên chủ đề, ngày học hay studyKey")
test("restartCopy: xóa ô cũ, đưa đủ tiến độ của máy lên")
```

- [ ] **Step 2: Chạy, thấy hỏng.** `npx vitest run --project unit test/unit/study-sync.test.ts` → FAIL.
- [ ] **Step 3: Viết `studySync.ts`.** Trước mỗi `PUT`, đọc lại vault và so `userId` với `study.userId`.
- [ ] **Step 4: Phá thử hai chỗ:** bỏ bước so `userId`; ghi phần của máy mà không gộp ô trên server. Mỗi chỗ phải có test đỏ.
- [ ] **Step 5: Chạy lại** → PASS. Commit `Tiến độ học: đồng bộ bản sao`

### Task 6: Màn Học

**Files:**
- Modify: `src/client/study.ts`, `src/client/screens/Study.tsx`
- Test: `e2e/study-copy-flow.spec.ts`

**Interfaces:**
- Consumes: `pullStudy`, `syncStudy`, `restartCopy` (Task 5)
- Produces: `StudyStore` thêm `copy: SyncResult["state"] | null`, `sync(lessonOf): void`, `restart(lessonOf): void`, `absorb(remote: Progress): void`

Khi nào đồng bộ:
- `useStudy` vừa mở, máy chưa có thẻ nào: gọi `pullStudy`, để lửa trên thanh dưới đúng ngay.
- Mở màn Học và bộ thẻ đã tải: `sync`.
- Bài học đóng lại, xong hay bỏ dở: `sync`.
- Đang trong bài: kết quả kéo về **không** gộp vào máy. Lượt đồng bộ lúc đóng bài sẽ kéo lại, nên không mất gì, và Hoàn tác vẫn trả đúng trạng thái cũ.
- Máy trống mà vault có `studyKey`: màn Học chờ kéo tối đa 5 giây rồi cho học.

Chữ, là một dòng `hint` dưới danh sách chủ đề:

| `copy` | Chữ |
|---|---|
| `null` | không hiện |
| `saved` | Đã lưu bản sao |
| `waiting` | Chưa lưu được bản sao. Sẽ thử lại lần sau. |
| `stale` | Mã đã đổi ở máy khác. Mở lại app, nhập mã mới. |
| `elsewhere` | Khóa bản sao đang ở máy khác. Mở Học trên máy đó một lần. + nút **Tạo bản sao mới** |
| `unreadable` | Không đọc được bản sao. + nút **Tạo bản sao mới** |

Nút hỏi lại trước khi làm: "Xóa bản sao cũ và lưu lại từ máy này? Từ chỉ có trong bản sao cũ sẽ mất." Thêm vào "Học thế nào?": "Tiến độ có bản sao mã hóa. Chỉ bạn mở được."

- [ ] **Step 1: Viết e2e**

```ts
test("đổi máy: máy 2 vào bằng mã khôi phục, thấy đúng số từ đã gặp và lửa, trước cả khi mở Học")
test("học ở máy 2 rồi mở lại Học ở máy 1: máy 1 có thêm từ")
test("Review Focus 2: kéo về chậm 3 giây, vào bài, trả lời một từ, Hoàn tác: từ đó về như chưa trả lời")
test("mất mạng: học xong một bài bình thường, hiện 'Chưa lưu được bản sao'; có mạng, mở lại Học: 'Đã lưu bản sao'")
test("ô bị sửa: hiện nút, bấm Tạo bản sao mới, đồng ý: 'Đã lưu bản sao', số từ không đổi")
test("dò .wrangler/e2e: không có mã từ, từ tiếng Đức đã học, mã chủ đề hay studyKey")
test("375 và 440 px, sáng và tối: dòng trạng thái và nút không tràn, nút cao ít nhất 44 px")
```

- [ ] **Step 2: Chạy, thấy hỏng.** `E2E_PORT=4191 npx playwright test study-copy-flow` → FAIL.
- [ ] **Step 3: Sửa `study.ts` và `Study.tsx`.**
- [ ] **Step 4: Chạy lại** → PASS, rồi `--repeat-each=4` để tìm test chập chờn.
- [ ] **Step 5: Phá thử:** gộp cả khi đang trong bài → test Review Focus 2 phải đỏ.
- [ ] **Step 6: Commit** `Học: tiến độ có bản sao, đổi máy không mất bài`

### Task 7: Kiểm tra cuối và bài học

**Files:**
- Create: `docs/learning/37-<tên>.md`
- Modify: `ios/UITests/Journey.swift` nếu dòng trạng thái làm lệch bước nào

- [ ] **Step 1: Viết bài 37.** Ba ý: vì sao mỗi loại dữ liệu một khóa; vì sao phép gộp không được lùi; bản mã vẫn lộ gì (lúc nào, bao nhiêu).
- [ ] **Step 2: Chạy đủ** `npm test`, `npm run typecheck`, e2e đủ bộ.
- [ ] **Step 3: `npm run iphone`** sáng và tối, xem ảnh màn Học theo `docs/tu-dong/iphone.md`.
- [ ] **Step 4: Mở PR B.** Mô tả ghi rõ mối đe dọa, điều không giấu được, và việc cần thử trên iPhone thật: đăng nhập ở máy thứ hai, xem tiến độ có đủ không.
