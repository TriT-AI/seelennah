// Mèo Momo. Điều phải giữ: chỉ có ở theme của mình, không cản việc học, và lượt tải hình không kể cho server biết ai đang học tới đâu.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { layout } from "./layout";
import { keepCode, newPhone, openApp } from "./phone";
import { answerCard, articles, cardOf, doCard, finishLesson, isQuiz, meanings, tap } from "./study";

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
  await expect(page.locator(".path")).toBeVisible();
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

// ----- Trong bài học -----

const inLesson = (page: Page) => page.locator(".study .momo");
/** Học tới một câu chọn nghĩa đang chờ trả lời. */
async function toMeanings(page: Page) {
  for (let i = 0; i < 40 && !((await meanings(page).isVisible()) && !(await articles(page).isVisible()) && (await page.locator(".study__word").isVisible())); i++) {
    if ((await isQuiz(page)) && (await articles(page).isVisible())) await tap(page, (await cardOf(page)).article!);
    else await doCard(page);
  }
  await expect(meanings(page)).toBeVisible();
}
/** Mở một chủ đề. */
async function open(page: Page, lesson: RegExp) {
  await wear(page, "dau");
  await expect(momo(page)).toHaveCount(1);
  asked.length = 0;
  await page.getByRole("button", { name: lesson }).click();
  await expect(page.locator(".study__card")).toBeVisible();
}

test("đang hỏi thì không có Momo; sai thì ngồi cạnh động viên, đúng thì ló lên; cả bài không tải thêm hình", async ({}, testInfo) => {
  await open(an, /Begrüßung/);
  await expect(inLesson(an)).toHaveCount(0); // từ mới: chỉ có từ
  await toMeanings(an);
  await expect(inLesson(an)).toHaveCount(0);

  const card = await cardOf(an);
  await tap(an, (await meanings(an).getByRole("button").allInnerTexts()).find((text) => text !== card.meaning)!);
  await expect(an.locator(".study .momo--inline.momo--tilt img")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "sai", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await tap(an, "Tiếp");
  await expect(inLesson(an)).toHaveCount(0);

  await toMeanings(an);
  await an.locator(".study__card").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // thẻ bay vào xong mới đo
  const word = an.locator(".study__word"), at = (await word.boundingBox())!;
  await tap(an, (await cardOf(an)).meaning);
  await expect(an.locator(".study .momo--peek img")).toBeVisible();
  expect((await word.boundingBox())!.y, "trả lời xong chữ không nhảy").toBeCloseTo(at.y, 0);
  await an.waitForTimeout(400); // ló lên xong
  await shot(an, "momo-dung");
  await expect(inLesson(an)).toHaveCount(0); // sang thẻ sau là Momo đi

  await finishLesson(an);
  await expect(an.locator(".hero--end .momo--cheer img")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "ket", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  expect(asked).toEqual([]);
});

/** Ghi lại mỗi lần app đọc tiếng Đức, và lúc Momo nhảy (tức là lúc meow). `leave`: thoát bài ngay lúc đó. */
const eavesdrop = (page: Page, leave: boolean) => page.evaluate((leave) => {
  const log: { what: "said" | "meow"; at: number }[] = ((window as any).log = []);
  HTMLMediaElement.prototype.play = async () => { log.push({ what: "said", at: performance.now() }); };
  window.SpeechSynthesis.prototype.speak = () => { log.push({ what: "said", at: performance.now() }); };
  const watch = new MutationObserver(() => {
    if (!document.querySelector(".study .momo--cheer")) return;
    watch.disconnect();
    log.push({ what: "meow", at: performance.now() });
    if (leave) document.querySelector<HTMLButtonElement>('[aria-label="Dừng học"]')!.click();
  });
  watch.observe(document.body, { subtree: true, childList: true });
}, leave);
const logged = (page: Page): Promise<{ what: string; at: number }[]> => page.evaluate(() => (window as any).log);
/** Trả lời đúng liền nhau tới khi Momo nhảy lên meow. */
async function untilMeow(page: Page) {
  for (let i = 0; i < 40; i++) {
    await expect(page.locator(".study__answer--right, .study__yes, .study__wrong")).toHaveCount(0);
    await answerCard(page);
    if ((await logged(page)).some((entry) => entry.what === "meow")) return;
    if (await page.getByText("Nhớ lại nè").isVisible()) await tap(page, "Tiếp");
    await page.clock.fastForward(1000);
  }
  throw new Error("Momo không nhảy lần nào");
}

test("ba câu đúng liền: Momo meow xong rồi mới đọc từ", async () => {
  await open(an, /Familie/);
  await eavesdrop(an, false);
  await untilMeow(an);
  const after = async () => { const log = await logged(an); return log.slice(log.findIndex((entry) => entry.what === "meow")); };
  await expect.poll(async () => (await after()).length).toBeGreaterThan(1);
  const [meow, said] = await after();
  expect(said!.at - meow!.at).toBeGreaterThan(450);
});

test("rời bài lúc đang meow: không còn tiếng đọc nào bật lên sau đó", async () => {
  await open(an, /Einkaufen/);
  await eavesdrop(an, true);
  await untilMeow(an);
  await expect(an.locator(".study__card")).toHaveCount(0);
  await an.clock.fastForward(3000);
  expect((await logged(an)).at(-1)!.what).toBe("meow");
});

test("iPhone thấp nhất, từ dài nhất bộ thẻ: Momo không đè chữ hay nút", async () => {
  await an.setViewportSize({ width: 375, height: 667 });
  await open(an, /Wohnen/);
  await toMeanings(an);
  const longest = deck.lessons.flatMap((lesson) => lesson.cards).map((card) => card.word).sort((a, b) => b.length - a.length)[0]!;
  const { meaning } = await cardOf(an);
  await an.locator(".study__word").evaluate((el, word) => { el.lastChild!.textContent = word; }, longest);
  await tap(an, meaning);
  await expect(an.locator(".momo--peek img")).toBeVisible();
  await an.waitForTimeout(400); // ló lên xong
  const found = await an.evaluate(() => {
    const cat = document.querySelector(".momo--peek")!.getBoundingClientRect();
    const hit = (el: Element) => { const r = el.getBoundingClientRect(); return r.left < cat.right && r.right > cat.left && r.top < cat.bottom && r.bottom > cat.top; };
    return [...document.querySelectorAll(".study__word, .study__kind, .level, .study__line button, .study__answers button, .study__bar, .flash p")].filter(hit).map((el) => el.className || el.textContent);
  });
  await shot(an, "momo-tu-dai");
  expect(found).toEqual([]);
  await an.evaluate(() => document.documentElement.classList.add("keyboard")); // bàn phím mở: chỗ còn lại là của câu hỏi
  await expect(an.locator(".momo--peek")).toBeHidden();
  await an.evaluate(() => document.documentElement.classList.remove("keyboard"));
  await an.setViewportSize({ width: 390, height: 844 });
});
