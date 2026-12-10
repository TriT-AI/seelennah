# Giai đoạn 0: Nền, Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App trống chạy trên Cloudflare với CI và CSP, kèm trang thử nghiệm để biết passkey, QR, vị trí và thông báo có chạy trên iPhone thật hay không.

**Architecture:** Một Cloudflare Worker phục vụ file tĩnh của React và API Hono tại `/api/*`. Trang `/lab` và API `/api/lab/*` chỉ để thử thiết bị, khóa bằng `LAB_TOKEN`, và bị xóa ở cuối giai đoạn.

**Tech Stack:** TypeScript, React 19, Vite 8, Hono 5, Wrangler 4, Durable Objects, Vitest 4.1, Playwright, SimpleWebAuthn 14, jsQR.

**Spec:** [2026-12-10-couple-app-design.md](../specs/2026-12-10-couple-app-design.md)

## Global Constraints

- Mọi thứ chạy trên gói free; mỗi request tối đa 10 ms CPU.
- Hỗ trợ từ iOS 18, chiều rộng 375 đến 440 px, nút tối thiểu 44 px, chữ ô nhập 16 px, có sáng và tối.
- Giao diện tiếng Việt.
- CSP không cho script bên thứ ba hay inline. `wasm-unsafe-eval` chỉ thêm khi có libsodium (giai đoạn 1).
- Không ghi log tọa độ, token hay bản mã. Bí mật không vào git, không in ra màn hình.
- Vitest giữ ở `^4.1` vì `@cloudflare/vitest-pool-workers` 0.23 chưa hỗ trợ Vitest 5.
- Làm trên nhánh `phase-0`. Email commit là email noreply đã đặt trong cấu hình repo.
- Việc cần tài khoản của chủ dự án (Cloudflare, GitHub public, secret) được đánh dấu **[BẠN]**; AI dừng lại chờ.

## Review Focus

1. **Từ chối quyền vị trí hoặc hết giờ:** hiện hướng dẫn mở lại, không treo ở "Đang tìm". (Task 5)
2. **Từ chối camera hoặc không có camera:** hiện lý do, trang vẫn dùng được. (Task 5)
3. **Hủy Face ID giữa chừng:** hiện "Bạn đã hủy", bấm lại được ngay. (Task 6)
4. **Mở trong Safari thay vì màn hình chính:** nút thông báo giải thích phải thêm app vào màn hình chính. (Task 7)
5. **URL lạ:** trang lạ mở app; `/api/` lạ trả JSON 404, không trả HTML. (Task 1)

## Cấu trúc file

```text
src/worker/index.ts      điểm vào Worker, export LabDO
src/worker/app.ts        ứng dụng Hono, gắn middleware và route
src/worker/security.ts   header và kiểm tra Origin
src/worker/lab/          token, passkey, push, LabDO (xóa ở Task 8)
src/client/main.tsx, App.tsx, styles.css, platform.ts
src/client/lab/          giao diện thử nghiệm (xóa ở Task 8)
public/_headers          CSP cho file tĩnh
public/manifest.webmanifest, sw.js, icons/
test/worker/, test/unit/, e2e/
.github/                 CI, CodeQL, Dependabot
docs/learning/           bài học từng giai đoạn
```

---

### Task 1: Khung app và API sức khỏe

**Files:**
- Create: `package.json`, `.gitignore`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `wrangler.jsonc`, `index.html`, `src/worker/index.ts`, `src/worker/app.ts`, `src/client/main.tsx`, `src/client/App.tsx`
- Test: `test/worker/health.test.ts`

**Interfaces:**
- Produces: `app: Hono<{ Bindings: Env }>` từ `src/worker/app.ts`; lệnh npm `dev`, `build`, `preview`, `typecheck`, `test`, `e2e`.

- [ ] **Step 1: Tạo nhánh và cài gói**

```bash
git switch phase-0 2>/dev/null || git switch -c phase-0
npm init -y
npm i react react-dom hono
npm i -D typescript vite @vitejs/plugin-react wrangler @cloudflare/vite-plugin 'vitest@^4.1' @cloudflare/vitest-pool-workers @playwright/test @types/react @types/react-dom
```

