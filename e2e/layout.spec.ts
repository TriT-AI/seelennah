import { expect, test } from "@playwright/test";

for (const [width, height] of [[375, 667], [390, 844], [402, 874], [420, 912], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${width}x${height} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.goto("/");
      const box = await page.getByRole("button", { name: "Bắt đầu" }).boundingBox();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    });
  }
}
