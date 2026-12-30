// Câu hỏi mỗi ngày và ngày yêu giữa hai máy thật. Điều phải giữ: trước khi trả lời, máy kia không có trong tay cả bản mã lẫn chữ.
import { type Page, expect, test } from "@playwright/test";
import { questionText, SETS } from "../src/chat/questions";
import { keepCode, more, newPhone } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

const LONG = "Nguyễn Hoàng Bảo Trân Châu Đường Đen Ít";
let an: Page, binh: Page;
const sent: { page: Page; box: string }[] = [], got: { page: Page; raw: string }[] = [];
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(500);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
};
const sheet = (page: Page) => page.getByRole("dialog");
const strip = (page: Page) => page.locator(".chat > .banner--ask");
const close = async (page: Page) => { await sheet(page).getByRole("button", { name: "Đóng" }).click(); await expect(sheet(page)).toHaveCount(0); };
const love = (page: Page) => page.locator(".stage__love");
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 200), await newPhone(browser, { latitude: 0, longitude: 0 }, 200)];
  for (const [page, name] of [[an, LONG], [binh, "Bình"]] as const) {
    page.on("websocket", (ws) => {
      ws.on("framesent", ({ payload }) => { if (String(payload).startsWith('{"t":"daily"')) sent.push({ page, box: JSON.parse(String(payload)).box }); });
      ws.on("framereceived", ({ payload }) => got.push({ page, raw: String(payload) }));
    });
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
  for (const page of [an, binh]) {
    await expect(page.getByLabel("Tin nhắn mới")).toBeVisible();
    await expect(strip(page)).toHaveCount(1); // nhắc bật thông báo đi trước, mỗi lúc một việc
    await strip(page).getByRole("button", { name: "Bỏ qua" }).click();
  }
});

test("hai máy cùng một câu; trả lời trước thì người kia chỉ biết là đã trả lời", async () => {
  for (const page of [an, binh]) await expect(strip(page)).toContainText("Câu hỏi hôm nay");
  await shot(an, "cau-hoi-1-dai");
  await strip(an).getByRole("button", { name: "Trả lời" }).click();
  await strip(binh).getByRole("button", { name: "Trả lời" }).click();
  const asked = (await sheet(an).locator(".question").textContent())!;
  expect(SETS[0]!.ids.map(questionText)).toContain(asked);
  await expect(sheet(binh).locator(".question")).toHaveText(asked);
  await expect(sheet(an).getByRole("button", { name: "Gửi câu trả lời" })).toBeDisabled();
  const field = sheet(an).getByLabel("Câu trả lời của bạn");
  await field.fill("Thấy cười duyên <b>lắm</b>");
  // Bàn phím iPhone che nửa dưới mà trang không co lại: cả bảng phải nằm trong phần còn thấy, và ô đang gõ hiện trọn.
  const seen = await sheet(an).evaluate(async (dialog) => {
    await Promise.all(dialog.getAnimations().map((a) => a.finished)); // bảng còn đang trượt lên thì đo sai
    const root = document.documentElement, area = dialog.querySelector("textarea")!;
    root.classList.add("keyboard");
    root.style.setProperty("--height", "440px");
    area.scrollIntoView({ block: "nearest" });
    const at = [dialog, area].map((el) => el.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom }));
    window.visualViewport!.dispatchEvent(new Event("resize")); // app tự đo lại
    return at;
  });
  for (const { top, bottom } of seen) {
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(440);
  }
  await expect(an.locator("html")).not.toHaveClass(/keyboard/);
  await shot(an, "cau-hoi-2-soan");
  await sheet(an).getByRole("button", { name: "Gửi câu trả lời" }).click();
  await expect(sheet(an)).toContainText("Chờ Bình trả lời để cùng mở.");
  await expect(sheet(an).getByRole("textbox")).toHaveCount(0);
  await shot(an, "cau-hoi-3-cho");
  await expect(sheet(binh)).toContainText("đã trả lời.");
  await close(binh);
  await expect(strip(binh)).toContainText("Trả lời để cùng mở.");
  await shot(binh, "cau-hoi-4-dai-khoa");
});

test("tấn công: máy kia nối lại và xin lịch sử cũng không có bản mã trước khi trả lời", async () => {
  await binh.reload();
  await expect(strip(binh)).toContainText("Trả lời để cùng mở.");
  await strip(binh).getByRole("button", { name: "Trả lời" }).click();
  await sheet(binh).getByRole("button", { name: "Những ngày trước" }).click();
  await expect(sheet(binh)).toContainText("Chưa có ngày nào cả hai cùng trả lời.");
  await close(binh);
  const { box } = sent.find((s) => s.page === an)!;
  const frames = got.filter((g) => g.page === binh).map((g) => g.raw);
  expect(frames.some((raw) => raw.includes('"locked":true'))).toBe(true);
  expect(frames.join("")).not.toContain(box);
});

