/* Màn chào: bảng cứu không chồng lên bảng "Đã có tài khoản", "Thử lại" gọi lại passkey (screens/Welcome.tsx). */
import { type Browser, type Page, expect, test } from "@playwright/test";

// Tên file có chữ "flow" nên chạy trong Chromium, nơi có passkey ảo.
test.setTimeout(60_000);

/** Face ID có nhận ra chủ máy không. Giả trong trang, vì passkey ảo quét sai vài lần là tự khóa hẳn. */
const faceId = (page: Page, ok: boolean) => page.evaluate((value) => sessionStorage.setItem("face-id", value), ok ? "ok" : "no");
/** Số lần trang đã gọi passkey. */
const asked = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("asked") ?? "[]").length as number);

let phones = 0;

async function newPhone(browser: Browser) {
  const context = await browser.newContext({
    // Dải địa chỉ riêng, để không dùng chung hạn mức đăng nhập với các file khác.
    extraHTTPHeaders: { "CF-Connecting-IP": `203.0.113.${++phones}` },
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.addInitScript(() => {
    const real = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async (options) => {
      const asked = JSON.parse(sessionStorage.getItem("asked") ?? "[]");
      sessionStorage.setItem("asked", JSON.stringify([...asked, options?.mediation ?? "bắt buộc"]));
      if (sessionStorage.getItem("face-id") === "no") throw new DOMException("", "NotAllowedError");
      return real(options);
    };
  });
  return page;
}

/** Mở bảng "Đã có tài khoản" trên máy chưa có passkey, bấm Passkey: còn lại bảng cứu. */
async function intoRescue(page: Page) {
  await page.goto("/");
  await faceId(page, false);
  await page.getByRole("button", { name: "Tôi đã có tài khoản" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Passkey/ }).click();
  await expect(page.getByRole("dialog", { name: "Máy này chưa có passkey" })).toBeVisible();
}

test("đang mở bảng Đã có tài khoản mà hỏng: chỉ còn bảng cứu", async ({ browser }) => {
  const page = await newPhone(browser);
  await intoRescue(page);
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

test("Thử lại gọi lại passkey", async ({ browser }) => {
  const page = await newPhone(browser);
  await intoRescue(page);
  const before = await asked(page);
  await page.getByRole("dialog").getByRole("button", { name: "Thử lại" }).click();
  await expect.poll(() => asked(page)).toBe(before + 1);
  await expect(page.getByRole("dialog", { name: "Máy này chưa có passkey" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(1);
});

test("Dùng mã khôi phục trong bảng cứu dẫn tới ô nhập mã", async ({ browser }) => {
  const page = await newPhone(browser);
  await intoRescue(page);
  await page.getByRole("dialog").getByRole("button", { name: "Dùng mã khôi phục" }).click();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
});

test("bị đăng xuất: một dòng, giải thích nằm sau Không phải bạn?", async ({ browser }) => {
  const page = await newPhone(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill("Hay Quên");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  await expect(page.getByRole("heading", { name: "Chào Hay Quên" })).toBeVisible();

  await page.context().clearCookies();
  await page.reload();
  await expect(page.getByText("Bạn đã bị đăng xuất.")).toBeVisible();
  // Máy còn khóa: "Bắt đầu" dẫn tới tạo tài khoản mới, sẽ xóa khóa cũ, nên nút nổi bật phải là đường đăng nhập.
  const buttons = page.locator("main .actions > button");
  await expect(buttons.first()).toHaveText("Tôi đã có tài khoản");
  await expect(buttons.first()).not.toHaveClass(/plain/);
  await expect(page.getByRole("button", { name: "Bắt đầu" })).toHaveClass(/plain/);
  await expect(page.getByText("30 ngày")).toBeHidden();
  await page.getByText("Không phải bạn?").click();
  await expect(page.getByText("30 ngày")).toBeVisible();
});

test("màn Tên: chữ ngắn, không nhắc lại đường đăng nhập", async ({ browser }) => {
  const page = await newPhone(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(page.getByRole("heading", { name: "Bạn tên gì?" })).toBeVisible();
  await expect(page.getByText("Người ấy sẽ thấy tên này.")).toBeVisible();
  await expect(page.getByText(/^Không cần mật khẩu\./)).toBeVisible();
  await expect(page.getByText("Đã có tài khoản? Quay lại")).toHaveCount(0);
});
