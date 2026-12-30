// Xếp câu bằng ngón tay, bàn phím. Điều phải giữ: chạm và kéo như nhau, và kéo không cướp cú vuốt quay lại.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { learner, low, next, placed, shot, start } from "./drillSetup";
import { swipe } from "./gestures";
import { openApp } from "./phone";
import { bankOf, lineOf, place, sentenceOf, tap } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const middle = async (locator: ReturnType<Page["locator"]>): Promise<[number, number]> => {
  const box = (await locator.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2];
};
const inBank = (tile: string) => bankOf(an).getByRole("button", { name: tile, exact: true });
/** Cất lại một miếng từ kho vào câu bằng cách kéo, thả ở cuối câu. */
const dragIn = async (tile: string) => {
  const line = (await lineOf(an).boundingBox())!;
  await swipe(an, await middle(inBank(tile)), [line.x + line.width - 6, line.y + line.height - 10]);
};

test.beforeAll(async ({ browser }) => { an = await learner(browser, 67); });

test("chạm và kéo ra cùng một câu, cùng được chấm đúng", async () => {
  await start(an);
  const { tiles } = await next(an);
  for (const tile of tiles) await place(an, tile);
  expect(await placed(an)).toEqual(low(tiles));
  for (let i = tiles.length; i > 0; i--) await lineOf(an).getByRole("button").first().click(); // chạm lần nữa là về kho
  expect(await placed(an)).toEqual([]);
  for (const tile of tiles) await dragIn(tile);
  expect(await placed(an)).toEqual(low(tiles));
  await tap(an, "Kiểm tra");
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  await an.clock.fastForward(7000);
});

test("kéo để đổi chỗ trong câu; kéo ra ngoài thì về kho; bị ngắt giữa chừng thì về chỗ cũ", async () => {
  const { tiles } = await next(an, ({ tiles }) => tiles.length >= 4);
  for (const tile of tiles) await place(an, tile);
  const buttons = lineOf(an).getByRole("button");
  /** Chờ các miếng đứng yên: đo lúc còn đang trượt thì ngón tay giả chạm hụt. */
  const still = () => lineOf(an).evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
  await still();
  const first = (await buttons.first().boundingBox())!;
  await swipe(an, await middle(buttons.nth(1)), [first.x + 2, first.y + first.height / 2]);
  expect(await placed(an)).toEqual(low([tiles[1]!, tiles[0]!, ...tiles.slice(2)]));

  expect(await lineOf(an).evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition && a.transitionProperty === "transform").length), "thả vào câu thì nằm yên, không nhảy lệch rồi trượt về").toBe(0);

  const before = await placed(an);
  const bank = (await bankOf(an).boundingBox())!;
  const out: [number, number] = [bank.x + bank.width / 2, bank.y + bank.height - 4];
  await swipe(an, await middle(buttons.first()), out, "pointercancel");
  expect(await placed(an)).toEqual(before);
  expect(await buttons.first().evaluate((el) => el.style.transform)).toBe("");

  await still();
  await swipe(an, await middle(buttons.first()), out);
  expect(await placed(an)).toEqual(before.slice(1));
  await expect(an.getByRole("button", { name: "Kiểm tra", exact: true })).toBeDisabled();
  await shot(an, "xep-dang-do");
});

test("mất tín hiệu nhả tay: chạm lại vẫn kéo được, miếng cũ về chỗ", async () => {
  const buttons = lineOf(an).getByRole("button");
  const before = await placed(an), bank = (await bankOf(an).boundingBox())!;
  const out: [number, number] = [bank.x + bank.width / 2, bank.y + bank.height - 4];
  const [one, two] = [await middle(buttons.first()), await middle(buttons.nth(1))];
  await swipe(an, one, out, "none"); // máy nuốt cả pointerup lẫn pointercancel
  await swipe(an, two, out);
  expect(await placed(an)).toEqual([before[0], ...before.slice(2)]);
  expect(await buttons.first().evaluate((el) => el.style.transform)).toBe("");
});

