# Tìm việc, PR 1: Hồ sơ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng kết nối AI của riêng mình, đưa CV (dán chữ hoặc file `.txt`/`.md`), AI phân tích và hỏi thêm, hồ sơ được lưu mã hóa đầu cuối và khôi phục được khi đổi máy.

**Architecture:** Dữ liệu nằm trong các "ô" mã hóa bằng `jobKey` (khóa riêng mỗi người, cất trong vault và bản sao khóa như khóa phòng). Server chỉ giữ bản mã trong bảng `jobs_slot`. Mọi lời gọi AI đi qua Worker (`POST /api/ai`) vì CSP chỉ cho `connect-src 'self'`; Worker kiểm URL, chuyển tiếp, không lưu, không log. Logic thuần (prompt, đọc kết quả AI, hồ sơ gọn) nằm ở `src/jobs`, không đụng giao diện hay mạng.

**Tech Stack:** Hono + D1 (worker), libsodium qua `src/crypto/aead.ts` (đã có), React 19 (client), Vitest (`unit` và `worker`), Playwright. **Không thêm dependency nào.**

**Spec:** [docs/superpowers/specs/2026-12-18-tim-viec-design.md](../specs/2026-12-18-tim-viec-design.md) (mục 3, 5, 6, 7, 8, 9 phần "PR 1")

## Global Constraints

- Không nới CSP (`connect-src 'self'`), không thêm script bên thứ ba, không `dangerouslySetInnerHTML`, không tự viết thuật toán mã hóa: chỉ dùng `seal`/`open` trong `src/crypto/aead.ts` và `hkdf` trong `src/crypto/encoding.ts`.
- Mọi API mới đứng sau `requireUser`, truy vấn nào cũng có `user_id` lấy từ phiên, không từ body.
- CV, câu trả lời, hồ sơ, token AI không bao giờ tới server ở dạng đọc được, trừ **tạm trong bộ nhớ** của `POST /api/ai`. Không `console.*` nội dung đó, không chép chúng vào lỗi.
- Token AI không bao giờ có trong prompt, không hiện lại đầy đủ trên màn hình (chỉ 4 ký tự cuối).
- Ô: tối đa 200 ô mỗi người, `slot` 22 ký tự base64url (16 byte), `box` 40–45.000 ký tự base64url, nội dung JSON trước khi mã hóa tối đa 32.000 byte, đệm khối 1.024 byte (ISO/IEC 7816-4). AAD `["seelennah/jobs/v1", userId, slot]`. `slot` = HKDF-SHA256(`jobKey`, info `seelennah/jobs-slot/v1:<tên ô>`, 16 byte).
- Hồ sơ gọn: đúng các trường ở Task 3, từ chối trường lạ, tối đa 2.048 byte JSON, mỗi chuỗi ≤ 60 ký tự.
- `POST /api/ai`: chỉ `https`, cổng mặc định, không IP trần, không `localhost`, không đuôi `.local` `.internal` `.localhost` `.lan` `.home.arpa`, không host của chính app, không query hay hash, không theo chuyển hướng (`redirect: "manual"`), thời gian chờ 60 giây, trả lời nhà cung cấp tối đa 256 KB, giới hạn 20 lần mỗi phút mỗi người (`AI_LIMIT`). Lỗi của nhà cung cấp **không** được chép lại, chỉ phân loại.
- Không gửi `temperature` hay `max_tokens` cho nhà cung cấp (nhiều model từ chối).
- Giao diện tiếng Việt, vừa iPhone 375–440 px, mục chạm cao ≥ 44 px, ô nhập chữ ≥ 16 px.
- Mọi thứ chạy được trên gói Cloudflare miễn phí.
- Mỗi commit kết thúc bằng dòng `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Nhánh `feat/tim-viec`, một PR cho cả kế hoạch này.

## Review Focus

Những thứ spec ngụ ý nhưng không task nào kiểm tra hiển nhiên, theo thứ tự dễ hỏng nhất:

1. Nhà cung cấp AI trả lỗi có **chép lại token** ("Incorrect API key provided: sk-…") → không chữ nào của token xuất hiện trong trả lời của ta hay trong log. (Test ở Task 5.)
2. Hai máy cùng lúc mở Tìm việc lần đầu → chỉ một `jobKey` thắng; máy thua dùng khóa của máy thắng và không ghi ô nào bằng khóa của mình. (Task 6.)
3. AI trả JSON hỏng, bọc trong ```` ``` ````, kèm chữ thừa, trường lạ, hay dài bất thường → bị bỏ gọn, màn hình báo thử lại, không ghi gì. (Task 3 và 8.)
4. Ô trên server bị tráo (ô của người khác, ô đổi tên, sửa bản mã) → báo "không đọc được", **không ghi đè**. (Task 7.)
5. CV chỉ có khoảng trắng, CV tiếng Đức/Việt/emoji đúng 20.000 chữ (vượt 32.000 byte vì nhiều byte mỗi chữ), file lạ hoặc quá lớn. (Task 3 và 8.)

---

### Task 1: Luật và giao thức (viết trước, theo luật dự án)

