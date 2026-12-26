// Thả tim và trả lời giữa hai máy thật. Điều phải giữ: server không phân biệt được chúng với tin thường, và khung trích không bao giờ
// lấy chữ từ máy kia.
import { type Page, expect, test } from "@playwright/test";
import { keepCode, newPhone } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page, binh: Page;
const frames: Record<string, unknown>[] = []; // mọi khung tin hai máy gửi lên server
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(500);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
};
const box = (page: Page) => page.getByLabel("Tin nhắn mới");
const say = async (page: Page, text: string) => { await box(page).fill(text); await page.getByRole("button", { name: "Gửi", exact: true }).click(); };
const row = (page: Page, text: string) => page.locator(".messages__row", { has: page.locator(".bubble", { hasText: text }) });
const menu = (page: Page) => page.getByRole("dialog", { name: "Tin nhắn" });
/** Nhấn giữ như ngón tay. */
const hold = async (page: Page, target: string, ms = 600) => {
  const at = (await page.locator(target).last().boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
};
const openMenu = async (page: Page, text: string) => {
  await row(page, text).locator(".bubble").click({ button: "right" });
  await expect(menu(page)).toBeVisible();
};

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 235), await newPhone(browser, { latitude: 0, longitude: 0 }, 235)];
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
    page.on("websocket", (ws) => ws.on("framesent", ({ payload }) => { if (String(payload).includes('"msg"')) frames.push(JSON.parse(String(payload))); }));
    await page.goto("/");
    await page.getByRole("button", { name: "Bắt đầu" }).click();
    await page.getByLabel("Tên gọi").fill(name);
    await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
    await keepCode(page);
  }
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: /^Tôi được mời/ }).click();
  await binh.getByLabel("Hoặc dán mã").fill(code);
  await binh.getByRole("button", { name: "Tiếp tục" }).click();
  for (const page of [an, binh]) await page.getByRole("button", { name: "Giống nhau" }).click();
  for (const page of [an, binh]) await expect(box(page)).toBeVisible();
});

