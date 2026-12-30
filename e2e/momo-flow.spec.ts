// Mèo Momo. Điều phải giữ: chỉ có ở theme của mình, không cản việc học, và lượt tải hình không kể cho server biết ai đang học tới đâu.
import { type Page, expect, test } from "@playwright/test";
import { GERMAN } from "../src/client/momoPlay";
import { deck } from "../src/study/decks/de";
import { layout } from "./layout";
import { keepCode, newPhone, openApp } from "./phone";
import { answerCard, articles, cardOf, doCard, eavesdrop, finishLesson, isQuiz, logged, meanings, tap } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const asked: string[] = []; // mọi lượt tải hình Momo
const momo = (page: Page) => page.locator(".momo");
const pet = (page: Page) => page.getByRole("button", { name: "Vuốt ve Momo" });
const start = (page: Page) => page.getByRole("button", { name: "Học 10 từ hôm nay" });
/** Để yên tới khi Momo ngủ. Momo có thể đang tự chơi dở, nên tua thêm vài giây tới khi ngủ hẳn. */
async function asleep(page: Page) {
  await expect(async () => {
    await page.clock.fastForward(21_000);
    await expect(page.locator(".momo--bed, .momo--doze")).toBeVisible({ timeout: 1000 });
  }).toPass();
}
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
  an.on("request", (r) => { if (/\/momo[^/]*\.bin/.test(r.url())) asked.push(r.url()); });
  // Máy chạy test có giọng Đức hay không là hên xui: giả một giọng (như plan-flow).
  await an.addInitScript(() => {
    SpeechSynthesis.prototype.getVoices = () => [{ lang: "de-DE", name: "Test", localService: true, default: true, voiceURI: "test" } as SpeechSynthesisVoice];
    SpeechSynthesis.prototype.speak = () => undefined;
    Object.defineProperty(SpeechSynthesisUtterance.prototype, "voice", { set: () => undefined }); // chỉ nhận giọng thật
  });
  await an.addInitScript(() => { Date.prototype.getHours = () => Number(localStorage.getItem("gio") ?? 15); }); // Momo đi ngủ lúc 22 giờ: test không được đổi theo giờ chạy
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

test("theme Dâu tây: màn Học chỉ có Momo, không có thêm Bé Lửa; hình tải đúng một lần", async () => {
  await wear(an, "dau");
  await expect(momo(an)).toHaveCount(1);
  await expect(an.locator(".hero__flame .flame")).toHaveCount(0);
  expect(asked).toHaveLength(1);
  await shot(an, "momo-hoc");
});

test("màn Học vừa ba cỡ iPhone, sáng và tối", async ({}, testInfo) => {
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "hoc-momo", scheme);
  await an.emulateMedia({ colorScheme: "light" });
});

const says = (page: Page) => page.locator(".momo__say");
/** Chạm Momo ở (x, y), tính theo phần của khung hình. */
async function poke(page: Page, x: number, y: number) {
  const box = (await pet(page).boundingBox())!;
  await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
}
/** Rê ngang trên má. `hold`: chưa buông tay. */
async function stroke(page: Page, hold = false) {
  const box = (await pet(page).boundingBox())!, y = box.y + box.height * 0.45;
  await page.mouse.move(box.x + box.width * 0.35, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, y, { steps: 6 });
  if (!hold) await page.mouse.up();
}
const CHEEK = [0.4, 0.45] as const, TAIL = [0.12, 0.75] as const;

test("mỗi ngày gặp lần đầu thì Momo chào, mở lại trong ngày thì thôi", async () => {
  await an.evaluate(() => localStorage.removeItem("momo"));
  await wear(an, "dau");
  await expect(says(an)).toHaveText("Chào, Momo nè");
  await wear(an, "dau");
  await expect(an.locator(".momo--idle")).toBeVisible();
  await expect(says(an)).toHaveCount(0);
});

test("chưa ai học: để yên thì Momo đắp chăn, chạm thì ngáp dậy, để yên thì ngủ lại; không tải thêm hình", async ({}, testInfo) => {
  await wear(an, "dau");
  await expect(an.locator(".momo--idle")).toBeVisible();
  await asleep(an);
  await layout(an, testInfo, "momo-ngu", "dark");
  await an.emulateMedia({ colorScheme: "light" });
  await asleep(an);
  await poke(an, ...CHEEK);
  await expect(an.locator(".momo--yawn")).toBeVisible();
  await shot(an, "momo-day");
  await asleep(an);
  expect(asked).toHaveLength(1);
});