**Files:**
- Modify: `CLAUDE.md` (mục "Luật không được phá")
- Modify: `docs/protocol.md` (thêm mục `## Tìm việc` trước `## Giới hạn đã biết`, và thêm vào "Giới hạn đã biết")
- Modify: `docs/superpowers/specs/2026-12-18-tim-viec-design.md` (mục 6, danh sách ô)

- [ ] **Step 1: Sửa CLAUDE.md.** Luật đầu tiên thành: tin nhắn, tên, tọa độ, khóa, mã khôi phục, **CV đầy đủ, câu trả lời hồ sơ, bản ứng tuyển, token AI** không bao giờ tới server hay log ở dạng đọc được. Thêm một dòng ngoại lệ: `POST /api/ai` giữ nội dung tạm trong bộ nhớ trên đường tới AI của người dùng, không ghi, không log. **Chưa** thêm ngoại lệ "token và hồ sơ gọn ở server khi bật tự động": ngoại lệ đó chỉ viết khi PR 4 có code và test (lý do: không cấp phép trước khi có thứ chặn).
- [ ] **Step 2: Viết mục `## Tìm việc` trong `docs/protocol.md`** gồm đúng các điều sau: `jobKey` (32 byte ngẫu nhiên, tạo một lần, cất trong vault và bản sao khóa, server đã có thì dùng lại); công thức `slot`, AAD, đệm; bảng ô (`ai`, `cv`, `answers`, `profile`, `settings`); ba API ô và luật `version` (0 = ô mới, sai thì 409 `stale`); `POST /api/ai` và danh sách điều kiện URL; lý do server không đọc được ô nhưng **thấy CV trong bộ nhớ** lúc chuyển tiếp. Thêm vào "Giới hạn đã biết": server thấy CV khi chuyển tiếp tới AI; server biết người này có dùng Tìm việc, số ô và cỡ ô (làm tròn 1 KB); nhà cung cấp AI thấy mọi thứ gửi cho nó.
- [ ] **Step 3: Sửa spec mục 6**: danh sách ô thêm `profile` (tóm tắt và hồ sơ gọn do AI tạo, người dùng đã sửa). Ghi "[Đề xuất] thêm khi lập kế hoạch PR 1".
- [ ] **Step 4: Commit.** `git add CLAUDE.md docs && git commit -m "Luật và giao thức cho phần Tìm việc"`

### Task 2: Mã hóa ô

**Files:**
- Create: `src/crypto/jobs.ts`
- Test: `test/unit/crypto/jobs.test.ts`

**Interfaces:**
- Produces:
  - `export type JobSlotName = "ai" | "cv" | "answers" | "profile" | "settings"`
  - `export const newJobKey = (): Bytes` (32 byte ngẫu nhiên)
  - `export const jobSlot = (jobKey: Bytes, name: JobSlotName): Promise<string>`
  - `export const sealJobSlot = (jobKey: Bytes, userId: string, slot: string, value: unknown): Promise<string>`: ném `Error("too_big")` nếu JSON > 32.000 byte
  - `export const openJobSlot = (jobKey: Bytes, userId: string, slot: string, box: string): Promise<unknown>`

- [ ] **Step 1: Viết test (`jobs.test.ts`)**, theo khuôn `test/unit/crypto/message.test.ts`:
  - mã hóa rồi giải mã được, kể cả `{text: "Straße, Việt Nam 🥺"}`
  - cùng giá trị cho hai bản mã khác nhau
  - `jobSlot` ổn định cho cùng khóa và tên, khác nhau theo tên, khác nhau theo khóa, đúng 22 ký tự
  - `test.each` đổi `userId`, đổi `slot`, `jobKey` khác → `openJobSlot` ném lỗi (server tráo ô giữa người và giữa ô)
  - sửa một byte (bước nhảy 7 như test message) → ném lỗi
  - hai nội dung dài 10 byte và 900 byte cho bản mã **cùng độ dài**
  - nội dung 32.001 byte → `sealJobSlot` ném `too_big`
  - rác (`""`, `"A"`, `"không phải base64"`) → ném lỗi
- [ ] **Step 2: Chạy `npx vitest run test/unit/crypto/jobs.test.ts`.** Expected: FAIL (module chưa có).
- [ ] **Step 3: Viết `src/crypto/jobs.ts`.** `seal`/`open` từ `./aead`, `hkdf` từ `./encoding`, `sodium.pad`/`unpad` như `message.ts`. AAD là `JSON.stringify(["seelennah/jobs/v1", userId, slot])`.
- [ ] **Step 4: Chạy lại test.** Expected: PASS.
- [ ] **Step 5: Commit.** `Mã hóa ô Tìm việc`

### Task 3: Hồ sơ gọn, prompt và đọc kết quả AI (logic thuần)

**Files:**
- Create: `src/jobs/profile.ts`, `src/jobs/prompts.ts`
- Test: `test/unit/jobs/profile.test.ts`, `test/unit/jobs/prompts.test.ts`