test("trả lời xong là cùng mở; mở lại app vẫn còn, không nhắc nữa, không sửa được", async () => {
  await close(an);
  await expect(strip(an)).toHaveCount(0);
  await strip(binh).getByRole("button", { name: "Trả lời" }).click();
  await sheet(binh).getByLabel("Câu trả lời của bạn").fill("Sao người này nói nhiều thế");
  await sheet(binh).getByRole("button", { name: "Gửi câu trả lời" }).click();
  await expect(sheet(binh).locator(".said").first()).toContainText("Thấy cười duyên <b>lắm</b>"); // HTML chỉ là chữ
  await expect(sheet(binh).locator(".said--mine")).toContainText("Sao người này nói nhiều thế");
  await shot(binh, "cau-hoi-5-da-mo");
  await expect(strip(an)).toContainText("Câu trả lời của Bình đã mở");
  await strip(an).getByRole("button", { name: "Xem" }).click();
  await expect(sheet(an)).toContainText("Sao người này nói nhiều thế");
  await close(an);
  await expect(strip(an)).toHaveCount(0);
  await an.reload();
  await expect(an.getByLabel("Tin nhắn mới")).toBeEnabled();
  await more(an);
  await sheet(an).getByRole("button", { name: "Câu hỏi mỗi ngày" }).click();
  await expect(sheet(an)).toContainText("Sao người này nói nhiều thế");
  await expect(sheet(an).getByRole("textbox")).toHaveCount(0);
  await close(an);
  await expect(strip(an)).toHaveCount(0);
  await close(binh);
});

test("ngày yêu: đặt ở một máy, hai máy cùng hiện; tên dài ở 375 px không đẩy mất số ngày; người kia đổi và bỏ được", async () => {
  await more(an);
  await shot(an, "cau-hoi-6-bang-them");
  await sheet(an).getByRole("button", { name: "Ngày yêu" }).click();
  await sheet(an).getByLabel("Ngày bắt đầu").fill(daysAgo(411));
  await shot(an, "cau-hoi-7-ngay-yeu");
  await sheet(an).getByRole("button", { name: "Lưu" }).click();
  for (const page of [an, binh]) await expect(love(page)).toHaveText("💛 Bên nhau: 412 ngày");
  await binh.setViewportSize({ width: 375, height: 667 });
  const at = (await love(binh).boundingBox())!, gear = (await binh.getByRole("button", { name: "Cài đặt" }).boundingBox())!;
  expect(at.x + at.width).toBeLessThanOrEqual(gear.x);
  expect(await binh.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await shot(binh, "cau-hoi-8-ten-dai");
  await more(binh);
  await expect(sheet(binh).getByRole("button", { name: "Ngày yêu" })).toContainText("412 ngày");
  await sheet(binh).getByRole("button", { name: "Ngày yêu" }).click();
  await sheet(binh).getByLabel("Ngày bắt đầu").fill(daysAgo(99));
  await sheet(binh).getByRole("button", { name: "Lưu" }).click();
  for (const page of [an, binh]) await expect(love(page)).toHaveText("💛 Bên nhau: Tròn 100 ngày");
  await an.reload();
  await expect(love(an)).toHaveText("💛 Bên nhau: Tròn 100 ngày");
  await more(an);
  await sheet(an).getByRole("button", { name: "Ngày yêu" }).click();
  await sheet(an).getByRole("button", { name: "Bỏ ngày yêu" }).click();
  for (const page of [an, binh]) await expect(love(page)).toHaveCount(0);
});

test("máy chạy nhanh hơn server một ngày: báo đã đóng mà chữ còn nguyên; ẩn và tắt nhắc", async () => {
  await an.evaluate((day) => { const now = Date.now; Date.now = () => now() + day; }, 86_400_000);
  await more(an);
  await sheet(an).getByRole("button", { name: "Câu hỏi mỗi ngày" }).click();
  await sheet(an).getByLabel("Câu trả lời của bạn").fill("Trả lời sớm một ngày");
  await sheet(an).getByRole("button", { name: "Gửi câu trả lời" }).click();
  await expect(sheet(an).getByRole("alert")).toHaveText("Câu này đã đóng. Trả lời câu hôm nay nhé.");
  await expect(sheet(an).getByLabel("Câu trả lời của bạn")).toHaveValue("Trả lời sớm một ngày");
  await close(an);
  await expect(strip(an)).toContainText("Câu hỏi hôm nay");
  await strip(an).getByRole("button", { name: "Ẩn câu hỏi hôm nay" }).click();
  await expect(strip(an)).toHaveCount(0);
  await more(an);
  await sheet(an).getByRole("button", { name: "Câu hỏi mỗi ngày" }).click();
  const nudge = sheet(an).getByRole("switch", { name: "Nhắc trên màn chat" });
  await expect(nudge).toBeChecked();
  await nudge.click();
  await expect(nudge).not.toBeChecked();
});
