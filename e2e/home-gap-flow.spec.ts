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
      const blocks = [...main.querySelectorAll(".page > header, .page > .intro > *, .page > .stack > *, .page > .stack .pair-cards > *")]
        .map((el) => el.getBoundingClientRect()).filter((r) => r.height > 0)
        .map((r) => ({ top: Math.round(r.top), bottom: Math.round(r.bottom) })).sort((x, y) => x.top - y.top);
      // hợp các đoạn dọc đã bị khối nội dung chiếm
      const merged: { top: number; bottom: number }[] = [];
      for (const block of blocks) {
        const last = merged[merged.length - 1];
        if (last && block.top <= last.bottom) last.bottom = Math.max(last.bottom, block.bottom); else merged.push({ ...block });
      }
      const covered = merged.reduce((sum, r) => sum + r.bottom - r.top, 0);
      const gaps = merged.slice(1).map((r, i) => r.top - merged[i]!.bottom);
      return { covered, gaps, vh: innerHeight, scrollW: document.documentElement.scrollWidth, scrollH: main.scrollHeight, clientH: main.clientHeight };
    });
    const empty = (m.vh - m.covered) / m.vh;
    console.log(JSON.stringify({ width, height, ...m, emptyPct: +(empty * 100).toFixed(1) }));
    expect(m.scrollW).toBe(width);
    expect(m.scrollH).toBeLessThanOrEqual(m.clientH);
    expect(empty).toBeLessThan(0.15);
    for (const gap of m.gaps) expect(gap).toBeLessThanOrEqual(32);
  });
}