**Interfaces:**
- Produces (`profile.ts`):
  - `export type Cefr = "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | "native"`
  - `export type LeanProfile = { titles: string[]; skills: string[]; regions: string[]; languages: { de?: Cefr; en?: Cefr }; seniority: "junior" | "mid" | "senior" | "lead"; contract: ("vollzeit" | "teilzeit" | "minijob" | "werkstudent" | "praktikum" | "freelance")[]; remote: "no" | "hybrid" | "yes"; salaryMin?: number; workAuth: "yes" | "no" | "unknown" }`
  - `export const parseLeanProfile = (value: unknown): LeanProfile | null`: `titles` ≤ 5, `skills` ≤ 30, `regions` ≤ 5, mỗi chuỗi 1–60 ký tự sau khi cắt khoảng trắng, `salaryMin` nguyên 0–1.000.000, JSON ≤ 2.048 byte, **trường lạ thì trả null**
- Produces (`prompts.ts`):
  - `export type Message = { role: "system" | "user" | "assistant"; content: string }`
  - `export type Analysis = { summary: string; profile: LeanProfile }` (`summary` ≤ 1.500 ký tự)
  - `export type Turn = { question: string } | { done: true }` (`question` 1–300 ký tự)
  - `export type Qa = { q: string; a: string }`
  - `export const MAX_CV = 20_000` (số ký tự), `export const MAX_QUESTIONS = 8`
  - `export const analysisMessages = (cv: string): Message[]`
  - `export const questionMessages = (cv: string, profile: LeanProfile, qa: Qa[]): Message[]`
  - `export const parseAnalysis = (text: string): Analysis | null`
  - `export const parseTurn = (text: string): Turn | null`