`.gitignore` gồm `node_modules`, `dist`, `.wrangler`, `.dev.vars*`, `.env*`, `test-results`, `playwright-report`, `.DS_Store`.

- [ ] **Step 2: Cấu hình**

`wrangler.jsonc`: `name: "seelennah"`, `main: "src/worker/index.ts"`, `compatibility_date: "2026-12-01"`, `observability.enabled: false`, `assets: { not_found_handling: "single-page-application", run_worker_first: ["/api/*"] }`. Kiểu `Env` sinh bằng `wrangler types`.

`vitest.config.ts` có hai project: `worker` (`test/worker`, chạy trong workerd theo tài liệu hiện tại của pool-workers) và `unit` (`test/unit`, Node). `package.json` đặt `"private": true`, `"type": "module"`, `"license": "AGPL-3.0-only"`; `preview` chạy bản đã build ở cổng 4173.

- [ ] **Step 3: Viết test**

```ts
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";

test("health trả ok", async () => {
  const res = await app.request("https://app.test/api/health", {}, env);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

test("API lạ trả JSON 404", async () => {
  const res = await app.request("https://app.test/api/khong-co", {}, env);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});
```

- [ ] **Step 4: Chạy `npm test`.** Expected: FAIL vì chưa có `app`.
- [ ] **Step 5: Viết `app` trong `app.ts`** với `GET /api/health` và `notFound`; `App.tsx` hiện tiêu đề "Seelennah".
- [ ] **Step 6: Chạy `npm test && npm run typecheck && npm run build`.** Expected: tất cả qua.
- [ ] **Step 7: Commit** `feat: scaffold worker and client`

---

### Task 2: CSP và kiểm tra Origin

**Files:**
- Create: `src/worker/security.ts`, `public/_headers`, `playwright.config.ts`, `docs/learning/00-nen.md`
- Modify: `src/worker/app.ts`
- Test: `test/worker/security.test.ts`, `e2e/csp.spec.ts`

**Interfaces:**
- Produces: `apiHeaders: MiddlewareHandler`, `requireSameOrigin: MiddlewareHandler`, áp cho mọi `/api/*`. Playwright project `webkit` dùng `baseURL http://localhost:4173`, tự chạy `npm run build && npm run preview`.

- [ ] **Step 1: Viết test tấn công cho API**

```ts
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";

const post = (headers: Record<string, string>) =>
  app.request("https://app.test/api/health", { method: "POST", headers }, env);

test.each([
  ["trang lạ", { Origin: "https://evil.test" }],
  ["tên miền gần giống", { Origin: "https://app.test.evil.test" }],
  ["origin null", { Origin: "null" }],
  ["thiếu origin", {}],
])("chặn POST: %s", async (_name, headers) => {
  expect((await post(headers as Record<string, string>)).status).toBe(403);
});

test("POST cùng origin đi tiếp", async () => {
  expect((await post({ Origin: "https://app.test" })).status).toBe(404);
});

test("API có header an toàn", async () => {
  const res = await app.request("https://app.test/api/health", {}, env);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
});
```

- [ ] **Step 2: Viết test tấn công trên trình duyệt** (`e2e/csp.spec.ts`)

```ts
import { expect, test } from "@playwright/test";

test("CSP chặn script inline", async ({ page }) => {
  await page.goto("/");
  const blocked = await page.evaluate(() => new Promise<boolean>((resolve) => {
    document.addEventListener("securitypolicyviolation", () => resolve(true), { once: true });
    const s = document.createElement("script");
    s.textContent = "window.hacked = true";
    document.body.append(s);
    setTimeout(() => resolve(false), 1000);
  }));
  expect(blocked).toBe(true);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

test("URL lạ vẫn mở app", async ({ page }) => {
  await page.goto("/duong-dan-la");
  await expect(page.getByRole("heading", { name: "Seelennah" })).toBeVisible();
});
```

