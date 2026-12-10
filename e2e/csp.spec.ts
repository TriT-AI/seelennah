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
