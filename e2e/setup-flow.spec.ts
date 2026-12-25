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

test("Home lần đầu: Học và Việc nằm ở thanh tab, không chen vào màn ghép cặp", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Nam");
  await expect(page.getByRole("navigation", { name: "Mục chính" }).getByRole("button")).toHaveText(["Chat", "Học", "Việc"]);
  await expect(page.locator("main.page").getByRole("button", { name: /^(Học|Tìm việc)/ })).toHaveCount(0);
  await expect(page.getByText("Ghép với người ấy")).toBeVisible();
  await expect(page.getByText("Nên ghép khi ở cạnh nhau hoặc đang gọi điện.")).toBeVisible();
});

test("người mời thấy đúng tên thẻ người kia phải bấm", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Hà");
  await page.getByRole("button", { name: /^Tôi mời/ }).click();
  await expect(page.getByText("Người ấy chọn Tôi được mời rồi quét.")).toBeVisible();
});

test("Tôi mời: có mã ngay, chỉ tạo một mã; hết giờ tự đổi tối đa hai lần rồi mới hỏi", async ({ browser }) => {
  const page = await newPhone(browser);
  await signUp(page, "Mai");
  let made = 0;
  let expired = false;
  const deleted: string[] = [];
  await page.route("**/api/invites", async (route) => { made++; expired = false; await route.continue(); });
  await page.route("**/api/invites/*", async (route) => {
    if (route.request().method() === "DELETE") deleted.push(route.request().url());
    return expired ? route.fulfill({ status: 404, json: { error: "not_found" } }) : route.continue();
  });
  await page.clock.install();
  await page.getByRole("button", { name: /^Tôi mời/ }).click();
  const code = page.getByTestId("invite-code");
  await expect(code).toBeAttached();
  expect(made).toBe(1);
  for (const turn of [2, 3]) {
    const old = await code.textContent();
    expired = true;
    await page.clock.fastForward(10 * 60_000);
    await expect.poll(async () => (await code.count()) ? code.textContent() : old).not.toBe(old);
    expect(made).toBe(turn);
  }
  expired = true;
  await page.clock.fastForward(10 * 60_000);
  await expect(page.getByText("Mã đã hết hạn.")).toBeVisible();
  expect(made).toBe(3);
  await page.getByRole("button", { name: "Tạo mã mới" }).click();
  await expect(code).toBeAttached();
  // Mất mã khi chưa tới giờ là có người hủy: báo ra, không lẳng lặng đổi mã.
  expired = true;
  await expect(page.getByText("Lời mời đã hết hạn hoặc bị hủy.")).toBeVisible();
  expect(made).toBe(4);
  // Quay lại trong lúc server còn đang tạo: mã vừa tạo bị hủy ngay, không sống tiếp trên server.
  await page.getByRole("button", { name: "Quay lại" }).click();
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await page.unroute("**/api/invites");
  await page.route("**/api/invites", async (route) => { await held; await route.continue(); });
  expired = false;
  await page.getByRole("button", { name: /^Tôi mời/ }).click();
  await page.getByRole("button", { name: "Quay lại" }).click();
  const before = deleted.length;
  release();
  await expect.poll(() => deleted.length).toBe(before + 1);
});

test("Cất mã: Sao chép là nút chính tới khi đã chép, Đã cất vẫn bấm được", async ({ browser }) => {
  const page = await newPhone(browser);
  await toNameScreen(page);
  await expect(page.getByLabel("Tên gọi")).toBeFocused();
  await page.getByLabel("Tên gọi").fill("Lan");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  const keep = page.getByRole("button", { name: "Đã cất" });
  await expect(keep).toHaveClass("secondary");
  await expect(keep).toBeEnabled();
  await page.getByRole("button", { name: "Sao chép" }).click();
  await expect(page.getByRole("button", { name: "Đã sao chép" })).toHaveClass("secondary");
  await expect(keep).not.toHaveClass("secondary");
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
