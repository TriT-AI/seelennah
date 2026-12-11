import { expect, test } from "@playwright/test";

for (const [width, height] of [[375, 667], [390, 844], [402, 874], [420, 912], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${width}x${height} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await page.goto("/");
      await expect(page.getByRole("button")).toHaveText(["Đăng nhập bằng Face ID", "Dùng mã khôi phục", "Tạo tài khoản mới"]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      for (const button of await page.getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      }
    });
  }
}

test("trong Safari thì hướng dẫn cài app trước", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Thêm vào MH chính")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Tạo tài khoản mới" })).toHaveCount(0);
  await expect(page.getByText("Đã có tài khoản?")).toBeInViewport();
  await expect(page.getByText("Đang xem trong Zalo hay Messenger?")).toBeInViewport();
});

test("ô nhập chữ đủ 16px để Safari không tự phóng to", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
  await page.getByRole("button", { name: "Dùng mã khôi phục" }).tap();
  await expect(page.getByLabel("Mã khôi phục")).toBeVisible();
  for (const input of await page.locator("input, textarea").all()) {
    expect(await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  }
});
