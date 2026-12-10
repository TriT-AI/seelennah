import { expect, test } from "@playwright/test";

for (const [width, height] of [[375, 667], [390, 844], [402, 874], [420, 912], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${width}x${height} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await page.goto("/");
      const box = await page.getByRole("button", { name: "Bắt đầu" }).boundingBox();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    });
  }
}

test("trong Safari thì hướng dẫn cài app trước", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Thêm vào MH chính")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Bắt đầu" })).toHaveCount(0);
});

test("ô nhập chữ đủ 16px để Safari không tự phóng to", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).tap();
  for (const input of await page.locator("input").all()) {
    expect(await input.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  }
});
