// Kiểm bố cục các màn Tìm việc ở ba cỡ iPhone: không tràn ngang, nút đủ 44px, ô nhập đủ 16px.
import { type Page, type TestInfo, expect } from "@playwright/test";

export async function layout(page: Page, testInfo: TestInfo, step: string, scheme: "light" | "dark" = "light") {
  await page.emulateMedia({ colorScheme: scheme });
  for (const width of [375, 390, 440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))));
    const found = await page.evaluate(() => {
      const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest(".visually-hidden"); };
      const label = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 30);
      const small = [...document.querySelectorAll("button, label.jobs__chip")].filter(shown)
        .filter((el) => el.getBoundingClientRect().height < 44).map((el) => `${label(el)} (${Math.round(el.getBoundingClientRect().height)}px)`);
      const fields = [...document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select")].filter(shown)
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).map(label);
      return { scrollWidth: document.documentElement.scrollWidth, small, fields };
    });
    expect(found, `${step} ${scheme} ${width}px`).toEqual({ scrollWidth: width, small: [], fields: [] });
    await page.screenshot({ path: testInfo.outputPath(`${step}-${scheme}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}
