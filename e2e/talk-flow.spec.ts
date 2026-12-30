// Nghe và nói: chép câu nghe được, nói theo rồi nghe lại mình, và nhiệm vụ nói gửi cho người kia.
// Điều phải giữ: phần nói theo không bao giờ rời máy, và micro tắt ngay khi rời thẻ bằng bất kỳ đường nào.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { layout } from "./layout";
import { MIC_ARGS, fakeMic, open, pair } from "./mic";
import { keepCode, newPhone, openApp, tab } from "./phone";
import { doCard, finishLesson, tap, type } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);
test.use({ launchOptions: { args: MIC_ARGS } });

let an: Page, binh: Page;
const sent: { url: string; body: Buffer | null }[] = [];
const cards = deck.lessons.flatMap((lesson) => lesson.cards);
const row = () => an.getByRole("button", { name: /^Nghe và nói/ });
const at = (kind: "hear" | "say") => an.locator(`[data-drill="${kind}"]`);
const mine = () => an.getByRole("button", { name: /^Nghe lại mình/ });
const both = async (name: string, info: Parameters<typeof layout>[1]) => {
  for (const scheme of ["light", "dark"] as const) await layout(an, info, name, scheme);
  await an.emulateMedia({ colorScheme: "light" });
};
const toSay = async () => { while (!(await at("say").isVisible())) await doCard(an); };
const record = async () => {
  await tap(an, "Nói theo");
  await expect(an.getByRole("button", { name: "Dừng", exact: true })).toBeEnabled();
  expect(await open(an)).toBe(1);
  await an.waitForTimeout(1200);
};

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 82), await newPhone(browser, { latitude: 0, longitude: 0 }, 82)];
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
    page.setDefaultTimeout(5000);
    await fakeMic(page);
    await page.addInitScript(() => {
      localStorage.setItem("theme", "dau");
      // Giọng mẫu phát từ một thẻ audio không nằm trong trang: giữ lại để hỏi nó có đang im không.
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (!this.isConnected) (window as any).model = this;
        return play.call(this);
      };
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Bắt đầu" }).click();
    await page.getByLabel("Tên gọi").fill(name);
    await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
    await keepCode(page);
  }
  await pair(an, binh);
  await openApp(an, "Học tiếng Đức");
  an.on("request", (r) => { if (!r.url().startsWith("blob:")) sent.push({ url: r.url(), body: r.postDataBuffer() }); });
});

test("chưa gặp từ nào thì chưa có bài; học xong một bài thì có", async ({}, info) => {
  await expect(an.getByRole("button", { name: /^Ngữ pháp/ })).toBeVisible();
  await expect(row()).toHaveCount(0);
  await an.getByRole("button", { name: /^Học 10 từ/ }).click();
  await finishLesson(an);
  await tap(an, "Xong");
  await expect(row()).toBeVisible();
  await both("hoc-co-nghe-noi", info);
});

test("nghe rồi chép: nghĩa bị giấu tới khi trả lời; sai thì tô chỗ thiếu, đúng thì tới nói theo đúng câu đó", async ({}, info) => {
  await row().click();
  await expect(at("hear")).toBeVisible();
  await expect(at("hear")).not.toContainText(/[.!?]$/);
  await both("nghe-chep", info);
  await tap(an, "Không nhớ");
  const text = await an.locator(".drill__model").innerText(), card = cards.find((one) => one.example === text)!;
  await expect(at("hear")).toContainText(card.exampleMeaning);
  await tap(an, "Hoàn tác");
  await expect(at("hear")).not.toContainText(card.exampleMeaning);
  const words = text.split(" ");
  await type(an, words.slice(0, -1).join(" "));
  await expect(an.locator(".drill__model mark")).toHaveText([words.at(-1)!]);
  await both("nghe-chep-sai", info);
  await tap(an, "Hoàn tác");
  await type(an, text.toLowerCase());
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  await an.clock.fastForward(7000);
  await expect(at("say")).toContainText(text);
});