test("chọc mãi thì Momo cau có rồi dỗi, vuốt má thì làm lành; bóng nói không đẩy chữ bên dưới", async ({}, testInfo) => {
  await wear(an, "dau");
  await expect(an.locator(".momo--idle")).toBeVisible();
  const below = async () => (await start(an).boundingBox())!.y;
  const y = await below();
  const seen: string[] = [];
  for (let i = 0; i < 14 && seen.at(-1) !== "sulk"; i++) {
    await poke(an, ...CHEEK);
    seen.push((await an.locator(".hero .momo").getAttribute("class"))!.split("momo--").at(-1)!);
  }
  expect(seen[0], "một hai cú đầu thì chưa bực").not.toMatch(/frown|sulk/);
  expect(seen).toContain("frown");
  expect(seen.at(-1)).toBe("sulk");
  await expect(says(an)).toContainText(/Dỗi rồi!|Ich bin sauer!/);
  expect(await below()).toBe(y);
  await shot(an, "momo-doi");
  await expect(says(an)).toHaveText("Vuốt má đi…"); // chưa ai dỗ thì Momo tự chỉ cách
  await stroke(an);
  await expect(an.locator(".momo--purr")).toBeVisible();
  await expect(says(an)).toContainText(/Thôi, tha đó|Schon gut\./);
  await expect(an.locator(".path"), "vuốt không mở bài học").toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "momo-choi", scheme);
  await an.emulateMedia({ colorScheme: "light" });
});

test("đang dỗi mà sang màn khác rồi quay lại thì vẫn dỗi; không dỗ thì cũng tự hết", async () => {
  await wear(an, "dau");
  for (let i = 0; i < 6; i++) await poke(an, ...TAIL);
  await expect(an.locator(".momo--sulk")).toBeVisible();
  await start(an).click();
  await expect(an.locator(".study__card")).toBeVisible();
  await an.getByRole("button", { name: "Dừng học" }).click();
  await expect(an.locator(".momo--sulk")).toBeVisible();
  await an.clock.fastForward(16_000);
  await expect(an.locator(".momo--sulk")).toHaveCount(0);
});

test("còn vuốt thì còn gừ, buông tay thì thôi; chạm đuôi thì quật đuôi; bàn phím cũng chơi được", async () => {
  await wear(an, "dau");
  await expect(an.locator(".momo--idle")).toBeVisible();
  await stroke(an, true);
  await expect(an.locator(".momo--purr")).toBeVisible();
  await an.clock.fastForward(5000);
  await expect(an.locator(".momo--purr")).toBeVisible();
  await an.mouse.up();
  await expect(an.locator(".momo--purr")).toHaveCount(0);
  await poke(an, ...TAIL);
  await expect(an.locator(".momo--swish")).toBeVisible();
  await expect(an.locator(".momo--idle")).toBeVisible();
  await pet(an).focus();
  await an.keyboard.press("Enter");
  await expect(an.locator(".momo--idle")).toHaveCount(0);
});

/** Bỏ may rủi (chạm mũi là hắt xì và nói tiếng Đức), và ghi lại Momo nói gì, lúc nào. */
async function alwaysGerman(page: Page) {
  await wear(page, "dau");
  await expect(page.locator(".momo--idle")).toBeVisible();
  await page.evaluate(() => {
    Math.random = () => 0.2;
    (window as any).said = [];
    SpeechSynthesis.prototype.speak = (line: SpeechSynthesisUtterance) => { (window as any).said.push({ text: line.text, at: performance.now() }); };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) { (window as any).meow = { at: performance.now(), ms: this.buffer!.duration * 1000 }; start.apply(this, args); };
  });
}
const said = (page: Page): Promise<{ text: string; at: number }[]> => page.evaluate(() => (window as any).said);
const NOSE = [0.616, 0.42] as const;

