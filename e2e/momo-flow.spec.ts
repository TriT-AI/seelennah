// Mèo Momo. Điều phải giữ: chỉ có ở theme của mình, không cản việc học, và lượt tải hình không kể cho server biết ai đang học tới đâu.
import { type Page, expect, test } from "@playwright/test";
import { layout } from "./layout";
import { keepCode, newPhone, openApp } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const asked: string[] = []; // mọi lượt tải hình Momo
const momo = (page: Page) => page.locator(".momo img");
const start = (page: Page) => page.getByRole("button", { name: "Học 10 từ hôm nay" });
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined);

async function wear(page: Page, theme: string) {
  await page.evaluate((id) => localStorage.setItem("theme", id), theme);
  asked.length = 0;
  await page.reload();
  await openApp(page, "Học tiếng Đức");
  await expect(start(page)).toBeVisible();
}

test.beforeAll(async ({ browser }) => {
  an = await newPhone(browser, { latitude: 0, longitude: 0 }, 65);
  an.on("request", (r) => { if (/\/momo[^/]*\.webp/.test(r.url())) asked.push(r.url()); });
  await an.goto("/");
  await an.getByRole("button", { name: "Bắt đầu" }).click();
  await an.getByLabel("Tên gọi").fill("An");
  await an.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await keepCode(an);
});

test("theme Mặc định: không có Momo, không lượt tải nào", async () => {
  await wear(an, "macdinh");
  await expect(an.locator(".flame")).toBeVisible();
  await expect(momo(an)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("theme Dâu tây: Momo ngồi cạnh Bé Lửa ở màn Học, tải đúng một lần", async () => {
  await wear(an, "dau");
  await expect(momo(an)).toHaveCount(1);
  await expect(momo(an)).toHaveAttribute("alt", "");
  const [cat, fire] = [(await momo(an).boundingBox())!, (await an.locator(".flame").boundingBox())!];
  expect(cat.x + cat.width).toBeLessThanOrEqual(fire.x + 8); // bên trái, không đè lên
  expect(asked).toHaveLength(1);
  await shot(an, "momo-hoc");
});

test("màn Học vừa ba cỡ iPhone, sáng và tối", async ({}, testInfo) => {
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "hoc-momo", scheme);
  await an.emulateMedia({ colorScheme: "light" });
});

test("bảng Giao diện: có Momo khi theme có Momo, và đổi theme thì các dòng không nhảy dưới ngón tay", async ({}, testInfo) => {
  await an.reload();
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: /^Giao diện/ }).click();
  const sheet = an.getByRole("dialog", { name: "Giao diện" });
  await expect(sheet.locator(".momo img")).toHaveCount(1);
  await layout(an, testInfo, "giao-dien-momo");
  const top = async () => (await sheet.locator(".themes__row").last().boundingBox())!.y;
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // bảng trượt lên xong đã
  const before = await top();
  await sheet.getByRole("radio", { name: "Mặc định" }).check();
  await expect(sheet.locator(".momo")).toHaveCount(0);
  expect(await top()).toBe(before);
  await an.setViewportSize({ width: 375, height: 667 }); // iPhone thấp nhất: vẫn thấy đủ năm dòng
  await expect(sheet.locator(".themes__row").last()).toBeInViewport({ ratio: 1 });
  await an.setViewportSize({ width: 390, height: 844 });
});

test("hình hỏng: không có ô ảnh vỡ, vẫn học được", async () => {
  await an.route("**/momo*.webp", (route) => route.abort());
  await wear(an, "dau");
  await expect(an.locator(".momo")).toHaveCount(0);
  await start(an).click();
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  await an.unroute("**/momo*.webp");
});
