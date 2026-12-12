import { expect, test } from "@playwright/test";
import { selectable, swipe, swipeBack } from "./gestures";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
});

test("nhấn giữ chữ thường không bôi đen; ô nhập thì vẫn chọn được", async ({ page }) => {
  expect(await selectable(page, "h1")).toBe(false);
  expect(await selectable(page, ".intro p")).toBe(false);
  expect(await selectable(page, "button")).toBe(false);
  await page.getByRole("button", { name: "Tạo tài khoản mới" }).tap();
  expect(await selectable(page, "input")).toBe(true);
});

test("chạm hai lần không phóng to, vuốt ngang tới được app", async ({ page }) => {
  // pan-y: trình duyệt chỉ tự lo cuộn dọc, vuốt ngang để app xử lý; bỏ manipulation nghĩa là chạm hai lần không zoom.
  // pinch-zoom: vẫn chụm hai ngón để phóng to được, cho người cần chữ to.
  for (const selector of ["html", "body", "main", ".intro"]) {
    expect(await page.locator(selector).first().evaluate((el) => getComputedStyle(el).touchAction)).toBe("pan-y pinch-zoom");
  }
});

test("vuốt từ mép trái là quay lại", async ({ page }) => {
  await page.getByRole("button", { name: "Tạo tài khoản mới" }).tap();
  await expect(page.getByRole("heading", { name: "Tạo tài khoản" })).toBeVisible();
  await swipeBack(page);
  await expect(page.getByRole("button", { name: "Tạo tài khoản mới" })).toBeVisible();
});

test("vuốt ngang giữa màn hình, hay vuốt dọc từ mép: không quay lại", async ({ page }) => {
  await page.getByRole("button", { name: "Tạo tài khoản mới" }).tap();
  await swipe(page, [120, 420], [360, 424]);
  await swipe(page, [4, 300], [20, 600]);
  await page.waitForTimeout(400);
  await expect(page.getByRole("heading", { name: "Tạo tài khoản" })).toBeVisible();
  // Màn hình về đúng chỗ, không kẹt nửa chừng.
  expect(await page.locator("form.page").evaluate((el) => el.style.transform)).toBe("");
});
