import { type Page, expect, test } from "@playwright/test";

// Khoảng trống không thuộc khối nội dung nào trên màn Home, đo ở ba cỡ iPhone.
const sizes = [[375, 667], [390, 844], [440, 956]] as const;

async function homeAt(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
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
  await page.waitForTimeout(1200); // chờ quả cầu xong chuyển động
}

for (const [width, height] of sizes) {
  test(`Home ${width}x${height}: khoảng trống`, async ({ page }) => {
    await homeAt(page, width, height);
    const m = await page.evaluate(() => {
      const main = document.querySelector("main.page")!;
      const blocks = [...main.querySelectorAll(".page > header, .page > .large-title, .page > .intro > *, .page > .stack > *:not(.pair-cards), .page > .stack .pair-card > *")]
        .map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0)
        .map((r) => ({ top: Math.round(r.top), bottom: Math.round(r.bottom) })).sort((x, y) => x.top - y.top);
      // hợp các đoạn dọc đã bị khối nội dung chiếm
      const merged: { top: number; bottom: number }[] = [];
      for (const block of blocks) {
        const last = merged[merged.length - 1];
        if (last && block.top <= last.bottom) last.bottom = Math.max(last.bottom, block.bottom); else merged.push({ ...block });
      }
      // khe: giữa hai khối liền nhau, và hai mép trên dưới của màn
      const gaps = [merged[0]!.top, ...merged.slice(1).map((r, i) => r.top - merged[i]!.bottom), main.getBoundingClientRect().bottom - merged[merged.length - 1]!.bottom /* dưới nữa là thanh tab */];
      // Hai thẻ cùng một hàng nên bằng nhau (chữ một thẻ xuống dòng thì thẻ kia cao theo). Thẻ cao nhất phải đúng bằng nội dung + đệm.
      const natural = (card: Element) => {
        const inner = [...card.children].map((el) => el.getBoundingClientRect());
        const style = getComputedStyle(card);
        return Math.max(...inner.map((r) => r.bottom)) - Math.min(...inner.map((r) => r.top)) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      };
      const cards = [...main.querySelectorAll(".pair-card")];
      const stretch = Math.max(...cards.map((c) => c.getBoundingClientRect().height)) - Math.max(...cards.map(natural));
      const minButton = Math.min(...[...main.querySelectorAll("button")].map((el) => el.getBoundingClientRect().height));
      return { gaps, stretch, minButton, scrollW: document.documentElement.scrollWidth, scrollH: main.scrollHeight, clientH: main.clientHeight };
    });
    console.log(JSON.stringify({ width, height, ...m, big: m.gaps.filter((g) => g > 32) }));
    expect(m.scrollW).toBe(width);
    expect(m.scrollH).toBeLessThanOrEqual(m.clientH);
    // Chiều cao dư chỉ được nằm ở một khe; mọi khe còn lại (cả bên trong thẻ) không quá 32px.
    expect(m.gaps.filter((g) => g > 32).length).toBeLessThanOrEqual(1);
    expect(m.minButton).toBeGreaterThanOrEqual(44);
    // Thẻ cao theo nội dung, không kéo giãn để lấp chỗ trống.
    expect(m.stretch).toBeLessThanOrEqual(1);
  });
}
