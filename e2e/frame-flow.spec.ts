// Khuôn của động từ: hiện trên thẻ, và chỉ được hỏi khi đã nhớ từ và đã gặp hai điểm ngữ pháp cần cho nó.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { learner } from "./drillSetup";
import { layout } from "./layout";
import { openApp } from "./phone";
import { cardOf, doCard, frames, isMeet, tap } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
let day = 0;
const card = () => an.locator(".study__card");
/** Mở app sau `days` ngày nữa. `luck` thay cho Math.random: 0.5 thì ra bài chọn nghĩa, 0.99 thì ra dạng bài khó nhất. */
const later = async (days: number, luck: number) => {
  day += days;
  await an.clock.setSystemTime(Date.now() + day * 24 * 3600_000);
  await an.evaluate((luck) => localStorage.setItem("may", String(luck)), luck);
  await an.reload();
  await openApp(an, "Học tiếng Đức");
};
/** Học một bài của chủ đề Một ngày (mười từ đầu có hai động từ có khuôn), gọi `look` trước khi trả lời mỗi thẻ. */
const lesson = async (look: () => Promise<boolean | void>) => {
  await an.getByRole("button", { name: /Tagesablauf/ }).click();
  await expect(card()).toBeVisible();
  for (let i = 0; i < 100 && await card().isVisible(); i++) {
    if (await look()) return;
    await doCard(an);
  }
};

test.beforeAll(async ({ browser }) => {
  an = await learner(browser, 78);
  await an.addInitScript(() => { Math.random = () => Number(localStorage.getItem("may") ?? 0.5); });
});

test("thẻ từ mới của động từ nói rõ khuôn, kèm nghĩa; từ không có khuôn thì không có gì thêm", async ({}, info) => {
  await later(0, 0.5);
  let shown = 0;
  await lesson(async () => {
    if (!(await isMeet(an))) return;
    const frame = deck.frames.get((await cardOf(an)).id);
    await expect(an.locator(".frame")).toHaveCount(frame ? 1 : 0);
    if (!frame) return;
    await expect(an.locator(".frame")).toContainText(frame.text);
    await expect(an.locator(".frame")).toContainText(frame.meaning);
    if (shown++ === 0) {
      for (const scheme of ["light", "dark"] as const) await layout(an, info, "khuon-the-moi", scheme);
      await an.emulateMedia({ colorScheme: "light" });
    }
  });
  expect(shown).toBeGreaterThan(0);
});

test("chưa gặp Akkusativ và Dativ thì không hỏi, dù đã nhớ từ", async () => {
  let known = 0;
  for (const luck of [0.5, 0.99]) {
    await later(6, luck);
    await lesson(async () => {
      expect(await frames(an).count()).toBe(0);
      const prompt = an.locator(".study__prompt");
      if (await prompt.isVisible()) {
        const meaning = await prompt.innerText();
        if (deck.lessons.some(({ cards }) => cards.some((one) => one.meaning === meaning && deck.frames.has(one.id)))) known++;
      }
    });
    await tap(an, "Xong");
  }
  // Không có động từ nào đủ bậc để hỏi thì test này không nói lên điều gì.
  await later(12, 0.99);
  await lesson(async () => { expect(await frames(an).count()).toBe(0); known += Number(await an.getByText("Gõ tiếng Đức").isVisible() || await an.locator(".study__gap").isVisible()); });
  expect(known).toBeGreaterThan(0);
  await tap(an, "Xong");
});

test("gặp hai điểm đó rồi thì hỏi: sai thì hiện khuôn và câu mẫu, đúng thì sang thẻ", async ({}, info) => {
  for (const id of deck.frameNeeds) {
    await an.getByRole("button", { name: /^Ngữ pháp/ }).click();
    await an.locator(".grammar__point").filter({ hasText: deck.grammar.find((point) => point.id === id)!.title }).click();
    for (let i = 0; i < 2; i++) await doCard(an);
    await tap(an, "Dừng học");
    await an.getByRole("button", { name: "Quay lại" }).click();
  }
  await later(40, 0.99);
  await lesson(async () => frames(an).isVisible());
  await expect(frames(an)).toBeVisible();
  const frame = deck.frames.get((await cardOf(an)).id)!;
  await expect(card()).toContainText(frame.meaning);
  await expect(an.locator(".frame"), "đang hỏi thì không được để lộ").toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) await layout(an, info, "khuon-hoi", scheme);
  await tap(an, frame.wrong[0]!);
  await expect(an.getByText("Nhớ lại nè")).toBeVisible();
  await expect(an.locator(".frame")).toHaveText(frame.text);
  await expect(card()).toContainText(frame.example);
  for (const scheme of ["light", "dark"] as const) await layout(an, info, "khuon-sai", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await tap(an, "Hoàn tác");
  await expect(frames(an).getByRole("button", { disabled: true })).toHaveCount(0);
  await tap(an, frame.text);
  await expect(an.locator(".study__answer--right")).toHaveText(frame.text);
});