- [ ] **Step 3: Chạy `npx playwright install webkit chromium && npm test; npm run e2e`.** Expected: test Origin, header và CSP FAIL; test URL lạ PASS.
- [ ] **Step 4: Viết middleware.** `requireSameOrigin`: với method khác `GET`/`HEAD`, `Origin` phải bằng `new URL(c.req.url).origin`, nếu không trả 403 `{ error: "bad_origin" }`.
- [ ] **Step 5: Viết `public/_headers`**

```text
/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'; media-src 'self' blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  Permissions-Policy: geolocation=(self), camera=(self), microphone=()
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Strict-Transport-Security: max-age=31536000
```

- [ ] **Step 6: Chạy `npm test && npm run e2e`.** Expected: PASS.
- [ ] **Step 7: Bài học.** Trong `docs/learning/00-nen.md`, viết phần "CSP" và "Origin", mỗi phần ba ý: chặn ai, bằng cách nào, hỏng khi nào. **[BẠN]** thử xóa `script-src 'self'` rồi thêm `'unsafe-inline'`, chạy e2e, xem test nào đỏ, rồi trả lại.
- [ ] **Step 8: Commit** `feat: add CSP and same-origin checks`

---

### Task 3: PWA vừa màn hình iPhone

**Files:**
- Create: `public/manifest.webmanifest`, `public/icons/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `src/client/styles.css`, `src/client/platform.ts`
- Modify: `index.html`, `src/client/App.tsx`
- Test: `test/unit/platform.test.ts`, `e2e/layout.spec.ts`

**Interfaces:**
- Produces: `isStandalone(win: Pick<Window, "matchMedia"> & { navigator: { standalone?: boolean } }): boolean`.

- [ ] **Step 1: Viết test**

```ts
// test/unit/platform.test.ts
import { expect, test } from "vitest";
import { isStandalone } from "../../src/client/platform";

const win = (media: boolean, standalone?: boolean) =>
  ({ matchMedia: () => ({ matches: media }), navigator: { standalone } }) as never;

test.each([[false, undefined, false], [true, undefined, true], [false, true, true]])(
  "media=%s standalone=%s -> %s",
  (media, standalone, expected) => expect(isStandalone(win(media, standalone))).toBe(expected),
);
```

```ts
// e2e/layout.spec.ts
import { expect, test } from "@playwright/test";

for (const [width, height] of [[375, 667], [390, 844], [402, 874], [420, 912], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${width}x${height} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.goto("/");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const box = await page.getByRole("button", { name: "Bắt đầu" }).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    });
  }
}
```

- [ ] **Step 2: Chạy `npm test; npm run e2e`.** Expected: FAIL.
- [ ] **Step 3: Viết giao diện.** Viewport `width=device-width, initial-scale=1, viewport-fit=cover`; chiều cao `100dvh`; đệm bằng `env(safe-area-inset-*)`; màu theo `prefers-color-scheme`. Trang đầu có nút "Bắt đầu" (bị khóa, ghi "Sắp có") và, khi không standalone, dòng "Bấm Chia sẻ → Thêm vào MH chính". Manifest: `display: "standalone"`, `lang: "vi"`, `start_url: "/"`.
- [ ] **Step 4: Chạy `npm test && npm run e2e`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add installable iPhone layout`

---