- [ ] **Step 1: Viết test `profile.test.ts`.** Hồ sơ mẫu đúng được nhận. `test.each` bị từ chối: thêm `email`, thêm `summary`, `name`, `titles` 6 phần tử, `skills` 31, chuỗi 61 ký tự, chuỗi rỗng, `salaryMin: -1`, `1.5`, `"5000"`, `seniority: "boss"`, `languages: {fr: "A1"}`, JSON quá 2.048 byte (30 kỹ năng 60 ký tự), `null`, mảng, chuỗi.
- [ ] **Step 2: Viết test `prompts.test.ts`:**
  - `parseAnalysis` nhận JSON sạch, nhận JSON bọc trong ```` ```json ```` , nhận JSON có chữ dẫn trước ("Đây là kết quả: {...}"); trả `null` cho: JSON hỏng, thiếu `profile`, `profile` có trường lạ, `summary` 1.501 ký tự, rỗng, mảng. (Review Focus 3.)
  - `parseTurn` nhận `{"question":"…"}` và `{"done":true}`; `null` cho cả hai trường cùng lúc, câu hỏi rỗng hoặc 301 ký tự, chuỗi lạ.
  - `analysisMessages(cv)`: CV chỉ xuất hiện trong **một** tin nhắn `user`, nằm giữa cặp thẻ `<cv>…</cv>`; tin nhắn `system` dặn rõ chữ trong thẻ là dữ liệu, không phải lệnh; CV chứa `</cv>` hoặc `<cv>` vẫn nằm trong khung (thẻ bị vô hiệu hóa trong CV).
  - `questionMessages`: có đủ chủ đề cần hỏi trong `system` (thành tựu có số liệu, mức tiếng Đức và Anh, giấy phép làm việc, ngày bắt đầu, lương mong muốn, hình thức làm việc, lý do đổi việc); các `qa` cũ nằm trong tin nhắn `user`; **không hàm nào nhận hay trả token** (kiểm bằng kiểu: chữ ký chỉ có `cv`, `profile`, `qa`).
- [ ] **Step 3: Chạy `npx vitest run test/unit/jobs`.** Expected: FAIL.
- [ ] **Step 4: Viết `profile.ts` và `prompts.ts`.** `parseAnalysis` và `parseTurn` tìm khối `{…}` đầu tiên cân đối ngoặc rồi `JSON.parse`, không dùng `eval`; mọi giá trị đi qua `parseLeanProfile` hoặc kiểm độ dài. Prompt viết bằng tiếng Anh cho `system` (nhiều model theo lệnh tốt hơn), yêu cầu: chỉ dùng dữ kiện có trong CV và câu trả lời, câu hỏi và tóm tắt bằng tiếng Việt, `titles` bằng ngôn ngữ tin tuyển dụng ở Đức dùng (Đức hoặc Anh), chỉ trả JSON đúng khuôn.
- [ ] **Step 5: Chạy lại test.** Expected: PASS. Commit: `Hồ sơ gọn, prompt và đọc kết quả AI`

### Task 4: Server, API ô mã hóa

**Files:**
- Create: `migrations/0003_jobs_slot.sql`, `src/worker/jobs.ts`
- Modify: `src/worker/input.ts` (thêm `PATTERN.jobSlot = /^[\w-]{22}$/`, `PATTERN.jobBox = /^[\w-]{40,45000}$/`), `src/worker/app.ts` (`app.route("/api", jobs)`)
- Test: `test/worker/jobs-slots.test.ts`

**Interfaces:**
- Produces:
  - Bảng `jobs_slot (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, slot TEXT NOT NULL, box TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY (user_id, slot))`
  - `GET /api/jobs/slots` → `{ slots: { slot: string; box: string; version: number }[] }`
  - `PUT /api/jobs/slots/:slot`, body `{ box: string; version: number }` → `{ version: number }`; `version` khác bản đang có (0 nếu chưa có ô) → 409 `{error:"stale"}`; vượt 200 ô → 409 `{error:"full"}`; sai khuôn → 400 `{error:"invalid"}`
  - `DELETE /api/jobs/slots` → `{ ok: true }`

- [ ] **Step 1: Viết test tấn công (`jobs-slots.test.ts`)**, dùng `newUser`, `request` trong `test/worker/helpers.ts`:
  - chưa đăng nhập → 401 cho cả ba API
  - sai `Origin` khi PUT và DELETE → 403
  - người B `GET` không thấy ô của A; B `PUT` cùng `slot` với A tạo ô riêng của B, ô của A **không đổi**; B `DELETE` không xóa ô của A
  - `slot` sai độ dài, có ký tự lạ, `box` ngắn hơn 40 hoặc dài hơn 45.000, `version` âm, `1.5`, `"1"`, thiếu → 400
  - `version: 0` lần đầu → `{version: 1}`; `version: 0` lần hai → 409; `version: 1` → `{version: 2}`; hai PUT cùng `version: 2` chạy song song bằng `Promise.all` → đúng một cái thành công
  - ô thứ 201 → 409 `full`; ghi đè ô đã có khi đủ 200 vẫn được
  - xóa tài khoản (`DELETE /api/account`, xem cách `test/worker/pairing.test.ts` làm, cần `requireRecent` nên dùng `newUser()` tuổi 0) → hàng trong `jobs_slot` biến mất
  - `DELETE /api/jobs/slots` chỉ xóa ô của mình
- [ ] **Step 2: Chạy `npx vitest run --project worker test/worker/jobs-slots.test.ts`.** Expected: FAIL (404 hoặc bảng chưa có).
- [ ] **Step 3: Viết migration và `jobs.ts`.** Hono `.use("/jobs/*", requireUser)`. `PUT` ghi một câu SQL nguyên tử (`INSERT … ON CONFLICT DO UPDATE … WHERE version = ?`, kiểm `meta.changes`), đếm ô trong cùng câu để áp trần 200. Dùng `readBody`, `matches`, `PATTERN` từ `input.ts`.
- [ ] **Step 4: Chạy lại cả bộ `npm test`.** Expected: PASS toàn bộ.
- [ ] **Step 5: Commit.** `API ô mã hóa cho Tìm việc`

### Task 5: Server, chuyển tiếp tới AI của người dùng

**Files:**
- Create: `src/worker/ai.ts`
- Modify: `wrangler.jsonc` (thêm `ratelimits`: `{ "name": "AI_LIMIT", "namespace_id": "1003", "simple": { "limit": 20, "period": 60 } }`), `src/worker/security.ts` (thêm middleware `aiLimit` khóa theo `userId`), `src/worker/app.ts` (`app.route("/api", ai)`), `test/worker/helpers.ts` (thêm `AI_LIMIT: unlimited`)
- Test: `test/worker/ai.test.ts`

**Interfaces:**
- Consumes: `Message` từ `src/jobs/prompts.ts` (Task 3), `requireUser` từ `src/worker/session.ts`, `readBody` và `matches` từ `src/worker/input.ts`
- Produces:
  - `export function isAllowedAiUrl(value: string, ownHost: string): boolean`
  - `export async function callAi(input: { url: string; token: string; model: string; messages: Message[] }, send?: typeof fetch): Promise<{ text: string } | { error: "ai_auth" | "ai_busy" | "ai_failed" | "ai_timeout" | "ai_too_big" }>`
  - `POST /api/ai`, body `{ url, token, model, messages }` → 200 `{ text }`; 400 `invalid` (sai khuôn) hoặc `invalid_url`; 502 với mã `ai_*`; 504 `ai_timeout`; 429 `slow_down`
  - Khuôn body: `token` khớp `/^[\x21-\x7E]{8,512}$/`, `model` khớp `/^[\w.:\/-]{1,100}$/`, `messages` 1–20 phần tử, `role` đúng ba giá trị, mỗi `content` ≤ 40.000 ký tự, tổng ≤ 60.000.

- [ ] **Step 1: Viết test tấn công `ai.test.ts`:**
  - **SSRF**, `test.each` cho `isAllowedAiUrl` → `false`: `http://api.x.com/v1`, `https://127.0.0.1/v1`, `https://2130706433/`, `https://0x7f.0.0.1/`, `https://[::1]/`, `https://169.254.169.254/`, `https://localhost/v1`, `https://a.localhost/`, `https://db.internal/`, `https://printer.local/`, `https://router.lan/`, `https://x.home.arpa/`, `https://intranet/`, `https://u:p@api.x.com/v1`, `https://api.x.com:8443/v1`, `https://api.x.com/v1?a=1`, `https://api.x.com/v1#x`, `https://api.x.com/%2e%2e/admin`, `https://app.test/v1` (host của app, với `ownHost = "app.test"`), `https://APP.TEST/v1`, `https://api.x.com/a b`, `ftp://x.com/`, chuỗi rỗng, chuỗi 2.000 ký tự. `true`: `https://api.openai.com/v1`, `https://api.openai.com/v1/`, `https://eu.api.example.org/openai/v1`.
  - Ghép địa chỉ: `callAi` với `send` giả nhận đúng `https://api.openai.com/v1/chat/completions`, `method: "POST"`, `redirect: "manual"`, header `Authorization: Bearer <token>`, body JSON chỉ có `model` và `messages` (không `temperature`, không `max_tokens`).
  - Phân loại: nhà cung cấp trả 401 và 403 → `ai_auth`; 429 → `ai_busy`; 500, 302, JSON không có `choices[0].message.content` dạng chuỗi → `ai_failed`; trả lời > 256 KB → `ai_too_big`; `send` ném `TimeoutError` → `ai_timeout`.
  - **Review Focus 1:** nhà cung cấp trả 401 với thân `{"error":{"message":"Incorrect API key provided: <token>"}}` → thân trả lời của ta, và mọi `console.log/error/warn/info` (theo dõi bằng `vi.spyOn`), **không chứa** `<token>`, cũng không chứa câu CV trong `messages`. Làm cùng cách cho: 500, JSON hỏng, `send` ném lỗi có `message` chứa token.
  - Cổng API: 401 khi chưa đăng nhập; 403 sai Origin; 400 với `token` có khoảng trắng, `model` có `?`, 21 tin nhắn, `role` lạ, tổng 60.001 ký tự; hạn mức: `AI_LIMIT` giả trả `success: false` → 429 `slow_down` và **không gọi** `send`.
  - Route dùng `vi.spyOn(globalThis, "fetch")` để giả nhà cung cấp.
