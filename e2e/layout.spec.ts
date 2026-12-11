import { expect, test } from "@playwright/test";

for (const [width, height] of [[375, 667], [390, 844], [402, 874], [420, 912], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${width}x${height} ${colorScheme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await page.goto("/");
      await expect(page.getByRole("button")).toHaveText(["Đăng nhập bằng passkey", "Tạo tài khoản mới", "Dùng mã khôi phục"]);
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

// iOS tô thanh trạng thái bằng một màu đặc, lấy từ phần tử cố định ở mép trên: rộng hết màn hình, cao hơn 10px, màu đặc.
// Lệch màu với đầu trang là thành một mảng đen ở tai thỏ.
for (const colorScheme of ["light", "dark"] as const) {
  test(`thanh trạng thái liền màu với app, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    const edge = await page.locator(".top-edge").evaluate((el) => {
      const { position, backgroundColor } = getComputedStyle(el);
      const { top, width, height } = el.getBoundingClientRect();
      return { position, backgroundColor, top, full: width === window.innerWidth, tall: height > 10 };
    });
    const hex = (await page.locator(`meta[name="theme-color"][media*="${colorScheme}"]`).getAttribute("content"))!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(edge).toEqual({ position: "fixed", backgroundColor: `rgb(${r}, ${g}, ${b})`, top: 0, full: true, tall: true });
  });
}

for (const ready of [true, false]) {
  test(`máy ${ready ? "đã" : "chưa"} có passkey: ${ready ? "không làm phiền" : "chỉ cách bật, nhưng vẫn cho tạo"}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, "standalone", { value: true });
      Object.defineProperty(window, "PublicKeyCredential", { value: { isUserVerifyingPlatformAuthenticatorAvailable: async () => value } });
    }, ready);
    await page.goto("/");
    await page.getByRole("button", { name: "Tạo tài khoản mới" }).tap();
    await page.getByLabel("Tên gọi").fill("An");
    await expect(page.getByText("Đồng bộ hóa iPhone này")).toBeVisible({ visible: !ready });
    await expect(page.getByRole("button", { name: "Tạo bằng passkey" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  });
}
