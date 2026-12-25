import { expect, test } from "@playwright/test";

const iphone = (tail: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${tail}`;
const ZALO = iphone("Mobile/15E148 Zalo iOS");

// Zalo thật sẽ rời trang khi bấm link x-safari; ở đây chặn lại để giả vờ "bấm mà không mở được".
const blockSafariLink = (page: import("@playwright/test").Page) =>
  page.addInitScript(() => addEventListener("click", (e) => {
    if ((e.target as Element).closest('a[href^="x-safari"]')) e.preventDefault();
  }, true));

test.describe("trong Zalo", () => {
  test.use({ userAgent: ZALO });

  test("bấm Mở Safari mà vẫn ở lại trang: 2 giây sau tự chỉ cách khác", async ({ page }) => {
    await page.clock.install();
    await blockSafariLink(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Chép link" })).toHaveCount(0);
    await page.getByRole("link", { name: "Mở Safari" }).click();
    await page.clock.runFor(2000);
    await expect(page.getByRole("button", { name: "Chép link" })).toBeVisible();
    await expect(page.getByText("Bấm ⋯ ở góc trên")).toBeVisible();
    await expect(page.getByText("Chọn mở bằng trình duyệt")).toBeVisible();
  });

  test("Chép link chỉ chép địa chỉ app", async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { (window as never as { copied: string }).copied = text; } } });
    });
    await page.goto("/?u=x");
    await page.getByText("Không mở được?").click();
    await page.getByRole("button", { name: "Chép link" }).click();
    await expect(page.getByRole("button", { name: "Đã chép" })).toBeVisible();
    expect(await page.evaluate(() => (window as never as { copied: string }).copied)).toBe(new URL(baseURL!).origin);
  });

  test("không chép được: hiện địa chỉ để tự chép", async ({ page, baseURL }) => {
    // Webview của Zalo/Messenger có thể từ chối clipboard; đường cuối cùng này không được im lặng.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) } });
    });
    await page.goto("/");
    await page.getByText("Không mở được?").click();
    await page.getByRole("button", { name: "Chép link" }).click();
    await expect(page.getByText(new URL(baseURL!).origin, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chép link" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Đã chép" })).toHaveCount(0);
  });
});

test.describe("trình duyệt khác trên iPhone", () => {
  test.use({ userAgent: iphone("CriOS/130.0 Mobile/15E148 Safari/604.1") });

  test("Chrome trên iPhone: bảo cài bằng Safari", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Cài Seelennah bằng Safari nhé.")).toBeVisible();
    // Menu của Chrome, Edge, Firefox mỗi nơi một kiểu: không chỉ "Bấm ⋯", chỉ còn cách chép link.
    await page.getByText("Không mở được?").tap();
    await expect(page.getByRole("button", { name: "Chép link" })).toBeVisible();
    await expect(page.getByText("Bấm ⋯ ở góc trên")).toHaveCount(0);
    await expect(page.getByText("Chọn mở bằng trình duyệt")).toHaveCount(0);
  });
});

test.describe("app lạ trên iPhone", () => {
  test.use({ userAgent: iphone("Mobile/15E148") });

  test("vẫn có lối thoát", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Cài Seelennah" })).toBeVisible();
    await expect(page.getByText("Không thấy nút ⋯? Mở bằng Safari.")).toBeVisible();
  });
});

for (const [version, steps] of [
  [26, ["Bấm ⋯ bên dưới", "Chia sẻ", "Thêm vào MH chính", "Thêm"]],
  // iOS 27: thanh dưới không còn nút ⋯, và bảng Chia sẻ giấu “Thêm vào MH chính” sau “Xem thêm”.
  [27, ["Bấm nút bên trái địa chỉ", "Chia sẻ", "Xem thêm", "Thêm vào MH chính", "Thêm"]],
] as const) {
  test.describe(`Safari ${version}`, () => {
    test.use({ userAgent: iphone(`Version/${version}.0 Mobile/15E148 Safari/604.1`) });

    test("hướng dẫn cài đúng từng bước", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator(".steps li")).toHaveText(steps.map((s, i) => `${i + 1}${s}`));
      await expect(page.getByText(`${steps.length} chạm, chưa tới một phút`)).toBeVisible();
    });
  });
}
