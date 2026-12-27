// Tin thoại giữa hai máy thật, micro giả của Chromium. Điều phải giữ: micro chỉ mở khi người dùng thấy nó đang mở, server chỉ nhận bản mã.
import { type Page, expect, test } from "@playwright/test";
import { keepCode, newPhone, tab } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

let an: Page, binh: Page;
const sent: { url: string; body: Buffer | null }[] = [];
const kept: string[] = []; // bản ghi server đã nhận, theo thứ tự
const status = () => binh.evaluate((ids) => Promise.all(ids.map(async (id) => (await fetch(`/api/room/photos/${id}`)).status)), kept);
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
};
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
const mic = (page: Page) => button(page, "Ghi tin thoại");
const box = (page: Page) => page.getByLabel("Tin nhắn mới");
const heard = (page: Page) => page.getByRole("button", { name: /^Nghe tin thoại/ });
/** Số micro đang mở thật, đếm từ chính các track trình duyệt đã cấp. */
const open = (page: Page) => page.evaluate(() => (window as any).mics.filter((t: MediaStreamTrack) => t.readyState === "live").length);
const asks = (page: Page) => page.evaluate(() => (window as any).mics.length);

async function record(page: Page, ms = 1_600) {
  await mic(page).click();
  await expect(button(page, "Dừng ghi")).toBeEnabled();
  expect(await open(page)).toBe(1);
  await page.waitForTimeout(ms);
}

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 90), await newPhone(browser, { latitude: 0, longitude: 0 }, 90)];
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
    await page.context().grantPermissions(["microphone", "geolocation"]);
    page.on("request", (r) => { if (r.method() === "POST") sent.push({ url: r.url(), body: r.postDataBuffer() }); });
    page.on("response", (r) => { if (r.ok() && r.url().includes("/photos?id=")) kept.push(new URL(r.url()).searchParams.get("id")!); });
    await page.addInitScript(() => {
      const mics: MediaStreamTrack[] = ((window as any).mics = []), real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (want) => {
        const stream = await real(want);
        mics.push(...stream.getTracks());
        await new Promise((r) => setTimeout(r, (window as any).slowAsk ?? 0));
        return stream;
      };
      // Chromium trên Linux (GitHub) không ghi được AAC, và khi đó app giấu nút micro. Ở máy như vậy thì ghi MP4 bằng Opus: micro, mã hóa,
      // đường gửi và trình phát vẫn là thật. AAC được kiểm khi chạy trên Mac và trên iPhone giả lập.
      const Real = window.MediaRecorder, AAC = "audio/mp4;codecs=mp4a.40.2", OPUS = "audio/mp4;codecs=opus";
      const swap = (type = "") => (type === AAC ? OPUS : type);
      if (!Real.isTypeSupported(AAC)) window.MediaRecorder = class extends Real {
        static override isTypeSupported(type: string) { return Real.isTypeSupported(swap(type)); }
        constructor(stream: MediaStream, options?: MediaRecorderOptions) { super(stream, { ...options, mimeType: swap(options?.mimeType) }); }
      };
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Bắt đầu" }).click();
    await page.getByLabel("Tên gọi").fill(name);
    await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
    await keepCode(page);
  }
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: /^Tôi được mời/ }).click();
  await binh.getByLabel("Hoặc dán mã").fill(code);
  await binh.getByRole("button", { name: "Tiếp tục" }).click();
  for (const page of [an, binh]) await page.getByRole("button", { name: "Giống nhau" }).click();
  for (const page of [an, binh]) await expect(box(page)).toBeVisible();
});