test("nói theo: ghi, nghe lại, tự chấm; không lượt mạng nào, và chỉ một tiếng mỗi lúc", async ({}, info) => {
  await both("noi-theo", info);
  sent.length = 0;
  await record();
  await both("noi-dang-ghi", info);
  await tap(an, "Dừng");
  expect(await open(an)).toBe(0);
  await expect(mine()).toBeEnabled();
  await both("noi-nghe-lai", info);
  await mine().click();
  await expect(an.getByRole("button", { name: "Dừng phát" })).toBeVisible();
  await an.getByRole("button", { name: "Nghe câu" }).click();
  expect(await an.locator(".talk__mine audio").evaluate((el: HTMLAudioElement) => [el.paused, el.ended]), "nghe câu mẫu thì bản của mình phải im").toEqual([true, false]);
  expect(await an.evaluate(() => (window as any).model.paused)).toBe(false);
  await mine().click();
  await expect(an.getByRole("button", { name: "Dừng phát" })).toBeVisible();
  expect(await an.evaluate(() => (window as any).model.paused), "mở bản của mình thì câu mẫu phải im").toBe(true);
  await tap(an, "Giống rồi");
  await an.clock.fastForward(7000);
  await expect(at("hear")).toBeVisible();
  expect(sent.filter(({ url }) => !url.includes("/icons/"))).toEqual([]);
});

test("tấn công: đang ghi mà hoàn tác, ẩn app, hay dừng học thì micro tắt ngay", async () => {
  await toSay();
  await record();
  await an.getByRole("button", { name: "Hoàn tác" }).click();
  await expect.poll(() => open(an)).toBe(0);
  await toSay();
  await record();
  const live = await an.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    const count = (window as any).mics.filter((t: MediaStreamTrack) => t.readyState === "live").length;
    delete (document as any).visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
    return count;
  });
  expect(live).toBe(0);
  await expect(mine()).toBeEnabled();
  await tap(an, "Nói lại");
  await expect.poll(() => open(an)).toBe(1);
  await an.getByRole("button", { name: "Dừng học" }).click();
  await expect.poll(() => open(an)).toBe(0);
  await expect(row()).toBeVisible();
});

test("không cho dùng micro: nói rõ, vẫn tự chấm và đi tiếp được", async ({}, info) => {
  await row().click();
  await toSay();
  await an.evaluate(() => {
    const media = navigator.mediaDevices as any;
    media.real = media.getUserMedia;
    media.getUserMedia = async () => { throw new DOMException("", "NotAllowedError"); };
  });
  await tap(an, "Nói theo");
  await expect(at("say")).toContainText("Chưa có quyền dùng micro");
  await both("noi-khong-micro", info);
  await tap(an, "Đã nói to");
  await tap(an, "Chưa giống");
  await expect(at("say")).toContainText("nói thêm lần nữa");
  await tap(an, "Tiếp");
  await expect(an.locator(".study__card")).toBeVisible();
  await an.evaluate(() => { const media = navigator.mediaDevices as any; media.getUserMedia = media.real; });
});

test("xong bài: gửi người kia một câu thật; rớt mạng thì gửi lại được, server chỉ có bản mã", async ({}, info) => {
  await finishLesson(an);
  await expect(an.getByRole("heading", { name: "Xong bài nghe nói" })).toBeVisible();
  await expect(an.getByRole("heading", { name: "Nói cho Bình nghe" })).toBeVisible();
  await both("nhiem-vu-noi", info);
  sent.length = 0;
  await an.getByRole("button", { name: "Ghi tin thoại" }).click();
  await expect(an.getByRole("button", { name: "Dừng ghi" })).toBeEnabled();
  await an.waitForTimeout(1200);
  await an.getByRole("button", { name: "Dừng ghi" }).click();
  expect(await open(an)).toBe(0);
  await expect(an.getByRole("button", { name: "Gửi tin thoại" })).toBeVisible();
  await both("nhiem-vu-nghe-lai", info);
  expect(sent.filter(({ url }) => url.includes("/photos"))).toEqual([]);
  await an.route("**/api/room/photos?*", (route) => route.abort());
  await an.getByRole("button", { name: "Gửi tin thoại" }).click();
  await expect(an.getByRole("alert")).toContainText("Mất kết nối");
  await an.unroute("**/api/room/photos?*");
  sent.length = 0;
  await an.getByRole("button", { name: "Gửi tin thoại" }).click();
  await expect(an.getByText("Đã gửi cho Bình ✓")).toBeVisible();
  await expect(binh.getByRole("button", { name: /^Nghe tin thoại/ })).toBeEnabled();
  const uploads = sent.filter(({ url }) => url.includes("/photos"));
  expect(uploads).toHaveLength(1);
  expect(uploads[0]!.body!.includes("ftyp"), "file âm thanh chưa mã hóa thì có chữ ftyp ở đầu").toBe(false);
  await tap(an, "Xong");
  await tab(an, "Chat").click();
  await expect(an.locator(".bubble .voice")).toHaveCount(1);
});
