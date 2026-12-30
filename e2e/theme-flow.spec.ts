// Chọn giao diện trong Cài đặt: đổi ngay, còn sau khi mở lại, theo sáng tối của máy.
import { type Page, expect, test } from "@playwright/test";
import { layout } from "./layout";
import { keepCode, newPhone } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const themeOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const radio = (page: Page, name: string) => page.getByRole("dialog", { name: "Giao diện" }).getByRole("radio", { name });

test.beforeAll(async ({ browser }) => {
  an = await newPhone(browser, { latitude: 0, longitude: 0 }, 60);
  await an.goto("/");
  await an.getByRole("button", { name: "Bắt đầu" }).click();
  await an.getByLabel("Tên gọi").fill("An");
  await an.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await keepCode(an);
});

test("đổi giao diện: đổi ngay, bảng vẫn mở để thử màu khác", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await expect(an.getByRole("button", { name: /^Giao diện/ })).toContainText("Mặc định");
  await an.getByRole("button", { name: /^Giao diện/ }).click();
  await expect(radio(an, "Mặc định")).toBeChecked();
  await radio(an, "Dâu tây").check();
  expect(await background(an)).toBe("rgb(253, 243, 244)");
  // Bảng đang mở thì iOS không lấy lại màu thanh trạng thái từ trang bên dưới: bảng phải tự mang dải màu.
  const edge = an.getByRole("dialog", { name: "Giao diện" }).locator(".top-edge");
  await expect(edge).toBeVisible();
  expect(await edge.evaluate((el) => [getComputedStyle(el).backgroundColor, el.getBoundingClientRect().top])).toEqual(["rgb(248, 219, 226)", 0]);
  await an.keyboard.press("ArrowDown"); // không cần chuột: mũi tên chuyển lựa chọn
  await expect(radio(an, "Matcha")).toBeChecked();
  expect(await themeOf(an)).toBe("matcha");
  expect(await background(an)).toBe("rgb(245, 247, 238)");
});

test("bảng chọn vừa ba cỡ iPhone, sáng và tối", async ({}, testInfo) => {
  for (const scheme of ["light", "dark"] as const) {
    await layout(an, testInfo, "giao-dien", scheme);
    for (const name of ["Mặc định", "Dâu tây", "Matcha", "Oải hương", "Latte"]) await expect(radio(an, name)).toBeInViewport();
  }
  await an.emulateMedia({ colorScheme: "light" });
  await an.getByRole("dialog").getByRole("button", { name: "Đóng" }).click();
  await expect(an.getByRole("button", { name: /^Giao diện/ })).toContainText("Matcha");
});

test("đang mở app mà máy chuyển sang tối thì màu theo", async () => {
  await an.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => background(an)).toBe("rgb(17, 23, 15)");
  expect(await an.locator('meta[name="theme-color"][media*="dark"]').getAttribute("content")).toBe("#26331f");
  await an.emulateMedia({ colorScheme: "light" });
});

test("mở lại vẫn còn, và đúng màu ngay cả khi code của app chưa tải xong", async () => {
  await an.route("**/assets/*.js", (route) => route.abort());
  await an.reload();
  expect(await themeOf(an)).toBe("matcha"); // theme.js đã đặt, chưa cần tới React
  await expect.poll(() => background(an)).toBe("rgb(245, 247, 238)");
  await an.unroute("**/assets/*.js");
  await an.reload();
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await expect(an.getByRole("button", { name: /^Giao diện/ })).toContainText("Matcha");
});

test("đăng xuất vẫn giữ giao diện: màu không nói gì về người dùng", async () => {
  await an.getByRole("button", { name: "Đăng xuất" }).click();
  await an.getByRole("button", { name: "Đăng xuất" }).last().click();
  await expect(an.getByRole("button", { name: "Bắt đầu" })).toBeVisible();
  expect(await themeOf(an)).toBe("matcha");
});
