// Làm bài học tiếng Đức như một người học thật: dùng chung giữa flow.spec.ts và momo-flow.spec.ts.
import { type Page, expect } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { spoken } from "../src/study/audio";
import { cloze, examplesOf } from "../src/study/exercise";
import type { Sentence } from "../src/study/order";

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
/** Câu hỏi về khuôn của động từ. */
export const frames = (page: Page) => page.getByRole("group", { name: "Đi với gì?" });
/** Bài xếp câu đang hiện. */
export const drill = (page: Page) => page.locator('[data-drill="order"]');
export const bankOf = (page: Page) => page.getByRole("group", { name: "Các miếng" });
export const lineOf = (page: Page) => page.getByRole("group", { name: "Câu đang xếp" });
/** Bài nối cặp đang hiện. */
export const pairs = (page: Page) => page.locator('[data-drill="pairs"]');
export const wordTiles = (page: Page) => page.getByRole("group", { name: "Từ" }).getByRole("button");
export const meaningTiles = (page: Page) => page.getByRole("group", { name: "Nghĩa" }).getByRole("button");
export const translate = (word: string) => cardsAll.find((card) => spoken(card) === word)!.meaning;
/** Nối hết các cặp còn lại. */
export async function connect(page: Page) {
  const open = page.locator(".pairs button:enabled");
  for (let word = wordTiles(page).and(open).first(); await word.isVisible(); ) {
    const meaning = translate(await word.innerText());
    await word.click();
    await meaningTiles(page).and(open).getByText(meaning, { exact: true }).click();
  }
}
/** Học tới bài nối cặp kế tiếp. Hết bài thì mở bài mới bằng `again`. */
export async function toPairs(page: Page, again: () => Promise<void>) {
  for (let i = 0; i < 100; i++) {
    if (await pairs(page).isVisible()) return;
    if (await page.locator(".study__card").isVisible()) await doCard(page);
    else await again();
  }
  throw new Error("không gặp bài nối cặp nào");
}
/** Điểm ngữ pháp của thẻ đang hiện. Thẻ xếp câu thường thì không có. */
export const pointOf = async (page: Page) => {
  const label = await page.locator(".study__kind").innerText();
  return deck.grammar.find(({ title }) => label.startsWith(`${title} `));
};
/** Câu hỏi của bậc hiểu đang hiện. */
export const questionOf = async (page: Page) => {
  const text = await page.locator(".grammar__text").innerText(), ask = await page.locator(".drill__ask").innerText();
  return (await pointOf(page))!.questions.find((question) => question.text === text && question.ask === ask)!;
};
/** Câu của bậc gõ đang hiện. */
export const typedOf = async (page: Page) => {
  const meaning = await page.locator(".drill__ask").innerText();
  return (await pointOf(page))!.sentences.find((item) => item.meaning === meaning)!;
};
/** Câu đang hỏi, nhận ra bằng nghĩa tiếng Việt. */
export const sentenceOf = async (page: Page): Promise<Sentence> => {
  const meaning = await page.locator(".drill__ask").innerText(), point = await pointOf(page);
  if (point) return point.sentences.find((item) => item.meaning === meaning)!.sentence;
  return deck.sentences.find((sentence) => cardsAll.find((card) => card.id === sentence.id)!.exampleMeaning === meaning)!;
};
export const place = (page: Page, tile: string) => bankOf(page).getByRole("button", { name: tile, exact: true }).click();
/** Chạm lần lượt các miếng rồi bấm Kiểm tra. */
export async function arrange(page: Page, tiles: string[]) {
  await page.clock.fastForward(350);
  for (const tile of tiles) await place(page, tile);
  await tap(page, "Kiểm tra");
}
/** Học tới một bài xếp câu của từ vựng có câu như `like`. Câu ngữ pháp thì làm rồi đi qua: sai là sang câu khác, không gặp lại. Hết bài thì mở bài mới bằng `again`. */
export async function toDrill(page: Page, again: () => Promise<void>, like: (sentence: Sentence) => boolean = () => true) {
  for (let i = 0; i < 200; i++) {
    if (await drill(page).isVisible() && !(await pointOf(page)) && like(await sentenceOf(page))) return sentenceOf(page);
    if (await page.locator(".study__card").isVisible()) await doCard(page);
    else await again();
  }
  throw new Error("không gặp bài xếp câu nào như vậy");
}
/** Mở mặt sau của thẻ lật, chọn đúng hết. */
async function reveal(page: Page) {
  const card = await cardOf(page);
  if (!card.article) return tap(page, "Lật thẻ");
  await tap(page, card.article);
  if (await page.getByText("Số nhiều là gì?").isVisible()) await tap(page, card.plural!);
}
/** Thẻ trước đã bay đi, thẻ sau đã hiện. */
const settled = (page: Page) => expect(page.locator(".study__answer--right, .study__yes, .study__wrong, .drill__line--done, .pairs--done, .drill .burst")).toHaveCount(0);
/** Gõ câu trả lời rồi bấm Kiểm tra. */
export async function type(page: Page, text: string) {
  await page.getByLabel("Câu trả lời").fill(text);
  await tap(page, "Kiểm tra");
}
/** Trả lời đúng thẻ đang hiện, dù là dạng gì, và không chờ gì thêm. Riêng bài nghe thì có thể trượt: từ bị giấu. */
export async function answerCard(page: Page) {
  if (await drill(page).isVisible()) await arrange(page, (await sentenceOf(page)).tiles);
  else if (await pairs(page).isVisible()) await connect(page);
  else if (await page.locator('[data-drill="rule"]').isVisible()) await tap(page, "Luyện thử");
  else if (await page.locator('[data-drill="question"]').isVisible()) await tap(page, (await questionOf(page)).right);
  else if (await page.locator('[data-drill="type"]').isVisible()) await type(page, (await typedOf(page)).text);
  else if (await page.locator('[data-drill="hear"]').isVisible()) { // câu bị giấu: xem đáp án, hoàn tác rồi mới gõ
    await tap(page, "Không nhớ");
    const text = await page.locator(".drill__model").innerText();
    await tap(page, "Hoàn tác");
    await type(page, text);
  } else if (await page.locator('[data-drill="say"]').isVisible()) await tap(page, "Để sau");
  else if (await isMeet(page)) await tap(page, "Tiếp");
  else if (await frames(page).isVisible()) await tap(page, deck.frames.get((await cardOf(page)).id)!.text);
  else if (await page.getByLabel("Câu trả lời").isVisible()) {
    const meaning = await page.locator(".study__prompt").innerText();
    const first = (await page.locator(".study__card .hint").innerText()).match(/“(.)”/)![1];
    const card = cardsAll.find((c) => c.meaning === meaning && c.word.startsWith(first!))!;
    await page.getByLabel("Câu trả lời").fill(card.article ? `${card.article} ${card.word}` : card.word);
    await tap(page, "Kiểm tra");
  } else if (await page.locator(".study__gap").isVisible()) {
    const hint = await page.locator(".study__card .hint").innerText();
    const asked = (await page.locator(".study__gap").innerText()).split("_____"); // một câu có thể là ví dụ của nhiều từ
    const gaps = cardsAll.flatMap((card) => examplesOf(card, cardsAll).filter((e) => e.exampleMeaning === hint).map((e) => cloze({ ...card, ...e })));
    await tap(page, gaps.find((gap) => gap && gap.before.trim() === asked[0]!.trim() && gap.after.trim() === asked[1]!.trim())!.answer);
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
  const before = await bar(page), drilling = await page.locator("[data-drill]").isVisible();
  await answerCard(page);
  if (await page.getByText("Nhớ lại nè").isVisible()) await tap(page, "Tiếp");
  await page.clock.fastForward(drilling ? 7000 : 1600); // khỏi chờ thẻ bay đi, kể cả khi có thêm một tiếng meow
  // Thẻ nào xong thanh cũng phải nhích lên.
  await expect.poll(() => bar(page)).toBeGreaterThan(before);
  await settled(page);
}
export async function finishLesson(page: Page) {
  await expect(page.locator(".study__card")).toBeVisible(); // màn học đổi sau một khung hình (chuyển màn), chờ nó rồi mới đếm thẻ
  for (let i = 0; i < 100 && (await page.locator(".study__card").isVisible()); i++) await doCard(page);
}
/** Ghi lại mỗi lần app đọc tiếng Đức, và lúc Momo nhảy (tức là lúc meow). `leave`: thoát bài ngay lúc đó. */
export const eavesdrop = (page: Page, leave: boolean) => page.evaluate((leave) => {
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
export const logged = (page: Page): Promise<{ what: string; at: number }[]> => page.evaluate(() => (window as any).log);
