import { expect, test } from "@playwright/test";

// Test tổng cho lần đầu dùng app: chỉ qua khi cả ba phần (cài app, màn chào, các bước thiết lập) đã gộp.
const iphone = (tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
const ZALO = iphone("Mobile/15E148 Zalo iOS");
const SAFARI_26 = iphone("Version/26.0 Mobile/15E148 Safari/604.1");
const SAFARI_18 = iphone("Version/18.6 Mobile/15E148 Safari/604.1");

const standalone = (page: import("@playwright/test").Page) =>
  page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));

test.describe("trong Zalo", () => {
  test.use({ userAgent: ZALO });

  test("một nút mở Safari, link lạ cũng không đổi được đích", async ({ page, baseURL }) => {
    // Đích phải lấy từ địa chỉ app, không từ query: không thì kẻ gửi link sẽ đẩy nạn nhân sang trang khác.
    await page.goto("/?u=https://evil.example#x");
    await expect(page.getByRole("heading", { name: "Mở bằng Safari" })).toBeVisible();
    await expect(page.getByText("Zalo không cài app được.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Mở Safari" })).toHaveAttribute("href", `x-safari-https://${new URL(baseURL!).host}/`);
    await page.getByText("Không mở được?").click();
    await expect(page.getByRole("button", { name: "Chép link" })).toBeVisible();
  });
});

test.describe("Safari iOS 26", () => {
  test.use({ userAgent: SAFARI_26 });

  test("4 bước", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Cài Seelennah" })).toBeVisible();
    await expect(page.getByText("4 chạm, chưa tới một phút")).toBeVisible();
    await expect(page.getByRole("listitem")).toContainText(["Bấm ⋯ bên dưới", "Chia sẻ", "Thêm vào MH chính", "Thêm"]);
    await expect(page.getByRole("button", { name: "Bắt đầu" })).toHaveCount(0);
  });
});

test.describe("Safari iOS 18", () => {
  test.use({ userAgent: SAFARI_18 });

  test("3 bước", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("3 chạm, chưa tới một phút")).toBeVisible();
    await expect(page.getByRole("listitem")).toContainText(["Bấm Chia sẻ bên dưới", "Thêm vào MH chính", "Thêm"]);
    await expect(page.getByText("Bấm ⋯ bên dưới")).toHaveCount(0);
  });
});

test("mở từ màn hình chính: người mới là đường chính", async ({ page }) => {
  await standalone(page);
  await page.goto("/");
  await expect(page.getByRole("button")).toHaveText(["Bắt đầu", "Tôi đã có tài khoản"]);
  await page.getByRole("button", { name: "Tôi đã có tài khoản" }).click();
  const dialog = page.getByRole("dialog", { name: "Đã có tài khoản" });
  await expect(dialog.getByRole("button", { name: /^Passkey/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Mã khôi phục/ })).toBeVisible();
});

// Bố cục: mỗi màn đầu tiên người mới thấy, ở hai cỡ iPhone nhỏ nhất và lớn nhất, sáng và tối.
for (const [width, height] of [[375, 667], [440, 956]] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    // "Zalo, không mở được": sau khi bấm "Không mở được?" màn dài thêm hai bước, nút Chép link và con trỏ.
    for (const [where, userAgent] of [["Zalo", ZALO], ["Zalo, không mở được", ZALO], ["Safari 26", SAFARI_26], ["standalone", undefined]] as const) {
      test.describe(`${where} ${width}x${height} ${colorScheme}`, () => {
        test.use({ viewport: { width, height }, colorScheme, ...(userAgent && { userAgent }) });

        test("vừa màn hình, nút đủ lớn", async ({ page }) => {
          if (!userAgent) await standalone(page);
          await page.goto("/");
          if (where === "Zalo, không mở được") {
            await page.getByText("Không mở được?").tap();
            await expect(page.getByRole("button", { name: "Chép link" })).toBeVisible();
          }
          const any = page.getByRole("button").or(page.getByRole("link"));
          // Màn "Cài Seelennah" của Safari chỉ có chữ hướng dẫn, không nút nào; các màn khác phải có lối đi.
          if (where === "Safari 26") await expect(page.getByRole("heading", { name: "Cài Seelennah" })).toBeInViewport();
          else await expect(any.first()).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
          const targets = await any.all();
          for (const target of targets) {
            const box = await target.boundingBox();
            expect(box, "nút phải hiện ra").not.toBeNull();
            expect(box!.height).toBeGreaterThanOrEqual(44);
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(width);
            expect(box!.y).toBeGreaterThanOrEqual(0);
            expect(box!.y + box!.height).toBeLessThanOrEqual(height);
          }
        });
      });
    }
  }
}