test("nhấn giữ là mở bảng; thả, đổi, bỏ biểu tượng thấy ở cả hai máy", async () => {
  await say(binh, "Tối nay ăn phở nha");
  await expect(row(an, "Tối nay")).toBeVisible();
  await hold(an, ".bubble");
  await expect(menu(an)).toBeVisible();
  for (const button of await menu(an).getByRole("button").all()) {
    const size = (await button.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
  }
  await shot(an, "tim-1-bang");
  await menu(an).getByRole("button", { name: "Thương" }).click();
  for (const page of [an, binh]) await expect(row(page, "Tối nay").locator(".reactions")).toContainText("❤️");
  await openMenu(binh, "Tối nay");
  await menu(binh).getByRole("button", { name: "Thương" }).click();
  for (const page of [an, binh]) await expect(row(page, "Tối nay").locator(".reactions")).toContainText("❤️ 2");
  await shot(binh, "tim-2-hai-nguoi");
  await openMenu(an, "Tối nay");
  await expect(menu(an).getByRole("button", { name: "Thương" })).toHaveAttribute("aria-pressed", "true");
  await menu(an).getByRole("button", { name: "Cười" }).click();
  await expect(row(binh, "Tối nay").locator(".reactions")).toContainText("An thả Cười, Bạn thả Thương");
  await openMenu(binh, "Tối nay");
  await menu(binh).getByRole("button", { name: "Thương" }).click();
  await expect(row(an, "Tối nay").locator(".reactions")).toHaveText(/^Bạn thả Cười😂$/);
  await expect(an.locator(".bubble")).toHaveCount(1); // không lượt thả nào thành bong bóng
});

test("tấn công: khung gửi lên server không cho biết đâu là thả tim", async () => {
  expect(frames.length).toBeGreaterThanOrEqual(5);
  for (const frame of frames) expect(Object.keys(frame)).toEqual(["t", "id", "box"]);
  expect(new Set(frames.map((f) => (f.box as string).length)).size).toBe(1);
});

test("trả lời: thanh trích, bàn phím mở, khung trích ở cả hai máy, chạm là tới tin gốc", async () => {
  await openMenu(an, "Tối nay");
  await menu(an).getByRole("button", { name: "Trả lời" }).click();
  await expect(menu(an)).toHaveCount(0);
  await expect(an.locator(".replying")).toHaveText("Trả lời BìnhTối nay ăn phở nha");
  await expect(box(an)).toBeFocused();
  await shot(an, "tim-3-dang-tra-loi");
  await say(an, "Phở bò hay phở gà");
  await expect(an.locator(".replying")).toHaveCount(0);
  await expect(row(an, "Phở bò").locator(".quote")).toHaveText("Trả lời: BìnhTối nay ăn phở nha");
  await expect(row(binh, "Phở bò").locator(".quote")).toHaveText("Trả lời: BạnTối nay ăn phở nha");
  await shot(binh, "tim-4-khung-trich");
  await row(binh, "Phở bò").locator(".quote").click();
  await expect(binh.locator(".messages__row--goal")).toContainText("Tối nay");
  await say(an, "Tin sau thì không trích nữa");
  await expect(row(binh, "Tin sau").locator(".quote")).toHaveCount(0);
});

test("trả lời bằng sticker; bỏ trả lời thì gửi như thường", async () => {
  await openMenu(binh, "Phở bò");
  await menu(binh).getByRole("button", { name: "Trả lời" }).click();
  await binh.getByRole("button", { name: "Chọn sticker" }).click();
  await binh.getByRole("button", { name: "Gửi sticker Ngon" }).click();
  await expect(an.locator(".messages__row", { has: an.locator("img[alt='😋']") }).locator(".quote")).toContainText("Phở bò hay phở gà");
  await expect(binh.locator(".replying")).toHaveCount(0);
  await openMenu(binh, "Phở bò");
  await menu(binh).getByRole("button", { name: "Trả lời" }).click();
  await binh.getByRole("button", { name: "Bỏ trả lời" }).click();
  await say(binh, "Uống trà đá luôn");
  await expect(row(an, "Uống trà đá luôn").locator(".quote")).toHaveCount(0);
});

test("chạm nhanh, cuộn từ trên bong bóng: không mở bảng; giữ trúng link: mở bảng chứ không mở link", async () => {
  await say(binh, "Quán đây https://vi.wikipedia.org/wiki/Pho");
  const link = an.locator(".bubble a").last();
  await expect(link).toBeVisible();
  await hold(an, ".bubble", 100);
  const at = (await row(an, "Uống trà đá luôn").locator(".bubble").boundingBox())!;
  await an.mouse.move(at.x + 20, at.y + 10);
  await an.mouse.down();
  await an.mouse.move(at.x + 20, at.y + 60, { steps: 4 });
  await an.waitForTimeout(600);
  await an.mouse.up();
  await expect(menu(an)).toHaveCount(0);
  const pages = an.context().pages().length;
  await hold(an, ".bubble a");
  await expect(menu(an)).toBeVisible();
  await an.waitForTimeout(300);
  expect(an.context().pages()).toHaveLength(pages);
  await menu(an).getByRole("button", { name: "Sao chép" }).click();
  expect(await an.evaluate(() => navigator.clipboard.readText())).toBe("Quán đây https://vi.wikipedia.org/wiki/Pho");
});

test("chỉ dùng bàn phím cũng mở được bảng", async () => {
  await row(an, "Uống trà đá luôn").getByRole("button", { name: "Tùy chọn tin nhắn" }).focus();
  await an.keyboard.press("Enter");
  await expect(menu(an)).toBeVisible();
  await an.keyboard.press("Escape");
  await expect(menu(an)).toHaveCount(0);
});

test("mất mạng lúc thả tim: có mạng lại thì tự gửi", async () => {
  await an.context().setOffline(true);
  await openMenu(an, "Uống trà đá luôn");
  await menu(an).getByRole("button", { name: "Thích" }).click();
  await expect(row(an, "Uống trà đá luôn").locator(".reactions")).toContainText("👍");
  await expect(row(binh, "Uống trà đá luôn").locator(".reactions")).toHaveCount(0);
  await an.context().setOffline(false);
  await expect(row(binh, "Uống trà đá luôn").locator(".reactions")).toContainText("👍", { timeout: 30_000 });
});

test("mở lại app: biểu tượng và khung trích còn nguyên, không báo động; 375 px không tràn ngang", async () => {
  await binh.setViewportSize({ width: 375, height: 700 });
  await binh.reload();
  await expect(row(binh, "Tối nay").locator(".reactions")).toContainText("😂");
  await expect(row(binh, "Phở bò").locator(".quote")).toContainText("Tối nay ăn phở nha");
  await expect(binh.getByText("tin bị sửa")).toHaveCount(0);
  expect(await binh.locator(".messages").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await shot(binh, "tim-5-mo-lai");
});