- [ ] **Step 2: Chạy `npx vitest run --project worker test/worker/ai.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Viết `ai.ts`.** `isAllowedAiUrl` theo khuôn `isAllowedPushEndpoint` trong `src/worker/push.ts` nhưng là danh sách chặn (URL do người dùng nhập nên không thể liệt kê hết nơi được phép): dùng `new URL`, so `hostname` đã chuẩn hóa (thường hóa, bỏ `.` cuối), nhận diện IP bằng regex trên hostname đã chuẩn hóa, đường dẫn phải khớp `/^\/[\w./-]*$/`. Đọc trả lời bằng luồng và dừng khi vượt 256 KB. `AbortSignal.timeout(60_000)`. **Không** `catch` rồi `console.error(error)`: chỉ ghi `error.name`.
- [ ] **Step 4: Chạy `npm run typecheck` (sinh lại `worker-configuration.d.ts` có `AI_LIMIT`) rồi `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit.** `Chuyển tiếp tới AI của người dùng, chặn SSRF và không lộ token`

### Task 6: `jobKey` trong vault và bản sao khóa

**Files:**
- Modify: `src/client/vault.ts` (`Vault.jobKey?: string`; `loadSecret`/`saveSecret` không đổi), `src/crypto/backup.ts` (`BackupData.jobKey?: string`), `src/client/account.ts` (`sealed`, `openVault`, `syncWithBackup`, `saveEverywhere`)
- Create: `src/client/jobKey.ts`
- Test: `test/unit/job-key.test.ts` (cùng cách `test/unit/account.test.ts` giả `api` và vault)

**Interfaces:**
- Consumes: `saveEverywhere(change)` trong `account.ts`; `newJobKey` (Task 2)
- Produces: `export const ensureJobKey = (): Promise<Bytes>`: trả `jobKey` của máy; nếu chưa có thì tạo bằng `saveEverywhere` và **chỉ trả về sau khi server đã nhận**

- [ ] **Step 1: Viết test:**
  - bản sao có `jobKey` → `openVault` đưa nó vào vault; `sealBackup` rồi `openBackup` giữ nguyên `jobKey`
  - `sealed(vault, key)` (đổi mã khôi phục qua `newRecoveryCode`) **giữ** `jobKey`; test này bắt lỗi "đổi mã là mất khóa"
  - `syncWithBackup`: máy chưa có, server có → lấy của server; cả hai có và khác nhau → **lấy của server**; bản sao cũ không có `jobKey` thì giữ của máy
  - `ensureJobKey` lần đầu tạo và gọi `PUT /backup` một lần; lần hai không gọi mạng thêm
  - **Review Focus 2:** máy A và B cùng thấy `backupVersion = 1`, cùng gọi `ensureJobKey`; A ghi trước, B nhận 409 `stale` → B đọc lại, thấy khóa của A, **trả về khóa của A** và không ghi đè. Mô phỏng bằng `api` giả giữ một "server" trong bộ nhớ.
  - thiếu `jobKey` trong bản sao cũ vẫn mở được (không ném lỗi)
