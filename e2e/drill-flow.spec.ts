// Xếp câu: chấm, giải thích, và không để lại dấu vết gì. Cử chỉ thì xem drill-drag-flow.spec.ts.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { type Sentence, written } from "../src/study/order";
import { learner, next, placed, shot, start } from "./drillSetup";
import { layout } from "./layout";
import { openApp } from "./phone";
import { arrange, doCard, drill, finishLesson, sentenceOf, tap } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const asked: string[] = []; // mọi lượt ra mạng; blob: là giọng đọc đã nằm sẵn trên máy
const cards = deck.lessons.flatMap((lesson) => lesson.cards);
const example = (sentence: Sentence) => cards.find((card) => card.id === sentence.id)!.example;
/** Bản mã của tiến độ. Lưu lại lần nữa thì iv phải khác. */
const vault = () => an.evaluate(() => new Promise<string>((done) => {
  const open = indexedDB.open("seelennah");
  open.onsuccess = () => {
    const get = open.result.transaction("vault").objectStore("vault").get("study");
    get.onsuccess = () => { open.result.close(); done(String(new Uint8Array(get.result.iv))); };
  };
}));

test.beforeAll(async ({ browser }) => {
  an = await learner(browser, 66);
  an.on("request", (request) => { if (!request.url().startsWith("blob:")) asked.push(request.url()); });
});

test("đang xếp thì không có Momo; đúng thì hiện ra, đọc cả câu rồi tự sang; không tải gì, không lưu gì", async ({}, testInfo) => {
  await start(an);
  const sentence = await next(an);
  await expect(an.locator(".study .momo")).toHaveCount(0);
  await expect(an.getByRole("button", { name: "Kiểm tra", exact: true })).toBeDisabled();
  await expect(drill(an).getByRole("status"), "VoiceOver chỉ đọc vùng báo tin đã có sẵn từ trước").toBeAttached();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "xep", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  const kept = await vault();
  asked.length = 0;
  const top = () => an.locator(".drill__line").evaluate((el) => (el as HTMLElement).offsetTop); // không tính chuyển động lúc thẻ hiện ra
  const before = await top();
  await arrange(an, sentence.tiles);
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  expect(await top(), "báo đúng thì khung câu đứng yên").toBe(before);
  await expect(an.locator(".drill__line--done")).toHaveText(new RegExp(sentence.tiles.at(-1)!, "i"));
  await shot(an, "xep-dung");
  await an.clock.fastForward(7000);
  await expect(an.locator(".drill__line--done")).toHaveCount(0);
  expect(await vault()).toBe(kept);
  expect(asked).toEqual([]);
});

test("giọng còn đang đọc câu thì chưa sang thẻ, để nhạc cuối bài không đè lên; đọc mãi không dứt thì cũng sang", async () => {
  const sentence = await next(an);
  await an.evaluate(() => Object.defineProperty(HTMLMediaElement.prototype, "paused", { configurable: true, get: () => false }));
  await an.evaluate(() => Object.defineProperty(HTMLMediaElement.prototype, "ended", { configurable: true, get: () => false }));
  await arrange(an, sentence.tiles);
  await an.clock.fastForward(3500);
  await expect(an.locator(".drill__line--done")).toBeVisible();
  await an.clock.fastForward(6000);
  await expect(an.locator(".drill__line--done")).toHaveCount(0);
  await an.reload(); // trả lại máy nghe thật
  await openApp(an, "Học tiếng Đức");
});

test("đủ 10 từ là giữ được lửa, dù thoát ở bài xếp câu", async () => {
  await next(an);
  await tap(an, "Dừng học");
  await expect(an.getByRole("button", { name: "Học thêm" })).toBeVisible();
});

test("dùng miếng thừa: hiện đúng lý do và câu mẫu, rồi gặp lại đúng một lần", async ({}, testInfo) => {
  await start(an);
  const sentence = await next(an, ({ extra, tiles }) => extra !== undefined && tiles.length >= 4);
  const line = [sentence.extra!.tile, ...sentence.tiles.slice(1)];
  await arrange(an, line);
  await expect(an.getByText(sentence.extra!.why)).toBeVisible();
  await expect(an.getByText(example(sentence), { exact: true })).toBeVisible();
  await expect(an.locator(".study .momo--inline.momo--tilt")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "xep-sai", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await tap(an, "Tiếp");
  let again = 0;
  while (await an.locator(".study__card").isVisible()) {
    if (await drill(an).isVisible() && (await sentenceOf(an)).id === sentence.id) {
      again++;
      await arrange(an, line);
      await tap(an, "Tiếp");
    } else await doCard(an);
  }
  expect(again).toBe(1);
});

test("xếp đúng cách khác thì vẫn đúng, và nói rõ câu đang đọc là câu mẫu", async () => {
  const sentence = await next(an, ({ orders }) => orders.length > 1);
  await arrange(an, sentence.orders[1]!);
  await expect(an.getByText("Cũng đúng. Câu mẫu:")).toBeVisible();
  await expect(an.getByText(written(sentence, sentence.tiles), { exact: true })).toBeVisible();
  await expect(an.locator(".drill__why")).toHaveCount(0);
  await an.clock.fastForward(5000); // chờ người đọc xong, không tự chạy
  await expect(an.getByText("Cũng đúng. Câu mẫu:")).toBeVisible();
  await shot(an, "xep-cach-khac");
});

test("hoàn tác ngay sau khi chấm: câu trống lại, xếp được lần nữa", async () => {
  await tap(an, "Hoàn tác");
  await expect(an.getByText("Cũng đúng. Câu mẫu:")).toHaveCount(0);
  expect(await placed(an)).toEqual([]);
  await expect(an.locator(".study .momo")).toHaveCount(0);
  await arrange(an, (await sentenceOf(an)).tiles);
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  await an.clock.fastForward(7000);
});

test("Cứu lửa: hết từ là xong, không có bài luyện", async () => {
  await an.clock.setSystemTime(Date.now() + 24 * 3600_000);
  await an.evaluate(() => localStorage.setItem("gio", "21"));
  await an.reload();
  await openApp(an, "Học tiếng Đức");
  await an.getByRole("button", { name: /^Cứu lửa/ }).click();
  await expect(an.locator(".study__card")).toBeVisible();
  while (await an.locator(".study__card").isVisible()) {
    await expect(an.locator("[data-drill]")).toHaveCount(0);
    await doCard(an);
  }
  await expect(an.locator(".hero--end")).toBeVisible();
  await start(an); // học thêm thì lại có
  await next(an);
  await finishLesson(an);
});