test("Momo nói tiếng Đức: có nghĩa bên dưới, kêu xong mới nói", async () => {
  await alwaysGerman(an);
  await poke(an, ...NOSE);
  await expect(says(an).locator("[lang=de]")).toHaveText("Hatschi!"); // lang: để trình đọc màn hình đọc bằng giọng Đức
  await expect(says(an).locator("small").first()).toHaveText("Hắt xì!");
  await expect.poll(async () => (await said(an)).map(({ text }) => text)).toEqual(["Hatschi!"]);
  const meow = await an.evaluate(() => (window as any).meow as { at: number; ms: number });
  expect((await said(an))[0]!.at - meow.at).toBeGreaterThan(meow.ms * 0.8);
  await shot(an, "momo-tieng-duc");
});

test("đang chờ nói mà rời màn, hoặc đã tắt tiếng, thì không câu nào bật lên", async () => {
  await alwaysGerman(an);
  await poke(an, ...NOSE);
  await start(an).click();
  await expect(an.locator(".study__card")).toBeVisible();
  await an.clock.fastForward(5000);
  expect((await said(an)).map(({ text }) => text)).not.toContain("Hatschi!");

  await alwaysGerman(an);
  await an.getByRole("button", { name: "Tắt âm thanh" }).click();
  await poke(an, ...NOSE);
  await expect(says(an).locator("[lang=de]")).toHaveText("Hatschi!"); // vẫn có chữ để đọc
  await an.clock.fastForward(5000);
  expect(await said(an)).toEqual([]);
  await an.getByRole("button", { name: "Bật âm thanh" }).click();
});

// Dáng nào cũng phải nằm gọn trong màn, và bóng nói dài nhất không được đè mặt mèo hay tràn mép iPhone hẹp nhất.
test("iPhone hẹp nhất: bóng nói dài nhất vẫn nằm trong màn và không che mặt Momo", async () => {
  await an.setViewportSize({ width: 375, height: 667 });
  await wear(an, "dau");
  await poke(an, ...TAIL);
  await expect(says(an)).toBeVisible();
  const lines = [["Chào buổi sáng"], ["die Schwester", "em gái, chị gái"], ...GERMAN.map(({ text, meaning }) => [text, meaning, "Vào sổ · 17/18"])];
  for (const text of lines) {
    const box = await says(an).evaluate((el, text) => {
      el.replaceChildren(...text.map((part, i) => Object.assign(document.createElement(i ? "small" : "span"), { textContent: part })));
      el.style.animation = "none";
      const r = el.getBoundingClientRect(), face = document.querySelector(".momo__pet")!.getBoundingClientRect();
      return { left: r.left, right: r.right, bottom: r.bottom, wide: el.scrollWidth <= el.clientWidth, cheek: face.left + face.width * 0.9, page: innerWidth, below: document.querySelector(".hero__say")!.getBoundingClientRect().top };
    }, text);
    expect(box.right, text[0]).toBeLessThanOrEqual(box.page - 8);
    expect(box.left, text[0]).toBeGreaterThanOrEqual(box.cheek);
    expect(box.wide, text[0]).toBe(true);
    expect(box.bottom, text[0]).toBeLessThanOrEqual(box.below);
  }
  await an.setViewportSize({ width: 390, height: 844 });
});

test("vuốt Momo không mở bài học, và chạm hụt quanh Momo không trúng Momo", async () => {
  await expect(an.locator(".path")).toBeVisible();
  const [cat, go] = [(await pet(an).boundingBox())!, (await start(an).boundingBox())!];
  expect(cat.y + cat.height).toBeLessThanOrEqual(go.y);
  const say = (await an.locator(".hero__say").boundingBox())!;
  expect(say.y - cat.y - cat.height, "câu nói nằm ngay dưới Momo").toBeLessThan(24);
  expect(Math.min(cat.width, cat.height)).toBeGreaterThanOrEqual(44);
  const hit = (x: number, y: number) => an.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.getAttribute("aria-label"), [x, y]);
  for (const down of [0.3, 0.5, 0.9]) expect(await hit(cat.x + cat.width / 2, cat.y + cat.height * down), `chạm ở ${down}`).toBe("Vuốt ve Momo");
});

