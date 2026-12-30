// Sổ Momo: chạm ra kiểu mới thì vào sổ, và không gì trong đó rời khỏi máy.
import { type Page, expect, test } from "@playwright/test";
import { layout } from "./layout";
import { keepCode, newPhone, openApp } from "./phone";
import { finishLesson } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const sent: string[] = []; // mọi lượt gọi ra mạng, kể cả nội dung gửi đi
const book = (page: Page) => page.getByRole("dialog", { name: "Sổ Momo" });
const openBook = async (page: Page) => { await page.getByRole("button", { name: "Sổ Momo" }).click(); await expect(book(page)).toBeVisible(); };
const news = (page: Page) => page.locator(".momo__news");

async function wear(page: Page, theme: string) {
  await page.evaluate((id) => localStorage.setItem("theme", id), theme);
  await page.reload();
  await openApp(page, "Học tiếng Đức");
  await expect(page.locator(".path")).toBeVisible();
}
/** Chạm quả dâu: kiểu nào ra cũng là "Giữ dâu" hoặc "Măm dâu", trừ lúc hiếm thì xoay vòng. */
async function pokeBerry(page: Page) {
  const box = (await page.getByRole("button", { name: "Vuốt ve Momo" }).boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.66, box.y + box.height * 0.55);
}

test.beforeAll(async ({ browser }) => {
  an = await newPhone(browser, { latitude: 0, longitude: 0 }, 67);
  an.on("request", (r) => { if (!/^(blob|data):/.test(r.url())) sent.push(`${r.method()} ${r.url()} ${r.postData() ?? ""}`); }); // blob, data: đã nằm trong máy
  await an.addInitScript(() => { Date.prototype.getHours = () => 15; });
  await an.goto("/");
  await an.getByRole("button", { name: "Bắt đầu" }).click();
  await an.getByLabel("Tên gọi").fill("An");
  await an.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await keepCode(an);
});

test("theme không có mèo thì không có sổ", async () => {
  await wear(an, "macdinh");
  await expect(an.getByRole("button", { name: "Tắt âm thanh" })).toBeVisible();
  await expect(an.getByRole("button", { name: "Sổ Momo" })).toHaveCount(0);
});

test("sổ trắng: 18 gợi ý, chưa có con mèo nào; Momo tự chào không tính là đã gặp", async ({}, testInfo) => {
  await wear(an, "dau");
  await expect(an.locator(".momo__say")).toBeVisible(); // lời chào
  await openBook(an);
  await expect(book(an).getByText("Đã gặp 0/18 kiểu", { exact: false })).toBeVisible();
  await expect(book(an).getByRole("listitem")).toHaveCount(18);
  await expect(book(an).locator(".momo")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "so-trang", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await book(an).getByRole("button", { name: "Đóng" }).click();
  await expect(book(an)).toHaveCount(0);
});

test("chạm ra kiểu mới thì Momo báo vào sổ, gặp lại thì thôi; mở lại app vẫn còn", async () => {
  sent.length = 0;
  await pokeBerry(an);
  await expect(news(an)).toHaveText("Vào sổ · 1/18");
  await an.evaluate(() => localStorage.setItem("momo-so", JSON.stringify(["guard", "munch", "twirl", "pet", "word"])));
  await an.clock.fastForward(5000);
  await pokeBerry(an);
  await expect(an.locator(".hero .momo:is(.momo--guard, .momo--munch, .momo--twirl)")).toBeVisible();
  await expect(news(an)).toHaveCount(0);
  await wear(an, "dau");
  await openBook(an);
  await expect(book(an).getByText("Đã gặp 5/18 kiểu", { exact: false })).toBeVisible();
  await expect(book(an).locator(".momo")).toHaveCount(5);
});

test("chạm vào trang thì diễn lại rồi thôi; chưa gặp thì không bấm được", async () => {
  await book(an).getByRole("button", { name: "Giữ dâu" }).click();
  await expect(book(an).locator(".momo--live")).toHaveCount(1);
  await expect(book(an).locator(".momo--live.momo--guard")).toBeVisible();
  await expect(book(an).getByRole("button", { name: "Giữ dâu" })).toContainText("Của Momo mà!"); // đang diễn thì hiện nghĩa
  await expect(book(an).locator(".momo--live")).toHaveCount(0);
  await expect(book(an).getByRole("button", { name: "Giữ dâu" })).toContainText("Das ist meine!");
  await expect(book(an).getByRole("button", { name: "Dỗi" })).toHaveCount(0);
  await book(an).getByRole("button", { name: "Đóng" }).click();
  await expect(book(an)).toHaveCount(0);
});

test("học xong một bài thì có trang Ăn mừng", async () => {
  await an.getByRole("button", { name: /Begrüßung/ }).click();
  await finishLesson(an);
  await expect(an.locator(".hero--end .momo--feast")).toBeVisible();
  await an.getByRole("button", { name: "Xong", exact: true }).click();
  await openBook(an);
  await expect(book(an).getByRole("button", { name: "Ăn mừng" })).toBeVisible();
  await book(an).getByRole("button", { name: "Đóng" }).click();
  await expect(book(an)).toHaveCount(0);
});

test("sổ đủ 18 trang: vừa ba cỡ iPhone, sáng và tối", async ({}, testInfo) => {
  await an.evaluate(() => localStorage.setItem("momo-so", JSON.stringify(["pet", "wink", "lean", "sneeze", "blep", "guard", "munch", "giggle", "hop", "purr", "swish", "frown", "sulk", "forgive", "yawn", "word", "twirl", "feast"])));
  await openBook(an);
  await expect(book(an).getByText("Đủ bộ rồi!", { exact: false })).toBeVisible();
  await expect(book(an).locator(".momo")).toHaveCount(18);
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "so-du", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await book(an).getByRole("button", { name: "Đóng" }).click();
  await expect(book(an)).toHaveCount(0);
});

// Kẻ đọc log server muốn biết bạn chơi với mèo lúc nào: không lượt gọi nào được mang dấu vết của sổ.
test("chơi với Momo và mở sổ không gọi gì ra mạng", async () => {
  await wear(an, "dau");
  await expect(an.locator(".hero .momo")).toBeVisible();
  await expect(an.getByText("Đã lưu bản sao")).toBeVisible(); // mở màn Học thì app đồng bộ tiến độ: xong hẳn rồi mới đếm. Mạng chậm thì "networkidle" tới trước cả lượt đó
  sent.length = 0;
  await an.evaluate(() => localStorage.removeItem("momo-so"));
  await pokeBerry(an);
  await expect(news(an)).toBeVisible();
  await openBook(an);
  await book(an).getByRole("listitem").getByRole("button").first().click();
  await expect(book(an).locator(".momo--live")).toHaveCount(1);
  // icon-192.png: trình duyệt tự tải biểu tượng trang sau khi mở, có chơi hay không cũng vậy
  expect(sent.filter((line) => !line.endsWith("/icons/icon-192.png "))).toEqual([]);
});
