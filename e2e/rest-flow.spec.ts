// Người hay quên không bị kẹt: từ sai hai lần thì nghỉ tới mai, sai kiểu này thì hỏi kiểu khác, và ngữ pháp đứng giữa bài từ.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { learner, start } from "./drillSetup";
import { layout } from "./layout";
import { doCard, isMeet, isQuiz, meanings, tap } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const cards = deck.lessons.flatMap((lesson) => lesson.cards);
const card = () => an.locator(".study__card");
const resting = () => an.getByText("Từ này nghỉ, mai gặp lại");
const choices = (page: Page) => page.locator(".study__answers button");
/** Chọn sai thẻ kiểm tra đang hiện, rồi trả về từ của nó (lúc này đã hiện đáp án) và kiểu hỏi. */
async function miss(): Promise<{ word: string; how: string }> {
  const how = await an.locator(".study__gap").isVisible() ? "điền câu" : await an.locator(".study__word").isVisible() ? "chọn nghĩa" : "nghe";
  await an.clock.fastForward(350);
  const article = an.getByRole("group", { name: "Mạo từ nào?" });
  if (await article.isVisible()) {
    const word = await an.locator(".study__word").innerText();
    const right = cards.find((one) => one.article && one.word === word)!.article;
    await article.getByRole("button").filter({ hasNotText: right! }).first().click();
  } else {
    for (let i = 0; i < 4; i++) { // không biết đáp án của bài nghe: trúng thì hoàn tác, thử ô khác
      await choices(an).nth(i).click();
      if (await an.getByText("Nhớ lại nè").isVisible()) break;
      await tap(an, "Hoàn tác");
      await an.clock.fastForward(350);
    }
  }
  await expect(an.getByText("Nhớ lại nè")).toBeVisible();
  return { word: await an.locator(".study__word").innerText(), how };
}

test.beforeAll(async ({ browser }) => { an = await learner(browser, 243); });

test("sai hai lần thì từ đó nghỉ, lần hai hỏi kiểu khác, và cả bài sai hết vẫn xong", async ({}, info) => {
  await start(an);
  const asked = new Map<string, string[]>();
  let middle = 0, words = 0;
  for (let i = 0; i < 60 && await card().isVisible(); i++) {
    if (await isMeet(an) || !(await isQuiz(an))) {
      if (await an.locator("[data-drill]").isVisible() && words < 20) middle++;
      await doCard(an);
      continue;
    }
    const { word, how } = await miss();
    words++;
    const list = [...(asked.get(word) ?? []), how];
    asked.set(word, list);
    await expect(resting()).toHaveCount(list.length === 2 ? 1 : 0);
    if (list.length === 2 && asked.size === 1) {
      for (const scheme of ["light", "dark"] as const) await layout(an, info, "tu-nghi", scheme);
      await an.emulateMedia({ colorScheme: "light" });
    }
    await tap(an, "Tiếp");
    await expect(an.getByText("Nhớ lại nè")).toHaveCount(0);
  }
  expect(asked.size).toBe(10);
  for (const [word, list] of asked) {
    expect(list, word).toHaveLength(2);
    expect(list[0], word).not.toBe(list[1]);
  }
  expect(middle, "ngữ pháp phải tới trước khi hết từ").toBeGreaterThan(0);
  await expect(an.getByRole("heading", { name: "Xong bài hôm nay" })).toBeVisible(); // từ nghỉ vẫn tính, nên không mất lửa
});

test("học thêm trong ngày thì không gặp lại từ đang nghỉ, chỉ gặp từ mới", async () => {
  await start(an);
  await expect(an.getByText("Từ mới ✨")).toBeVisible();
  await expect(meanings(an)).toHaveCount(0);
});