test("bảng Giao diện: có Momo khi theme có Momo, và đổi theme thì các dòng không nhảy dưới ngón tay", async ({}, testInfo) => {
  await an.reload();
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: /^Giao diện/ }).click();
  const sheet = an.getByRole("dialog", { name: "Giao diện" });
  await expect(sheet.locator(".momo")).toHaveCount(1);
  await expect(sheet.locator(".flame")).toHaveCount(0);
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
  await an.route("**/momo*.bin", (route) => route.abort());
  await wear(an, "dau");
  await expect(an.locator(".momo")).toHaveCount(0);
  await expect(an.locator(".hero__flame .flame")).toBeVisible(); // không có Momo thì Bé Lửa đứng thay
  await start(an).click();
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  await an.unroute("**/momo*.bin");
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
  await expect(an.locator(".study .momo--inline.momo--tilt")).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "sai", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await tap(an, "Tiếp");
  await expect(inLesson(an)).toHaveCount(0);

  await toMeanings(an);
  await an.locator(".study__card").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // thẻ bay vào xong mới đo
  const word = an.locator(".study__word"), at = (await word.boundingBox())!;
  await tap(an, (await cardOf(an)).meaning);
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  expect((await word.boundingBox())!.y, "trả lời xong chữ không nhảy").toBeCloseTo(at.y, 0);
  await an.waitForTimeout(400); // ló lên xong
  await shot(an, "momo-dung");
  await expect(inLesson(an)).toHaveCount(0); // sang thẻ sau là Momo đi

  await finishLesson(an);
  await expect(an.locator(".hero--end .momo--feast")).toBeVisible();
  await expect(an.locator(".hero--end .hero__flame .flame")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "ket", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  expect(asked).toEqual([]);
});

test("học đủ hôm nay: để yên thì Momo ngủ gật, chạm chỗ nào cũng tỉnh; không tải thêm hình", async ({}, testInfo) => {
  await tap(an, "Xong");
  const more = an.getByRole("button", { name: /^Học tiếp/ });
  while (await more.isVisible()) {
    await more.click();
    await finishLesson(an);
    await tap(an, "Xong");
  }
  await expect(an.getByRole("button", { name: "Học thêm" })).toBeVisible();
  await expect(momo(an)).toBeVisible();
  await expect(an.locator(".hero__days .flame--happy")).toBeVisible(); // số chuỗi có ngọn lửa nhỏ, để biết đó là số gì
  await asleep(an);
  await expect(an.locator(".momo--doze .momo__folded")).toBeVisible();
  await expect(an.locator(".momo--doze .momo__hands")).toHaveCSS("opacity", "0"); // ngủ thì không giơ dâu
  await expect(an.locator(".momo__dream")).toHaveCSS("opacity", "1");
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "momo-ngu-gat", scheme);
  await an.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" }); // đứng yên nhưng vẫn đúng dáng
  await expect(an.locator(".momo--doze .momo__closed")).toHaveCSS("opacity", "1");
  await shot(an, "momo-ngu-dung-yen");
  await an.emulateMedia({ reducedMotion: null });
  await an.locator(".hero__say").click();
  await expect(an.locator(".momo--doze")).toHaveCount(0);
  expect(asked).toEqual([]);
});

/** Trả lời đúng liền nhau tới khi Momo nhảy lên meow. */
async function untilMeow(page: Page) {
  page.setDefaultTimeout(5000);
  for (let i = 0; i < 40; i++) {
    await expect(page.locator(".study__answer--right, .study__yes, .study__wrong")).toHaveCount(0);
    // Thẻ lật có hai bước. Meow (và rời bài) có thể tới ngay ở bước đầu, lúc đó không còn nút của bước hai để bấm.
    const stuck = await answerCard(page).then(() => null, (error: unknown) => error);
    if ((await logged(page)).some((entry) => entry.what === "meow")) return;
    if (stuck) throw stuck;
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
  await expect(an.locator(".momo--peek")).toBeVisible();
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

test("tối hôm sau chưa học: chuỗi sắp mất thì Bé Lửa ra thay Momo", async ({}, testInfo) => {
  await an.clock.setSystemTime(Date.now() + 24 * 3600_000);
  await an.evaluate(() => localStorage.setItem("gio", "21"));
  await wear(an, "dau");
  await expect(an.getByRole("button", { name: /^Cứu lửa/ })).toBeVisible();
  await expect(an.locator(".hero__flame .flame--scared")).toBeVisible();
  await expect(momo(an)).toHaveCount(0);
  await layout(an, testInfo, "cuu-lua");
});