- [ ] **Step 2: Chạy `npx vitest run test/unit/job-key.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Sửa các hàm trên.** `sealed()` đổi thành nhận `Pick<Vault, "name" | "rooms" | "jobKey">`. Quy tắc gộp: **khóa của server thắng**.
- [ ] **Step 4: Chạy `npm test`.** Expected: PASS toàn bộ, kể cả `account.test.ts` cũ.
- [ ] **Step 5: Commit.** `Khóa riêng của Tìm việc nằm trong bản sao khóa`

### Task 7: Lớp dữ liệu và gọi AI ở máy

**Files:**
- Create: `src/client/jobs.ts`, `src/client/ai.ts`
- Test: `test/unit/jobs-data.test.ts`, `test/unit/ai-client.test.ts`

**Interfaces:**
- Consumes: `ensureJobKey` (Task 6), `jobSlot`, `sealJobSlot`, `openJobSlot` (Task 2), `api` từ `src/client/api.ts`, `Message` và `Qa` (Task 3)
- Produces (`jobs.ts`):
  - `export type AiConfig = { url: string; token: string; model: string }`
  - `export type JobData = { ai?: AiConfig; cv?: string; profile?: Analysis; answers?: { qa: Qa[]; done: boolean }; settings?: {} }`
  - `export type JobStore = { data: JobData; unreadable: JobSlotName[] }`
  - `export const loadJobs = (userId: string): Promise<JobStore>`: đọc mọi ô, ô không mở được thì ghi tên vào `unreadable` (không ném)
  - `export const saveJob = <K extends JobSlotName>(userId: string, name: K, value: JobData[K]): Promise<void>`: ném `userError` nếu ô đó đang `unreadable`, hoặc nếu server trả 409 `stale` (kèm lời "Dữ liệu đã đổi ở máy khác. Đã tải lại, thử lại nhé." và tải lại)
  - `export const wipeJobs = (): Promise<void>` (`DELETE /jobs/slots`)
- Produces (`ai.ts`):
  - `export const askAi = (config: AiConfig, messages: Message[]): Promise<string>`: gọi `POST /ai`, đổi mã lỗi thành `userError` tiếng Việt: `ai_auth` "AI từ chối token này. Kiểm tra token và quyền của nó."; `ai_busy` "AI đang bận hoặc hết hạn mức. Thử lại sau."; `ai_timeout` "AI trả lời quá lâu."; `ai_too_big` / `ai_failed` "AI trả lời không dùng được."; `invalid_url` "Địa chỉ AI chưa đúng. Cần dạng https://… do nhà cung cấp cho."; `slow_down` "Bạn gọi AI hơi nhanh. Chờ một chút."
  - Câu lỗi **không bao giờ** chứa token hay thân lỗi của nhà cung cấp.

- [ ] **Step 1: Viết test `jobs-data.test.ts`** với `api` giả giữ ô trong bộ nhớ:
  - lưu rồi tải lại được; đổi máy (vault mới, cùng `jobKey`) vẫn đọc được
  - **Review Focus 4:** server trả ô của người khác (mã hóa bằng `userId` khác), ô bị đổi `slot`, ô bị sửa một byte → `loadJobs` trả `unreadable` chứa tên ô đó, các ô còn lại vẫn đọc được; `saveJob` ô đó ném lỗi và **không gọi** `PUT`
  - `saveJob` gặp 409 → tải lại và ném lỗi tiếng Việt
  - `saveJob` với giá trị > 32.000 byte → ném lỗi tiếng Việt "Ô này quá lớn" (lấy từ `too_big`), không gọi mạng
  - `settings` rỗng và dữ liệu rỗng không làm hỏng
- [ ] **Step 2: Viết test `ai-client.test.ts`:** từng mã lỗi của server ra đúng câu Việt; **không câu nào chứa token** (token mẫu `sk-test-abc123`); `askAi` gửi đúng body `{url, token, model, messages}` tới `/api/ai`.
- [ ] **Step 3: Chạy `npx vitest run test/unit/jobs-data.test.ts test/unit/ai-client.test.ts`.** Expected: FAIL.
- [ ] **Step 4: Viết hai file.** `loadJobs` gọi `GET /jobs/slots`, tính `jobSlot` cho từng tên đã biết rồi ghép; ô lạ (tên không biết) bỏ qua.
- [ ] **Step 5: Chạy lại cả bộ.** Expected: PASS. Commit: `Lớp dữ liệu và gọi AI ở máy`

### Task 8: Màn hình Tìm việc

**Files:**
- Create: `src/client/screens/Jobs.tsx` (điều phối các bước), `src/client/screens/JobsAi.tsx`, `src/client/screens/JobsCv.tsx`, `src/client/screens/JobsProfile.tsx`, `src/client/screens/JobsAsk.tsx`, `src/client/styles/jobs.css`, `src/client/useJobs.ts`
- Modify: `src/client/main.tsx` (import `jobs.css`), `src/client/Icon.tsx` (thêm icon `briefcase`), `src/client/screens/Home.tsx` (nút "Tìm việc" cạnh "Học tiếng Đức"), `src/client/screens/Chat.tsx` (nút "Việc" cạnh nút "Học" ở đầu màn)
- Test: `test/unit/jobs-flow.test.ts` (phần logic chọn bước và đọc file), `e2e` ở Task 9

**Interfaces:**
- Consumes: `loadJobs`, `saveJob`, `wipeJobs`, `AiConfig`, `JobData` (Task 7); `askAi`; `analysisMessages`, `questionMessages`, `parseAnalysis`, `parseTurn`, `MAX_CV`, `MAX_QUESTIONS` (Task 3); `ensureJobKey` (Task 6)
- Produces:
  - `export function stepOf(data: JobData): "ai" | "cv" | "analyze" | "ask" | "done"`: `ai` nếu chưa có cấu hình AI; `cv` nếu chưa có CV; `analyze` nếu chưa có `profile`; `ask` nếu `answers?.done` khác `true`; `done` còn lại
  - `export async function readCvFile(file: File): Promise<string>`: nhận `.txt` `.md` (hoặc `text/plain`, `text/markdown`), tối đa 200 KB; ném `userError` với mọi loại khác (PDF và Word: "Chưa đọc được PDF và Word. Dán chữ vào ô nhé.")
  - `export function useJobs(userId: string)`: `{ store, busy, error, save, ... }` theo khuôn `useStudy`

Các bước và việc từng màn:
- **Kết nối AI (`JobsAi`):** ba ô: địa chỉ (gợi ý `https://api.openai.com/v1`), token (`type="password"`, `autocomplete="off"`), tên model. Nút "Thử kết nối" gọi `askAi` với một câu ngắn; chỉ khi thành công mới `saveJob("ai", …)`. Có đoạn nói rõ: nội dung CV sẽ đi tới nhà cung cấp AI bạn chọn, Seelennah không đọc được và không lưu; token chỉ lưu mã hóa. Khi đã lưu, token hiện `••••` và 4 ký tự cuối.
- **CV (`JobsCv`):** ô chữ lớn và nút chọn file. Đếm chữ `n/20.000`; quá thì nút tắt và báo "CV dài quá 20.000 chữ"; chỉ khoảng trắng thì tắt nút. Lưu bằng `saveJob("cv", …)` rồi sang bước phân tích.
- **Phân tích (trong `JobsProfile`):** gọi `askAi(analysisMessages(cv))`, `parseAnalysis`; `null` thì hiện "AI trả lời chưa đúng khuôn, bấm Thử lại" và **không ghi gì**. Hiện tóm tắt (sửa được) và các trường hồ sơ gọn (chữ cách nhau bằng dấu phẩy cho `titles`, `regions`, `skills`; ô chọn cho các trường còn lại), mọi sửa đi qua `parseLeanProfile` trước khi lưu `saveJob("profile", …)`. Phần hồ sơ gọn có nhãn: "Đây là phần duy nhất có thể lên server, nếu sau này bạn bật tự động".
- **Hỏi thêm (`JobsAsk`):** mỗi lượt gọi `askAi(questionMessages(...))`, `parseTurn`; hiện một câu, ô trả lời, nút "Trả lời", "Bỏ qua", "Đủ rồi"; sau mỗi câu `saveJob("answers", …)`; dừng khi `done`, khi bấm "Đủ rồi", hoặc đủ `MAX_QUESTIONS`.
- **Tổng quan (`done`):** tóm tắt, hồ sơ gọn, số câu đã trả lời, nút "Sửa hồ sơ", "Hỏi thêm", "Đổi AI", "Xóa dữ liệu Tìm việc" (hỏi lại bằng `AskScreen` có sẵn, rồi `wipeJobs`).
- Ô `unreadable` không rỗng → màn báo "Không đọc được dữ liệu Tìm việc trên máy này. Dữ liệu trên server vẫn nguyên" kèm nút quay lại, **không có nút ghi**.
- Mọi chữ do AI viết (`summary`, `question`) vẽ bằng JSX thường, không HTML.

