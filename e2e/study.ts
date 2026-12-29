// Làm bài học tiếng Đức như một người học thật: dùng chung giữa flow.spec.ts và momo-flow.spec.ts.
import { type Page, expect } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { cloze } from "../src/study/exercise";

const cardsAll = deck.lessons.flatMap((lesson) => lesson.cards);
const dictionary = new Map(cardsAll.map((card) => [card.word, card]));
/** Nút bỏ qua cú chạm thừa ngay sau khi đổi màn, nên tua đồng hồ rồi mới bấm. */
export async function tap(page: Page, name: string | RegExp) {
  await page.clock.fastForward(350);
  await page.getByRole("button", { name, ...(typeof name === "string" && { exact: true }) }).click();
}
export const isQuiz = (page: Page) => page.getByText("Kiểm tra nhanh").isVisible();
export const cardOf = async (page: Page) => {
  const word = await page.locator(".study__word").innerText();
  return (dictionary.get(word) ?? dictionary.get(word.replace(/^(der|die|das) /, "")))!; // "die Eltern" là cả từ
};
export const bar = async (page: Page) => {
  const el = page.getByRole("progressbar");
  return Number(await el.getAttribute("aria-valuenow")) / Number(await el.getAttribute("aria-valuemax"));
};
export const isMeet = (page: Page) => page.getByText("Từ mới ✨").isVisible();
export const articles = (page: Page) => page.getByRole("group", { name: "Mạo từ nào?" });
export const meanings = (page: Page) => page.getByRole("group", { name: "Nghĩa là gì?" });
/** Mở mặt sau của thẻ lật, chọn đúng hết. */
async function reveal(page: Page) {
  const card = await cardOf(page);
  if (!card.article) return tap(page, "Lật thẻ");
  await tap(page, card.article);
  if (await page.getByText("Số nhiều là gì?").isVisible()) await tap(page, card.plural!);
}
/** Thẻ trước đã bay đi, thẻ sau đã hiện. */
const settled = (page: Page) => expect(page.locator(".study__answer--right, .study__yes, .study__wrong")).toHaveCount(0);
/** Trả lời đúng thẻ đang hiện, dù là dạng gì, và không chờ gì thêm. Riêng bài nghe thì có thể trượt: từ bị giấu. */
export async function answerCard(page: Page) {
  if (await isMeet(page)) await tap(page, "Tiếp");
  else if (await page.getByLabel("Câu trả lời").isVisible()) {
    const meaning = await page.locator(".study__prompt").innerText();
    const first = (await page.locator(".study__card .hint").innerText()).match(/“(.)”/)![1];
    const card = cardsAll.find((c) => c.meaning === meaning && c.word.startsWith(first!))!;
    await page.getByLabel("Câu trả lời").fill(card.article ? `${card.article} ${card.word}` : card.word);
    await tap(page, "Kiểm tra");
  } else if (await page.locator(".study__gap").isVisible()) {
    const hint = await page.locator(".study__card .hint").innerText();
    const card = cardsAll.find((c) => c.exampleMeaning === hint && cloze(c))!;
    await tap(page, cloze(card)!.answer);
  } else if (await isQuiz(page)) {
    if (!(await page.locator(".study__word").isVisible())) { // bài nghe
      await page.clock.fastForward(350);
      await meanings(page).getByRole("button").first().click();
    } else {
      if (await articles(page).isVisible()) await tap(page, (await cardOf(page)).article!);
      await tap(page, (await cardOf(page)).meaning);
    }
  } else {
    await reveal(page);
    await tap(page, /^Nhớ rồi/);
  }
}
/** Làm đúng một thẻ rồi chờ sang thẻ sau. */
export async function doCard(page: Page) {
  await settled(page);
  const before = await bar(page);
  await answerCard(page);
  if (await page.getByText("Nhớ lại nè").isVisible()) await tap(page, "Tiếp");
  await page.clock.fastForward(1000); // khỏi chờ thẻ bay đi
  // Thẻ nào xong thanh cũng phải nhích lên.
  await expect.poll(() => bar(page)).toBeGreaterThan(before);
  await settled(page);
}
export async function finishLesson(page: Page) {
  await expect(page.locator(".study__card")).toBeVisible(); // màn học đổi sau một khung hình (chuyển màn), chờ nó rồi mới đếm thẻ
  for (let i = 0; i < 100 && (await page.locator(".study__card").isVisible()); i++) await doCard(page);
}
