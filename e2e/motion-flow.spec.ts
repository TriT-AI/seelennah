import { expect, test } from "@playwright/test";

// Thông báo lỗi hiện mềm (mờ dần và trượt lên nhẹ) thay vì "bụp" một cái làm nội dung nhảy; tắt hẳn khi giảm chuyển động.
for (const motion of ["no-preference", "reduce"] as const) {
  test(`thông báo lỗi hiện mềm, chuyển động ${motion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await page.goto("/");
    const style = await page.evaluate(() => {
      const el = document.body.appendChild(document.createElement("p"));
      el.className = "error";
      const { animationName, animationTimingFunction, animationDuration } = getComputedStyle(el);
      el.remove();
      return { animationName, animationTimingFunction, animationDuration };
    });
    if (motion === "reduce") expect(style.animationName).toBe("none");
    else expect(style).toEqual({ animationName: "settle", animationTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)", animationDuration: "0.25s" });
  });
}