test("ô trống là micro, có chữ là Gửi, ô nhập không nhảy; gửi xong chạm lần nữa không bắt đầu ghi", async () => {
  await expect(mic(an)).toBeEnabled();
  await expect(button(an, "Gửi")).toHaveCount(0);
  await shot(an, "1-o-trong");
  const before = (await box(an).boundingBox())!;
  await box(an).fill("chào");
  await expect(mic(an)).toHaveCount(0);
  const after = (await box(an).boundingBox())!;
  expect([after.x, after.width]).toEqual([before.x, before.width]);
  const go = (await button(an, "Gửi").boundingBox())!;
  await an.mouse.dblclick(go.x + go.width / 2, go.y + go.height / 2);
  await expect(binh.locator(".bubble", { hasText: "chào" })).toHaveCount(1);
  await an.waitForTimeout(700); // qua khoảng chống lỡ tay, để các test sau chạm là ghi
  expect(await asks(an)).toBe(0);
  await expect(box(an)).toBeVisible();
});

test("ghi, nghe lại, gửi: người kia nghe được đúng độ dài; server chỉ nhận bản mã", async () => {
  sent.length = 0;
  await record(an, 2_200);
  // Sóng phải nhảy theo tiếng bíp của micro giả: sóng phẳng nghĩa là app không nghe thấy gì.
  await expect.poll(() => an.locator(".recording__wave i").evaluateAll((all) => Math.max(...all.map((el) => new DOMMatrix((el as HTMLElement).style.transform).d)))).toBeGreaterThan(0.2);
  await shot(an, "2-dang-ghi");
  await button(an, "Dừng ghi").click();
  expect(await open(an)).toBe(0);
  await expect(an.getByRole("button", { name: /^Nghe lại, 0:0[23]$/ })).toBeEnabled();
  await shot(an, "3-nghe-lai");
  await an.getByRole("button", { name: /^Nghe lại/ }).click();
  await expect(button(an, "Dừng phát")).toBeVisible();
  expect(sent).toHaveLength(0); // nghe lại xong vẫn chưa có gì rời máy
  await button(an, "Gửi tin thoại").click();
  await expect(box(an)).toBeVisible();

  await expect(heard(binh)).toBeEnabled();
  await heard(binh).click();
  await expect(button(binh, "Dừng phát")).toBeVisible();
  await expect.poll(() => binh.locator(".bubble audio").evaluate((el: HTMLAudioElement) => el.currentTime)).toBeGreaterThan(0.5);
  await shot(binh, "4-dang-nghe");
  const { duration, src } = await binh.locator(".bubble audio").evaluate((el: HTMLAudioElement) => ({ duration: el.duration, src: el.src }));
  expect(duration).toBeGreaterThan(1.5);
  expect(duration).toBeLessThan(4);
  expect(src).toMatch(/^blob:/);
  await expect(heard(binh)).toBeVisible({ timeout: 10_000 }); // hết bài thì về ▶

  const [upload] = sent.filter((r) => r.url.includes("/room/"));
  expect(upload!.url).toMatch(/\/api\/room\/photos\?id=[\w-]{22}$/);
  expect(upload!.body!.includes("ftyp")).toBe(false);
  expect((upload!.body!.length - 40) % 16_384).toBe(0);
});

test("bỏ bản ghi: micro tắt, không gửi gì, ô soạn trở lại", async () => {
  sent.length = 0;
  await record(an, 500);
  await button(an, "Bỏ bản ghi").click();
  expect(await open(an)).toBe(0);
  await expect(box(an)).toBeVisible();
  await record(an, 500);
  await button(an, "Dừng ghi").click();
  await button(an, "Bỏ bản ghi").click();
  await expect(box(an)).toBeVisible();
  expect(sent).toHaveLength(0);
});

test("tấn công: bỏ lúc máy còn hỏi quyền, quyền tới sau: micro không được mở", async () => {
  await an.evaluate(() => { (window as any).slowAsk = 800; });
  const had = await asks(an);
  await mic(an).click();
  await button(an, "Bỏ bản ghi").click();
  await expect(box(an)).toBeVisible();
  await expect.poll(() => asks(an)).toBe(had + 1);
  await expect.poll(() => open(an)).toBe(0);
  await expect(box(an)).toBeVisible();
  await an.evaluate(() => { (window as any).slowAsk = 0; });
});

