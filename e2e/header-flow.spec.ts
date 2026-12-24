import { type Page, expect, test } from "@playwright/test";
import { openApp } from "./phone";

// Thanh điều hướng kiểu iPhone: nhỏ, sát mép trên, không để nội dung lộ ra phía trên nó.
// Tiêu đề lớn nằm trong nội dung; cuộn qua thì tiêu đề nhỏ hiện ở giữa thanh.

async function signUp(page: Page) {
  await page.setViewportSize({ width: 375, height: 667 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill("An");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await expect(page.locator(".code li")).toHaveCount(9);
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  await expect(page.getByRole("heading", { name: "Chào An" })).toBeVisible();
}

const nav = (page: Page) => page.locator(".page > .nav");

async function scrollToEnd(page: Page) {
  const main = page.locator("main.page, form.page");
  // Mục gập mở ra từ từ: chờ trang dài ra hẳn rồi mới cuộn.
  await expect.poll(() => main.evaluate((el) => el.scrollHeight - el.clientHeight), { message: "màn phải đủ dài để cuộn" }).toBeGreaterThan(80);
  const scrolled = await main.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  expect(scrolled, "màn phải đủ dài để cuộn, kẻo test không kiểm gì").toBeGreaterThan(80);
}

async function expectAtTop(page: Page) {
  // Ở đầu trang: tiêu đề lớn hiện, tiêu đề nhỏ trên thanh ẩn.
  await expect(nav(page)).toHaveAttribute("data-state", "top");
  await expect(nav(page).locator(".nav__title")).toHaveCSS("opacity", "0");
}

async function expectCollapsed(page: Page, title: string, hasBack = true) {
  const bar = nav(page);
  await expect(bar).toHaveAttribute("data-state", "collapsed");
  // Thanh nằm sát mép trên: mọi điểm trên cùng của màn đều thuộc thanh, không có nội dung nào lộ ra phía trên nó.
  const leak = await page.evaluate(() => [8, 120, 300].map((x) => document.elementFromPoint(x, 1)?.closest(".nav") ? null : document.elementFromPoint(x, 1)?.outerHTML.slice(0, 80)));
  expect(leak.filter(Boolean)).toEqual([]);
  const box = (await bar.boundingBox())!;
  expect(box.y).toBe(0);
  // Trên iOS 27, lớp mờ có lúc không chạy: nền phải tự đủ đục, kẻo chữ phía sau đè lên tiêu đề.
  const alpha = await bar.evaluate((el) => {
    const context = document.createElement("canvas").getContext("2d")!;
    context.fillStyle = getComputedStyle(el, "::before").backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return context.getImageData(0, 0, 1, 1).data[3]! / 255;
  });
  expect(alpha).toBeGreaterThanOrEqual(0.95);
  expect(box.height, "thanh nhỏ như iOS: 44pt cộng vùng an toàn (máy test không có tai thỏ)").toBeLessThanOrEqual(56);
  // Tiêu đề nhỏ hiện ở giữa thanh.
  const small = bar.locator(".nav__title");
  await expect(small).toHaveText(title);
  await expect(small).toHaveCSS("opacity", "1");
  const t = (await small.boundingBox())!;
  expect(Math.abs(t.x + t.width / 2 - 375 / 2)).toBeLessThanOrEqual(2);
  // Màn gốc của một tab không có nút quay lại.
  if (!hasBack) return;
  // Nút quay lại vẫn trong màn và bấm được (không bị nội dung cuộn qua che).
  const back = page.getByRole("button", { name: "Quay lại" });
  await expect(back).toBeInViewport({ ratio: 1 });
  const b = (await back.boundingBox())!;
  const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.getAttribute("aria-label"), [b.x + b.width / 2, b.y + b.height / 2]);
  expect(hit).toBe("Quay lại");
}

// Chuyển màn như iOS: vào màn mới là "push" (trượt từ phải vào), quay lại là "pop".
async function spyTransitions(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __nav: string[] };
    w.__nav = [];
    const original = document.startViewTransition?.bind(document);
    if (!original) return;
    document.startViewTransition = ((update: () => void) => {
      w.__nav.push(document.documentElement.dataset.nav ?? "?");
      return original(update);
    }) as typeof document.startViewTransition;
  });
}
const transitions = (page: Page) => page.evaluate(() => (window as unknown as { __nav: string[] }).__nav);

// Một tài khoản cho cả file: tạo nhiều tài khoản liền nhau thì chạm giới hạn đăng ký của server.
test("thanh điều hướng kiểu iOS, và đổi màn có chuyển động push/pop", async ({ page }) => {
  await signUp(page);
  await spyTransitions(page);

  await page.getByRole("button", { name: "Cài đặt" }).click();
  await expect(page.getByRole("heading", { name: "Cài đặt", level: 1 })).toBeVisible();
  await expectAtTop(page);
  for (const summary of await page.locator("main.page summary").all()) await summary.click();
  await scrollToEnd(page);
  await expectCollapsed(page, "Cài đặt");
  await page.locator("main.page").evaluate((el) => { el.scrollTop = 0; });
  await expectAtTop(page);

  await page.getByRole("button", { name: "Quay lại" }).click();
  await expect(page.getByRole("heading", { name: "Chào An" })).toBeVisible();
  await openApp(page, "Học tiếng Đức");
  await expect(page.getByRole("heading", { name: "Học tiếng Đức", level: 1 })).toBeVisible();
  await expectAtTop(page);
  await scrollToEnd(page);
  await expectCollapsed(page, "Học tiếng Đức", false);

  expect(await transitions(page)).toEqual(["push", "pop"]);
  // Xong chuyển động thì không để lại dấu.
  await expect(page.locator("html")).not.toHaveAttribute("data-nav", /.+/);

  // Người bật Giảm chuyển động: đổi màn ngay, không trượt.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("navigation", { name: "Mục chính" }).getByRole("button", { name: "Chat" }).click();
  await expect(page.getByRole("heading", { name: "Chào An" })).toBeVisible();
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await expect(page.getByRole("heading", { name: "Cài đặt", level: 1 })).toBeVisible();
  expect(await transitions(page)).toEqual(["push", "pop"]);
});