test("đang giữ một miếng mà ngón khác bấm Kiểm tra: câu đã chấm đứng yên", async () => {
  while (await bankOf(an).locator("button:enabled").count() > 0) await bankOf(an).locator("button:enabled").first().click();
  while (await lineOf(an).getByRole("button").count() > (await sentenceOf(an)).tiles.length) await lineOf(an).getByRole("button").last().click();
  const buttons = lineOf(an).getByRole("button"), before = await placed(an);
  await lineOf(an).evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
  const [from, box] = [await middle(buttons.last()), (await buttons.first().boundingBox())!];
  await swipe(an, from, [box.x + 2, box.y + box.height / 2], "none");
  await an.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await expect(buttons.first()).toBeDisabled();
  await an.evaluate(([x, y]) => window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 7, pointerType: "touch", isPrimary: true, clientX: x, clientY: y })), [box.x + 2, box.y + box.height / 2] as const);
  expect(await placed(an)).toEqual(before);
  expect(await buttons.last().evaluate((el) => el.style.transform)).toBe("");
  const more = an.getByRole("button", { name: "Tiếp", exact: true });
  if (await more.isVisible()) await tap(an, "Tiếp"); else await an.clock.fastForward(7000); // xếp trúng câu mẫu thì tự sang thẻ
  await expect(buttons.first()).toBeHidden();
});

test("VoiceOver: nhãn tiếng Việt không nằm trong vùng tiếng Đức, chữ trên miếng thì có", async () => {
  await next(an);
  for (const group of [lineOf(an), bankOf(an)]) expect(await group.evaluate((el) => el.closest("[lang]")!.getAttribute("lang"))).toBe("vi");
  await expect(bankOf(an).getByRole("button").first()).toHaveAttribute("lang", "de-DE");
  await bankOf(an).getByRole("button").first().click();
  await expect(lineOf(an).getByRole("button").first()).toHaveAttribute("lang", "de-DE");
});

test("vuốt từ mép trái, bắt đầu trên một miếng: quay lại màn Học chứ không nhấc miếng", async () => {
  const tile = lineOf(an).getByRole("button").first();
  await tile.evaluate((el) => { el.style.marginLeft = "-40px"; }); // miếng nằm sát mép
  const [, y] = await middle(tile);
  for (const x of [24, 10]) { // 24: đúng vạch, chỉ một bên được nhận
    await swipe(an, [x, y], [280, y + 4], "none");
    expect(await tile.evaluate((el) => el.style.transform), `bắt đầu ở x = ${x}`).toBe("");
    await expect(an.locator(".page.study")).toHaveAttribute("style", /translateX/);
    await swipe(an, [x, y], [x + 2, y], "pointercancel");
  }
  await swipe(an, [10, y], [280, y + 4]);
  await an.clock.fastForward(400);
  await expect(an.locator(".path")).toBeVisible();
});

test("chỉ dùng bàn phím cũng làm được cả bài, con trỏ không rơi mất", async () => {
  const { tiles } = await next(an);
  await an.clock.fastForward(350);
  const focused = () => an.evaluate(() => document.activeElement?.textContent ?? "");
  for (const tile of tiles) {
    await inBank(tile).focus();
    await an.keyboard.press("Enter");
    expect(await focused(), "con trỏ sang miếng còn lại hoặc nút Kiểm tra").not.toBe("");
    expect(await an.evaluate(() => document.activeElement === document.body)).toBe(false);
  }
  const check = an.getByRole("button", { name: "Kiểm tra", exact: true });
  await expect(check).toBeFocused();
  await an.keyboard.press("Enter");
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  await an.clock.fastForward(7000);
});

test("iPhone thấp nhất, câu nhiều chữ nhất: vẫn thấy nút Kiểm tra và không miếng nào bị cắt", async () => {
  await next(an);
  const long = [...deck.sentences].sort((a, b) => [...b.tiles, b.extra?.tile ?? ""].join("").length - [...a.tiles, a.extra?.tile ?? ""].join("").length)[0]!;
  await an.setViewportSize({ width: 375, height: 667 });
  // Giữ khung, thay chữ: gặp đúng câu dài nhất thì phải học rất nhiều bài.
  await bankOf(an).evaluate((el, texts) => {
    const model = el.querySelector("button")!;
    el.replaceChildren(...texts.map((text) => { const tile = model.cloneNode() as HTMLElement; tile.textContent = text; return tile; }));
  }, [...long.tiles, ...(long.extra ? [long.extra.tile] : [])]);
  await shot(an, "xep-dai");
  await expect(an.getByRole("button", { name: "Kiểm tra", exact: true })).toBeInViewport({ ratio: 1 });
  expect(await bankOf(an).locator("button").evaluateAll((tiles) => tiles.filter((el) => el.scrollWidth > el.clientWidth || el.getBoundingClientRect().right > innerWidth).map((el) => el.textContent))).toEqual([]);
  await an.setViewportSize({ width: 390, height: 844 });
  await an.reload();
  await openApp(an, "Học tiếng Đức");
});
