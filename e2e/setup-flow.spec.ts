import { type Browser, type Page, expect, test } from "@playwright/test";

// Tên file có chữ "flow" nên chạy trong Chromium, nơi có passkey ảo.
test.setTimeout(60_000);

let phones = 199;

async function newPhone(browser: Browser, options: { userAgent?: string } = {}) {
  const context = await browser.newContext({
    ...options,
    // Dùng chung dải 192.0.2.0/24 với flow.spec.ts nhưng bắt đầu từ .200, để hai file không đụng hạn mức đăng nhập của nhau.
    extraHTTPHeaders: { "CF-Connecting-IP": `192.0.2.${++phones}` },
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return page;
}

/** Từ màn chào tới ô tên. Chỉ chờ nút "Bắt đầu": đếm nút trước khi app tải xong sẽ chọn nhầm nhánh. */
async function toNameScreen(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(page.getByLabel("Tên gọi")).toBeVisible();
}

/** Đăng ký xong, qua hai màn mã và passkey, tới Home. */
async function signUp(page: Page, name: string) {
  await toNameScreen(page);
  await page.getByLabel("Tên gọi").fill(name);
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await expect(page.locator(".code li")).toHaveCount(9);
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  await expect(page.getByRole("heading", { name: `Chào ${name}` })).toBeVisible();
}

test("tạo lại mã từ Cài đặt: không có thanh tiến độ", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Lan");
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await page.getByRole("button", { name: "Tạo mã khôi phục mới" }).click();
  await page.getByRole("button", { name: "Tạo mã mới" }).click();
  await expect(page.getByRole("heading", { name: "Cất mã này" })).toBeVisible();
  await expect(page.getByLabel(/^Bước/)).toHaveCount(0);
});

test("Cài đặt → Đọc tin ở máy mới: không có thanh tiến độ, nút là Bật", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Mai");
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await page.getByRole("button", { name: "Đọc tin ở máy mới bằng passkey" }).click();
  await expect(page.getByRole("heading", { name: "Đổi máy, vẫn đọc được tin" })).toBeVisible();
  await expect(page.getByLabel(/^Bước/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bật", exact: true })).toBeVisible();
});

test("máy chưa bật passkey: chỉ đường bằng chuỗi nút", async ({ browser }) => {
  const page = await newPhone(browser, { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" });
  await page.addInitScript(() => {
    // Màn hình chính của iPhone, và máy chưa có passkey.
    Object.defineProperty(navigator, "standalone", { value: true });
    Object.defineProperty(window, "PublicKeyCredential", { value: { isUserVerifyingPlatformAuthenticatorAvailable: async () => false } });
  });
  await toNameScreen(page);
  const guide = page.locator("details.card");
  await expect(guide.getByText("Bật passkey trước đã")).toBeVisible();
  const text = await guide.innerText();
  const order = ["Cài đặt", "Tên bạn", "iCloud", "Mật khẩu", "Đồng bộ hóa iPhone này", "Xong thì quay lại đây."].map((s) => text.indexOf(s));
  expect(order.every((at) => at >= 0)).toBe(true);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  // Thẻ mở sẵn rất cao: nằm trên nút thì đẩy nút chính xuống khỏi tầm mắt.
  const button = (await page.getByRole("button", { name: "Tạo bằng passkey" }).boundingBox())!;
  expect(button.y).toBeLessThan((await guide.boundingBox())!.y);
});

test("Home lần đầu: Học và Tìm việc chỉ là một dòng nhỏ", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Nam");
  await expect(page.getByRole("button", { name: "Học và Tìm việc" })).toHaveClass(/\blink\b/);
  await expect(page.getByRole("button", { name: "Học tiếng Đức" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Tìm việc", exact: true })).toHaveCount(0);
  await expect(page.getByText("Ghép với người ấy")).toBeVisible();
  await expect(page.getByText("Nên ghép khi ở cạnh nhau hoặc đang gọi điện.")).toBeVisible();
});

test("người mời thấy đúng tên thẻ người kia phải bấm", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Hà");
  await page.getByRole("button", { name: /^Tôi mời/ }).click();
  await page.getByRole("button", { name: "Tạo mã mời" }).click();
  await expect(page.getByText("Người ấy chọn Tôi được mời rồi quét.")).toBeVisible();
});

test("tạo tài khoản mới: thanh tiến độ ở màn mã (2/3) và màn passkey (3/3)", async ({ browser }) => {
  const page = await newPhone(browser);
  await toNameScreen(page);
  await page.getByLabel("Tên gọi").fill("Cúc");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  const bar = page.getByLabel("Bước 2/3");
  await expect(bar).toBeVisible();
  await expect(bar.locator("li")).toHaveCount(3);
  await expect(bar.locator("li.on")).toHaveCount(2);
  await page.getByRole("button", { name: "Đã cất" }).click();
  await expect(page.getByLabel("Bước 3/3").locator("li.on")).toHaveCount(3);
});

test("mở bảng Ứng dụng: không nút nào bị viền sẵn", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Nam");
  await page.getByRole("button", { name: "Học và Tìm việc" }).click();
  await expect(page.getByRole("dialog", { name: "Ứng dụng" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Đóng" })).toBeFocused();
});
