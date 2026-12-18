import { type Page, expect, test } from "@playwright/test";

// Cuộn xuống thì header (tên màn và nút quay lại) vẫn dính ở mép trên, như thanh điều hướng của app iPhone.

async function signUp(page: Page) {
  await page.setViewportSize({ width: 375, height: 667 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill("An");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await expect(page.locator(".code li")).toHaveCount(9);
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  await expect(page.getByRole("heading", { name: "Chào An" })).toBeVisible();
}

async function scrollToEnd(page: Page) {
  const scrolled = await page.locator("main.page, form.page").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(scrolled, "màn phải đủ dài để cuộn, kẻo test không kiểm gì").toBeGreaterThan(40);
}

async function expectHeaderPinned(page: Page, title: string) {
  const back = page.getByRole("button", { name: "Quay lại" });
  const heading = page.getByRole("heading", { name: title, level: 1 });
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(heading).toBeInViewport({ ratio: 1 });
  // Nút quay lại vẫn bấm được (không bị nội dung cuộn qua che mất).
  const box = (await back.boundingBox())!;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.getAttribute("aria-label"), [box.x + box.width / 2, box.y + box.height / 2]);
  expect(hit).toBe("Quay lại");
}

test("Cài đặt: cuộn xuống, header vẫn ở trên", async ({ page }) => {
  await signUp(page);
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await expect(page.getByRole("heading", { name: "Cài đặt", level: 1 })).toBeVisible();
  // Mở hết các mục gập lại để màn dài ra.
  for (const summary of await page.locator("main.page summary").all()) await summary.click();
  await scrollToEnd(page);
  await expectHeaderPinned(page, "Cài đặt");
});

test("Học: cuộn xuống, header vẫn ở trên", async ({ page }) => {
  await signUp(page);
  await page.getByRole("button", { name: "Học tiếng Đức" }).click();
  await expect(page.getByRole("heading", { name: "Học tiếng Đức", level: 1 })).toBeVisible();
  await scrollToEnd(page);
  await expectHeaderPinned(page, "Học tiếng Đức");
});
