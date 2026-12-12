import { type Browser, type Page, expect, test } from "@playwright/test";

// Tên file có chữ "flow" nên chạy trong Chromium, nơi có passkey ảo.
test.setTimeout(60_000);

/** Face ID có nhận ra chủ máy không. Giả trong trang, vì passkey ảo quét sai vài lần là tự khóa hẳn. */
const faceId = (page: Page, ok: boolean) => page.evaluate((value) => sessionStorage.setItem("face-id", value), ok ? "ok" : "no");

let phones = 0;

async function newPhone(browser: Browser) {
  const context = await browser.newContext({
    // Dải địa chỉ riêng, để không dùng chung hạn mức đăng nhập với flow.spec.ts.
    extraHTTPHeaders: { "CF-Connecting-IP": `198.51.100.${++phones}` },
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

test("người mới đi hết một mạch, không bị hỏi passkey bắt buộc", async ({ browser }) => {
  const page = await newPhone(browser);
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(page.getByRole("heading", { name: "Bạn tên gì?" })).toBeVisible();
  await expect(page.getByLabel("Bước 1/3")).toBeVisible();
  await page.getByLabel("Tên gọi").fill("Mới Toanh");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();

  await expect(page.getByRole("heading", { name: "Cất mã này" })).toBeVisible();
  await expect(page.getByLabel("Bước 2/3")).toBeVisible();
  await expect(page.locator(".code li")).toHaveCount(9);
  await page.getByRole("button", { name: "Đã cất" }).click();

  await expect(page.getByRole("heading", { name: "Đổi máy, vẫn đọc được tin" })).toBeVisible();
  await expect(page.getByLabel("Bước 3/3")).toBeVisible();
  await page.getByRole("button", { name: "Để sau" }).click();

  await expect(page.getByRole("button", { name: /^Tôi mời/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Tôi được mời/ })).toBeVisible();
  const asked: string[] = await page.evaluate(() => JSON.parse(sessionStorage.getItem("asked") ?? "[]"));
  expect(asked).not.toContain("bắt buộc");
});

test("đăng nhập hỏng: bảng cứu, không phải đoạn văn", async ({ browser }) => {
  const page = await newPhone(browser);
  await page.goto("/");
  await faceId(page, false);
  await page.getByRole("button", { name: "Tôi đã có tài khoản" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Passkey/ }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveCount(1);
  await expect(page.getByRole("dialog", { name: "Máy này chưa có passkey" })).toBeVisible();
  await expect(dialog.getByText("Thấy mã QR thì đừng nhờ ai quét.")).toBeVisible();
  for (const name of ["Tạo tài khoản mới", "Dùng mã khôi phục", "Thử lại"]) {
    await expect(dialog.getByRole("button", { name })).toBeVisible();
  }
  await dialog.getByRole("button", { name: "Tạo tài khoản mới" }).click();
  await expect(page.getByLabel("Tên gọi")).toBeVisible();
});