### Task 4: CI, an toàn repo và lần deploy đầu

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`, `LICENSE`, `SECURITY.md`, `README.md`, `CLAUDE.md`

**Interfaces:**
- Produces: job `test` (chạy mọi PR) và job `deploy` (chỉ khi push vào `main`, `needs: test`, chạy `wrangler deploy`).

- [ ] **Step 1: Viết CI.** Job `test`: `npm ci`, typecheck, test, build, e2e và gitleaks quét toàn bộ lịch sử. Quyền mặc định `contents: read`. Mọi action ghim theo commit SHA. `deploy` dùng environment `production` với `CLOUDFLARE_API_TOKEN` và `CLOUDFLARE_ACCOUNT_ID`. Không dùng `pull_request_target`.
- [ ] **Step 2: Viết tài liệu.** `LICENSE` là toàn văn AGPL-3.0. `SECURITY.md` hướng dẫn báo lỗi riêng qua GitHub Security Advisories và chép lời hứa ở mục 4 của spec. `CLAUDE.md` gồm lệnh, Global Constraints, và vòng làm việc ở mục 14 của spec.
- [ ] **Step 3: Chạy local** `npm run typecheck && npm test && npm run build && npm run e2e`. Expected: PASS. Commit `ci: add checks and deploy workflow`.
- [ ] **Step 4: [BẠN] duyệt tạo repo public** `TriT-AI/seelennah`. Kiểm tra trước: `git log --format=%ae | sort -u` chỉ có email noreply. Sau đó AI tạo repo, push `main` và `phase-0`.
- [ ] **Step 5: [BẠN] tạo tài khoản Cloudflare free**, rồi chạy `npx wrangler login`.
- [ ] **Step 6: Deploy lần đầu:** `npm run build && npx wrangler deploy`. Expected: `curl -s https://<url>/api/health` trả `{"ok":true}` và `curl -sI https://<url>/` có CSP.
- [ ] **Step 7: [BẠN] tạo API token** theo mẫu "Edit Cloudflare Workers", giới hạn vào đúng tài khoản này, rồi dán trực tiếp vào GitHub Environment `production`. Không gửi token vào chat.
- [ ] **Step 8: Bật bảo vệ `main`:** phải qua PR và job `test`; bật secret scanning và push protection.
- [ ] **Step 9: Mở PR `phase-0`.** Expected: CI xanh. Ghi phần "Hosting và CI/CD" vào `docs/learning/00-nen.md`.

---

### Task 5: Thử vị trí và quét QR

**Files:**
- Create: `src/client/lab/LabPage.tsx`, `geo.ts`, `qr.ts`
- Modify: `src/client/App.tsx` (hiện `LabPage` khi `location.pathname === "/lab"`; trang đầu có liên kết "Thử nghiệm" tới `/lab`), `package.json` (`jsqr`, và `qrcode` ở devDependencies)
- Test: `test/unit/lab.test.ts`, `e2e/lab.spec.ts`

**Interfaces:**
- Produces: `LabPage`; `getPosition(geo: Geolocation): Promise<GeoResult>` với `type GeoResult = { ok: true; accuracy: number } | { ok: false; message: string }`; `cameraErrorMessage(name: string): string`; `decodeQr(data: Uint8ClampedArray, width: number, height: number): string | null`.

- [ ] **Step 1: Viết test**

```ts
import QRCode from "qrcode";
import { expect, test } from "vitest";
import { getPosition } from "../../src/client/lab/geo";
import { cameraErrorMessage, decodeQr } from "../../src/client/lab/qr";

const failing = (code: number) =>
  ({ getCurrentPosition: (_ok: unknown, err: (e: { code: number }) => void) => err({ code }) }) as never;

test.each([
  [1, "Bạn chưa cho phép vị trí. Mở Cài đặt → Quyền riêng tư → Dịch vụ định vị."],
  [2, "Không xác định được vị trí. Thử lại sau."],
  [3, "Tìm vị trí quá lâu. Thử lại."],
])("lỗi vị trí %i", async (code, message) =>
  expect(await getPosition(failing(code))).toEqual({ ok: false, message }));

test.each([
  ["NotAllowedError", "Bạn chưa cho phép camera."],
  ["NotFoundError", "Máy không có camera."],
  ["Khac", "Không mở được camera."],
])("lỗi camera %s", (name, message) => expect(cameraErrorMessage(name)).toBe(message));

test("đọc được QR dài cỡ mã mời", () => {
  const text = "A".repeat(80);
  const { modules } = QRCode.create(text);
  const scale = 4, quiet = 4, width = (modules.size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const col = Math.floor(x / scale) - quiet, row = Math.floor(y / scale) - quiet;
    const inside = col >= 0 && row >= 0 && col < modules.size && row < modules.size;
    if (inside && modules.get(row, col)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  expect(decodeQr(data, width, width)).toBe(text);
});

test("ảnh trắng trả null", () =>
  expect(decodeQr(new Uint8ClampedArray(100 * 100 * 4).fill(255), 100, 100)).toBeNull());
```

