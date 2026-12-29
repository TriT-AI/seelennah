// Dùng chung cho drill-flow (chấm và lưu) và drill-drag-flow (cử chỉ): hai file độc lập để chạy song song được.
import { type Browser, type Page, expect } from "@playwright/test";
import type { Sentence } from "../src/study/order";
import { keepCode, newPhone, openApp } from "./phone";
import { lineOf, tap, toDrill } from "./study";

/** Một máy mới, theme Dâu tây, đang ở màn Học. Giờ lấy từ localStorage "gio", mặc định 15. */
export const learner = async (browser: Browser, ipBase: number): Promise<Page> => (await learnerWithCode(browser, ipBase)).page;

/** Như trên, kèm mã khôi phục để vào bằng máy thứ hai. */
export async function learnerWithCode(browser: Browser, ipBase: number): Promise<{ page: Page; code: string }> {
  const page = await newPhone(browser, { latitude: 0, longitude: 0 }, ipBase);
  page.setDefaultTimeout(5000); // hụt một nút thì báo ngay, không treo tới hết giờ của test
  await page.addInitScript(() => {
    Date.prototype.getHours = () => Number(localStorage.getItem("gio") ?? 15);
    localStorage.setItem("theme", "dau");
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill("An");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  const code = await keepCode(page);
  await openApp(page, "Học tiếng Đức");
  return { page, code };
}
export async function start(page: Page) {
  const done = page.getByRole("button", { name: "Xong", exact: true });
  if (await done.isVisible()) await tap(page, "Xong");
  await page.getByRole("button", { name: /^(Học 10 từ hôm nay|Học tiếp|Học thêm)/ }).click();
  await expect(page.locator(".study__card")).toBeVisible();
}
/** Học tới bài xếp câu kế tiếp, mở bài mới nếu cần. */
export const next = (page: Page, like?: (sentence: Sentence) => boolean) => toDrill(page, () => start(page), like);
/** Các miếng đang nằm trong câu, viết thường và bỏ dấu cuối: miếng đầu hiện chữ hoa, đủ câu thì có dấu. */
export const placed = async (page: Page) => (await lineOf(page).getByRole("button").allInnerTexts()).map((text) => text.toLowerCase().replace(/[.!?]$/, ""));
export const low = (tiles: string[]) => tiles.map((tile) => tile.toLowerCase());
export const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined);
