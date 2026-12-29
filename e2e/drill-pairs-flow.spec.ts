// Nối từ với nghĩa: chạm bên nào trước cũng được, sai thì không mất gì, xong thì tự sang và không bao giờ quay lại.
import { type Page, expect, test } from "@playwright/test";
import { learner, shot, start } from "./drillSetup";
import { layout } from "./layout";
import { doCard, eavesdrop, finishLesson, logged, meaningTiles, pairs, tap, toPairs, translate, wordTiles } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const asked: string[] = []; // mọi lượt ra mạng; blob: là giọng đọc đã nằm sẵn trên máy
const next = () => toPairs(an, () => start(an));
const words = () => wordTiles(an).allInnerTexts();
const left = (text: string) => wordTiles(an).and(an.getByRole("button", { name: text, exact: true }));
const right = (text: string) => meaningTiles(an).and(an.getByRole("button", { name: text, exact: true }));
const match = async (word: string) => { await left(word).click(); await right(translate(word)).click(); };
const open = (page: Page) => pairs(page).locator("button:enabled").count();

test.beforeAll(async ({ browser }) => { 
  an = await learner(browser, 68);
  an.on("request", (request) => { if (!request.url().startsWith("blob:")) asked.push(request.url()); });
});

test("bài đầu kết thúc bằng nối cặp: vừa ba cỡ iPhone, sáng và tối; 375×667 thấy đủ năm hàng", async ({}, testInfo) => {
  await start(an);
  await next();
  await expect(an.locator(".study .momo")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "noi", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await an.setViewportSize({ width: 375, height: 667 });
  await expect(wordTiles(an)).toHaveCount(5);
  for (const tile of [wordTiles(an).last(), meaningTiles(an).last()]) await expect(tile).toBeInViewport({ ratio: 1 });
  expect(await pairs(an).locator("button").evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent)), "không chữ nào bị cắt").toEqual([]);
  await shot(an, "noi-nho");
  await an.setViewportSize({ width: 390, height: 844 });
});

test("chạm lại ô đang chọn là bỏ chọn; chạm ô khác cùng cột là đổi", async () => {
  const [a, b] = await words();
  await left(a!).click();
  await expect(left(a!)).toHaveAttribute("aria-pressed", "true");
  await left(b!).click();
  await expect(left(a!)).toHaveAttribute("aria-pressed", "false");
  await expect(left(b!)).toHaveAttribute("aria-pressed", "true");
  await left(b!).click();
  await expect(pairs(an).locator("[aria-pressed=true]")).toHaveCount(0);
});

test("nối sai: báo chưa khớp, hai ô bỏ chọn, chưa cặp nào mất, nối tiếp được ngay", async () => {
  const [a, b] = await words();
  await left(a!).click();
  await right(translate(b!)).click();
  await expect(pairs(an).getByRole("status")).toHaveText("Chưa khớp");
  await shot(an, "noi-sai");
  await expect(pairs(an).locator("[aria-pressed=true]")).toHaveCount(0);
  expect(await open(an)).toBe(10);
  await match(a!);
  await expect(left(a!)).toBeDisabled();
  await expect(right(translate(a!))).toBeDisabled();
  expect(await open(an)).toBe(8);
});

test("bắt đầu từ bên nghĩa cũng được; có trượt thì không Momo; xong thì sang màn kết thúc; không tải gì", async () => {
  asked.length = 0;
  for (const word of (await words()).slice(1)) {
    await right(translate(word)).click();
    await left(word).click();
  }
  await expect(pairs(an)).toHaveClass(/pairs--done/);
  expect(await an.locator(".study .momo").count(), "đếm ngay: chờ thì app đã sang màn khác, lúc đó lúc nào cũng là 0").toBe(0);
  expect(asked, "nối cặp thì không có lượt nào ra mạng").toEqual([]);
  await an.clock.fastForward(7000);
  await expect(an.locator(".hero--end")).toBeVisible();
});

test("hoàn tác sau khi nối xong: năm cặp mới tinh; nối không trượt thì có Momo", async () => {
  await start(an);
  await next();
  for (const word of await words()) await match(word);
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  await shot(an, "noi-xong");
  await tap(an, "Hoàn tác");
  expect(await open(an)).toBe(10);
  await expect(an.locator(".study .momo")).toHaveCount(0);
  await doCard(an);
  await expect(an.locator(".hero--end")).toBeVisible();
});

test("chỉ dùng bàn phím: con trỏ không rơi mất sau mỗi cặp", async () => {
  await start(an);
  await next();
  for (const word of (await words()).slice(0, 4)) {
    await left(word).focus();
    await an.keyboard.press("Enter");
    await right(translate(word)).focus();
    await an.keyboard.press("Enter");
    expect(await an.evaluate(() => document.activeElement?.matches("[data-drill=pairs] button:enabled"))).toBe(true);
  }
  await finishLesson(an);
});

test("cặp cuối có meow: đọc sau meow, và chỉ đọc một lần", async () => {
  await start(an);
  await next();
  await eavesdrop(an, false);
  // Bài trước đó đúng mấy câu thì không biết, nên nối nhiều lượt tới khi trúng lần thứ ba liên tiếp.
  for (let i = 0; i < 4; i++) {
    const all = await words();
    for (const word of all.slice(0, -1)) await match(word);
    await an.evaluate(() => { (window as any).log.length = 0; }); // chỉ còn nghe cặp cuối
    await match(all.at(-1)!);
    if ((await logged(an)).some((entry) => entry.what === "meow")) break;
    await tap(an, "Hoàn tác"); // không làm mất chuỗi đúng
  }
  await an.waitForTimeout(1300); // quá lúc đọc, để thấy cả tiếng đọc thừa
  const log = await logged(an);
  expect(log.map((entry) => entry.what)).toEqual(["meow", "said"]);
  expect(log[1]!.at - log[0]!.at).toBeGreaterThan(450);
});