`e2e/lab.spec.ts`: mở `/lab`, cho `getCurrentPosition` trả lỗi code 1 bằng `addInitScript`, bấm "Thử vị trí", mong thấy chuỗi lỗi tương ứng và nút bấm lại được.

- [ ] **Step 2: Chạy `npm test`.** Expected: FAIL vì chưa có module.
- [ ] **Step 3: Viết code.** Vị trí: `enableHighAccuracy: true`, `timeout: 15000`; chỉ hiện độ chính xác, không hiện hay gửi tọa độ. Camera: `facingMode: "environment"`, `<video playsInline muted>`, đọc khung hình qua canvas mỗi 200 ms; dừng camera khi đọc được hoặc rời trang. `LabPage` hiện thêm "Đang chạy từ: màn hình chính / Safari".
- [ ] **Step 4: Chạy `npm test && npm run e2e`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add location and QR lab`

---

### Task 6: Thử passkey

**Files:**
- Create: `src/worker/lab/LabDO.ts`, `src/worker/lab/token.ts`, `src/worker/lab/passkey.ts`, `src/client/lab/passkey.ts`
- Modify: `src/worker/app.ts`, `src/worker/index.ts`, `wrangler.jsonc` (binding `LAB`, migration `v1` với `new_sqlite_classes: ["LabDO"]`), `LabPage.tsx`, `playwright.config.ts` (thêm project `chromium` chỉ chạy `passkey.spec.ts`)
- Test: `test/worker/lab-passkey.test.ts`, `test/unit/passkey.test.ts`, `e2e/passkey.spec.ts`

**Interfaces:**
- Produces:
  - `requireLabToken: MiddlewareHandler`: thiếu biến `LAB_TOKEN` → 404; thiếu hoặc sai `Authorization: Bearer` → 401.
  - `LabDO`: `putChallenge(flowId: string, challenge: string)`, `takeChallenge(flowId: string): string | null` (một lần, hạn 5 phút), `saveCredential(c: LabCredential)`, `getCredential(id: string): LabCredential | null`; `type LabCredential = { id: string; publicKey: string; counter: number }` (base64url). Alarm xóa sạch sau 24 giờ.
  - `POST /api/lab/passkey/{register,login}/{options,verify}`. `options` trả `{ flowId, options }`; `verify` nhận `{ flowId, response }`, trả `{ ok: true }` hoặc 400 `{ error: "invalid" }`.
  - `passkeyErrorMessage(name: string): string`.

- [ ] **Step 1: Cài** `npm i @simplewebauthn/server @simplewebauthn/browser`.
- [ ] **Step 2: Viết test tấn công** (`test/worker/lab-passkey.test.ts`)

```ts
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";