test("tấn công: ẩn app hay sang tab khác lúc đang ghi: micro tắt ngay, phần đã nói còn để nghe lại", async () => {
  await record(an);
  const live = await an.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    const count = (window as any).mics.filter((t: MediaStreamTrack) => t.readyState === "live").length; // đo ngay trong sự kiện: iOS cho app ngủ liền sau đó
    delete (document as any).visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
    return count;
  });
  expect(live).toBe(0);
  await expect(an.getByRole("button", { name: /^Nghe lại/ })).toBeVisible();
  await button(an, "Bỏ bản ghi").click();

  await record(an);
  await tab(an, "Học").click();
  await expect.poll(() => open(an)).toBe(0);
  await tab(an, "Chat").click();
  await expect(an.getByRole("button", { name: /^Nghe lại/ })).toBeVisible();
  await button(an, "Bỏ bản ghi").click();
});

test("tấn công: ẩn app lúc đang nghe thì loa im ngay", async () => {
  await heard(binh).click();
  await expect(button(binh, "Dừng phát")).toBeVisible();
  const paused = await binh.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    delete (document as any).visibilityState;
    const was = document.querySelector<HTMLAudioElement>(".bubble audio")!.paused;
    document.dispatchEvent(new Event("visibilitychange"));
    return was;
  });
  expect(paused).toBe(true);
});

test("gửi hỏng thì bản ghi còn nguyên, gửi lại là được; trả lời một tin bằng giọng", async () => {
  await an.locator(".bubble", { hasText: "chào" }).click({ button: "right" });
  await an.getByRole("dialog").getByRole("button", { name: "Trả lời" }).click();
  await record(an);
  await button(an, "Dừng ghi").click();
  await an.route("**/api/room/photos?*", (route) => route.abort());
  await button(an, "Gửi tin thoại").click();
  await expect(an.getByRole("alert")).toContainText("Mất kết nối");
  await shot(an, "5-gui-hong");
  await an.unroute("**/api/room/photos?*");
  await button(an, "Gửi tin thoại").click();
  await expect(heard(binh)).toHaveCount(2);
  await expect(binh.locator(".messages__row", { has: binh.locator(".voice") }).last().locator(".quote")).toContainText("chào");
  await expect(an.locator(".replying")).toHaveCount(0);
});

test("mỗi lúc một tin phát; thu hồi thì mất ở cả hai máy và server không còn bản ghi", async () => {
  await heard(binh).last().click();
  await expect(button(binh, "Dừng phát")).toHaveCount(1);
  await heard(binh).first().click();
  await expect.poll(() => binh.locator(".bubble audio").evaluateAll((all) => all.filter((el) => !(el as HTMLAudioElement).paused).length)).toBe(1);

  expect(kept).toHaveLength(2);
  expect(await status()).toEqual([200, 200]);
  const last = an.locator(".bubble", { has: an.locator(".voice") }).first();
  await last.click({ button: "right" });
  await expect(an.getByRole("dialog").getByRole("button", { name: "Sao chép" })).toHaveCount(0);
  await an.getByRole("dialog").getByRole("button", { name: "Thu hồi" }).click();
  await an.getByRole("dialog").getByRole("button", { name: "Thu hồi" }).click();
  await expect(binh.locator(".bubble--gone")).toHaveCount(1);
  await expect(binh.locator(".voice")).toHaveCount(1);
  expect(await status()).toEqual([404, 200]);
  await binh.reload();
  await expect(heard(binh)).toBeEnabled(); // bản ghi tải lại từ server và mở được
  await expect(binh.locator(".bubble--gone")).toHaveCount(1);
  for (const page of [an, binh]) await expect(page.getByText("tin bị sửa")).toHaveCount(0);
});