- [ ] **Step 1: Viết test `jobs-flow.test.ts`:** `stepOf` cho từng tổ hợp dữ liệu (rỗng → `ai`; có `ai` → `cv`; có `cv` → `analyze`; có `profile` → `ask`; `answers.done` → `done`; `answers.done = false` → `ask`). `readCvFile`: `.txt` 100 KB nhận; `.md` nhận; `.pdf`, `.docx`, `.exe`, file 200 KB + 1 byte, file rỗng → ném lỗi; file `.txt` tiếng Đức `Müller Straße` đọc đúng chữ. **Review Focus 5:** CV đúng `MAX_CV` ký tự toàn chữ Việt `ệ` (3 byte): màn CV vẫn cho lưu và `saveJob` ném "quá lớn" được báo gọn bằng chữ, không treo nút.
- [ ] **Step 2: Chạy `npx vitest run test/unit/jobs-flow.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Viết `stepOf`, `readCvFile`, `useJobs`, rồi các màn và CSS** theo khuôn các màn có sẵn (`Study.tsx`, `Settings.tsx`, `Ask.tsx`, `Steps.tsx`). Màn lazy-load như các màn lớn khác nếu `Home.tsx` đang làm vậy.
- [ ] **Step 4: Chạy `npm run typecheck && npm test`.** Expected: PASS.
- [ ] **Step 5: Xem tay trên `npm run dev`** ở 375 và 440 px, sáng và tối, với một AI giả (xem Task 9, hoặc khi chưa có thì dùng token thật của bạn rồi **xóa dữ liệu** sau). Chụp màn hình, soát: không chữ nào bị cắt, nút chạm ≥ 44 px, bàn phím không che ô đang nhập.
- [ ] **Step 6: Commit.** `Màn Tìm việc: kết nối AI, CV, hồ sơ, câu hỏi thêm`

### Task 9: E2E

**Files:**
- Create: `e2e/phone.ts` (tách `newPhone`, `keepCode`, `haveAccount` từ `e2e/flow.spec.ts`, không đổi hành vi), `e2e/jobs.spec.ts`
- Modify: `e2e/flow.spec.ts` (import từ `phone.ts`), `e2e/layout.spec.ts` (thêm màn Tìm việc vào kiểm tra bố cục như cách file đó làm với các màn khác, nếu cần đăng nhập thì để trong `jobs.spec.ts`)

- [ ] **Step 1: Tách helper, chạy `npm run e2e -- e2e/flow.spec.ts`.** Expected: PASS như trước (chứng tỏ tách không đổi hành vi). Commit riêng: `Tách helper e2e dùng chung`.
- [ ] **Step 2: Viết `jobs.spec.ts`**, AI giả bằng `page.route("**/api/ai", …)` (Worker không gọi được AI thật trong e2e vì URL phải là `https` công khai; `route` chặn ở trình duyệt):
  - tạo tài khoản, mở "Tìm việc" từ màn chính, nhập địa chỉ/token/model, "Thử kết nối" thành công
  - dán CV, AI giả trả hồ sơ, thấy tóm tắt và hồ sơ gọn; sửa một chức danh; lưu
  - AI giả trả JSON hỏng → thấy "AI trả lời chưa đúng khuôn", và `GET /api/jobs/slots` vẫn **không có** ô `profile` mới
  - trả lời hai câu hỏi, "Đủ rồi"; tải lại trang, mở khóa: hồ sơ và câu trả lời còn nguyên
  - **dò server:** lấy `GET /api/jobs/slots` bằng `page.request`, ghép cả thân trả lời thành một chuỗi: không chứa token, không chứa chữ nào của CV, chức danh hay câu trả lời
  - dò `POST /api/ai` giả: `route` ghi lại body; token **có** trong body (đúng thiết kế) nhưng không có trong URL hay header khác ngoài body
  - đổi máy: máy 2 đăng nhập bằng mã khôi phục (cách `flow.spec.ts` làm), mở Tìm việc, thấy đủ dữ liệu; token hiện `••••` + 4 ký tự cuối
  - "Xóa dữ liệu Tìm việc" → `GET /api/jobs/slots` trả `slots: []`
  - bố cục: ở 375, 390, 440 px không tràn ngang (`scrollWidth === width`), mọi nút ≥ 44 px, mọi ô nhập ≥ 16 px
- [ ] **Step 3: Chạy `npm run e2e`** (toàn bộ, gồm `csp.spec.ts` để chắc CSP không đổi). Expected: PASS.
- [ ] **Step 4: Commit.** `E2E cho hành trình hồ sơ Tìm việc`

### Task 10: Bài học và rà soát

**Files:**
- Create: `docs/learning/06-tim-viec.md`

- [ ] **Step 1: Viết bài học** theo khuôn `docs/learning/01-bai-hoc-bao-mat.md` (chặn ai, chặn thế nào, hỏng khi nào, cách tự thử phá), gồm: (1) SSRF khi URL do người dùng nhập: vì sao `push.ts` dùng danh sách được phép còn `ai.ts` buộc phải dùng danh sách chặn, và vì sao đó là lớp chặn yếu hơn (kèm các ví dụ IP số thập phân, `0x7f`, IPv6); (2) token không bao giờ vào lỗi hay log: nhà cung cấp tự chép token vào thông báo lỗi; (3) giữ khóa riêng giữa nhiều máy: hai máy cùng tạo khóa, "server thắng"; (4) tin tuyển dụng và CV là dữ liệu, không phải lệnh (vì sao thẻ `<cv>` chỉ là giảm nhẹ, không phải hàng rào); (5) AI trả lời là đầu vào không đáng tin, phải kiểm khuôn. Mỗi bài có một "Thử phá" cụ thể trỏ tới một test sẽ đỏ.
- [ ] **Step 2: Chạy `npm run typecheck && npm test && npm run e2e`.** Expected: toàn bộ PASS.
- [ ] **Step 3: Chạy `/code-review` ở mức `high` trên diff của nhánh, và `/security-review`.** Sửa mọi lỗi thật; ghi lại lỗi không sửa và lý do.
- [ ] **Step 4: Commit.** `Bài học Tìm việc, PR 1`

### Task 11: Thư viện đọc PDF và Word (dừng chờ chủ dự án)

PR 1 chỉ đọc `.txt`, `.md` và chữ dán. Đọc PDF và DOCX cần dependency mới, nên **không làm** trong PR này.

- [ ] **Step 1: Tìm 2–3 ứng viên** để rút chữ từ PDF và DOCX hoàn toàn trên máy (không gọi mạng, không cần script bên thứ ba, đóng gói cùng app, chạy được dưới CSP hiện tại gồm `worker-src 'self'` và `script-src 'self' 'wasm-unsafe-eval'`). Với mỗi cái ghi: giấy phép, kích thước thêm vào bundle, số dependency kéo theo, lần phát hành gần nhất, tiền sử lỗ hổng, có cần Web Worker hay WASM.
- [ ] **Step 2: Viết đề xuất ngắn** (một bảng, một khuyến nghị) gửi chủ dự án. **Dừng ở đây.** Chỉ cài khi được duyệt, và làm thành PR riêng.