const lab = { ...env, LAB_TOKEN: "test-token" };
const call = (path: string, body: unknown, token = "test-token", bindings: object = lab) =>
  app.request(`https://app.test/api/lab/passkey${path}`, {
    method: "POST",
    headers: { Origin: "https://app.test", Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, bindings as typeof env);

test("lab tắt thì 404", async () =>
  expect((await call("/register/options", {}, "x", { ...env, LAB_TOKEN: undefined })).status).toBe(404));

test.each(["", "sai", "test-token2"])("token %j bị chặn", async (token) =>
  expect((await call("/register/options", {}, token)).status).toBe(401));

test("challenge chỉ dùng được một lần", async () => {
  const stub = env.LAB.get(env.LAB.idFromName("once"));
  await stub.putChallenge("flow", "challenge");
  expect(await stub.takeChallenge("flow")).toBe("challenge");
  expect(await stub.takeChallenge("flow")).toBeNull();
});

test.each([{}, { flowId: "bịa", response: {} }, { flowId: 1 }, null])("verify rác %j trả 400", async (body) =>
  expect((await call("/register/verify", body)).status).toBe(400));

test("bắt buộc xác minh người dùng", async () => {
  const { options } = await (await call("/register/options", {})).json<{ options: any }>();
  expect(options.authenticatorSelection).toMatchObject({ userVerification: "required", residentKey: "required" });
  expect(options.rp.id).toBe("app.test");
});
```

`test/unit/passkey.test.ts`: `passkeyErrorMessage("NotAllowedError")` → `"Bạn đã hủy. Bấm để thử lại."`; tên khác → `"Không dùng được passkey."`.

- [ ] **Step 3: Viết e2e** `passkey.spec.ts` trên Chromium, dùng CDP `WebAuthn.addVirtualAuthenticator` (`ctap2`, `internal`, `hasResidentKey`, `hasUserVerification`, `isUserVerified`, `automaticPresenceSimulation` đều bật). Nhập token, bấm "Tạo passkey" → thấy "Đã tạo passkey"; bấm "Đăng nhập" → thấy "Đăng nhập thành công". Token e2e lấy từ `.dev.vars` mà `playwright.config.ts` tự sinh ngẫu nhiên khi chưa có.
- [ ] **Step 4: Chạy `npm test; npm run e2e`.** Expected: FAIL.
- [ ] **Step 5: Viết code.** Xác minh chữ ký trong Worker (không trong DO) để đo được CPU. `rpID` là hostname và `expectedOrigin` là origin của request; `requireUserVerification: true`. So token bằng `crypto.subtle.timingSafeEqual` trên hash SHA-256. `user.name` trong passkey là "Thử nghiệm". Token chỉ giữ trong state của React.
- [ ] **Step 6: Chạy `npm test && npm run e2e`.** Expected: PASS.
- [ ] **Step 7: Bài học.** Thêm phần "Passkey" vào `docs/learning/00-nen.md`. **[BẠN]** thử bỏ dòng xóa challenge, chạy test, xem test nào đỏ và giải thích kẻ tấn công được lợi gì.
- [ ] **Step 8: Commit** `feat: add passkey lab`

---

### Task 7: Thử thông báo

**Files:**
- Create: `public/sw.js`, `src/worker/lab/push.ts`, `src/client/lab/push.ts`, `scripts/generate-vapid.mjs`
- Modify: `src/worker/app.ts`, `LabPage.tsx`
- Test: `test/worker/lab-push.test.ts`, `e2e/push.spec.ts`

**Interfaces:**
- Produces: `isAllowedPushEndpoint(value: string): boolean`; `createVapidJwt(endpoint: string, subject: string, privateJwk: JsonWebKey, nowSeconds: number): Promise<string>`; `GET /api/lab/push/key` → `{ publicKey }`; `POST /api/lab/push/send` nhận `{ endpoint }`, chờ 10 giây rồi gửi, trả `{ status }`. Biến: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_JWK`.

- [ ] **Step 1: Viết test tấn công**

```ts
import { expect, test } from "vitest";
import { createVapidJwt, isAllowedPushEndpoint } from "../../src/worker/lab/push";

test("chấp nhận Apple", () =>
  expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true));

test.each([
  "http://web.push.apple.com/abc",
  "https://web.push.apple.com.evil.test/abc",
  "https://web.push.apple.com@evil.test/abc",
  "https://web.push.apple.com:8443/abc",
  "https://127.0.0.1/", "http://169.254.169.254/", "không phải url", "",
])("chặn SSRF %s", (url) => expect(isAllowedPushEndpoint(url)).toBe(false));

test("JWT đúng nội dung và chữ ký", async () => {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", keys.privateKey) as JsonWebKey;
  const jwt = await createVapidJwt("https://web.push.apple.com/abc", "https://app.test", jwk, 1000);
  const [h, p, s] = jwt.split(".");
  const bytes = (v: string) => Uint8Array.from(atob(v.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  expect(JSON.parse(atob(p!))).toEqual({ aud: "https://web.push.apple.com", exp: 1000 + 43200, sub: "https://app.test" });
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, keys.publicKey, bytes(s!), new TextEncoder().encode(`${h}.${p}`))).toBe(true);
});
```

`e2e/push.spec.ts`: mở `/lab` không standalone, bấm "Bật thông báo" → thấy "Hãy thêm app vào màn hình chính rồi mở lại từ đó."

- [ ] **Step 2: Chạy `npm test; npm run e2e`.** Expected: FAIL.
- [ ] **Step 3: Viết code.** Chỉ cho host đúng bằng `web.push.apple.com`, HTTPS, cổng mặc định, không có user/password. Gửi `POST` không nội dung, `TTL: 60`, `Authorization: vapid t=<jwt>, k=<public>`, `redirect: "manual"`. `subject` là origin của app, không dùng email cá nhân. `sw.js` khi nhận push luôn hiện "Bạn có tin nhắn mới"; không cache gì. Xin quyền thông báo ngay trong thao tác bấm nút.
- [ ] **Step 4: Viết `generate-vapid.mjs`:** ghi hai khóa vào `.dev.vars`, quyền file `600`, không in khóa riêng, không ghi đè khóa đã có.
- [ ] **Step 5: Chạy `npm test && npm run e2e`.** Expected: PASS.
- [ ] **Step 6: Bài học.** Thêm phần "SSRF" vào `docs/learning/00-nen.md`. **[BẠN]** đổi so sánh host thành `startsWith`, chạy test, xem URL nào lọt.
- [ ] **Step 7: Commit** `feat: add push lab`

---

### Task 8: Thử trên iPhone thật và kết luận

**Files:**
- Create: `docs/learning/00-ket-qua-thiet-bi.md`
- Delete: `src/worker/lab/`, `src/client/lab/`, test tương ứng (sau khi có kết quả). Giữ `public/sw.js`.

- [ ] **Step 1: [BẠN] đặt secret** bằng `npx wrangler secret put` cho `LAB_TOKEN`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_JWK`. AI tạo sẵn giá trị trong `.dev.vars`; bạn tự chép. Sau đó AI xin phép rồi deploy nhánh `phase-0`.
- [ ] **Step 2: [BẠN] chạy bảng sau** trên từng iPhone đang có, ghi model, phiên bản iOS và kết quả:

| # | Làm | Đạt khi |
|---|---|---|
| 1 | Mở URL bằng Safari, thêm vào màn hình chính, mở app | Toàn màn hình, không bị tai thỏ che |
| 2 | Vào `/lab`, bấm "Thử vị trí", cho phép | Hiện độ chính xác |
| 3 | Đóng hẳn app, mở lại, thử vị trí | Vẫn chạy |
| 4 | Từ chối vị trí rồi thử | Hiện hướng dẫn |
| 5 | Quét QR trên máy khác | Đọc được dưới 5 giây |
| 6 | Tạo passkey rồi đăng nhập | Cả hai thành công |
| 7 | Bấm tạo passkey rồi hủy Face ID | Báo đã hủy, thử lại được |
| 8 | Bật thông báo, bấm gửi, khóa máy ngay | Nhận được trong 1 phút |

App mở từ màn hình chính không có thanh địa chỉ; vào `/lab` bằng liên kết "Thử nghiệm" ở trang đầu.

- [ ] **Step 3: Đo CPU.** Làm bước 6 mười lần, đọc CPU time P99 trong Cloudflare → Workers → Metrics. Đạt khi dưới 10 ms và không có lỗi vượt CPU.
- [ ] **Step 4: Kết luận trong `00-ket-qua-thiet-bi.md`.** Mục nào hỏng thì **dừng và hỏi chủ dự án**, không tự đổi thiết kế. Riêng vị trí: so thêm khi chạy trong Safari để biết lỗi có phải do PWA.
- [ ] **Step 5: Xóa lab** và liên kết "Thử nghiệm"; migration `v2` với `deleted_classes: ["LabDO"]`; xóa secret `LAB_TOKEN`. Chạy toàn bộ test. Expected: PASS và `/api/lab/push/key` trả 404.
- [ ] **Step 6: [BẠN] trả lời ba câu** vào `00-nen.md` bằng lời của mình: CSP chặn ai? Vì sao challenge chỉ dùng một lần? Vì sao server không được gửi request tới URL bất kỳ?
- [ ] **Step 7: Commit** `chore: record device results and remove lab`, rồi **[BẠN]** duyệt merge PR. Expected: CI deploy thành công.
