import type { Page } from "@playwright/test";

type Point = [x: number, y: number];

/**
 * Vuốt bằng ngón tay, qua vài khung hình. Playwright chỉ có `tap` cho màn cảm ứng,
 * nên tự phát sự kiện con trỏ loại "touch", giống thứ iPhone gửi cho trang. `end`: nhả tay, bị máy ngắt giữa chừng, hay còn giữ.
 */
export async function swipe(page: Page, from: Point, to: Point, end: "pointerup" | "pointercancel" | "none" = "pointerup") {
  // Đang trượt sang màn mới (nav.ts) thì chưa vuốt được, như iOS; ngón tay thật cũng chậm hơn 0,5 giây.
  await page.waitForFunction(() => !document.documentElement.dataset.nav);
  await page.evaluate(async ([[x0, y0], [x1, y1], end]) => {
    const target = document.elementFromPoint(x0, y0)!;
    const fire = (type: string, x: number, y: number) =>
      target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: x, clientY: y }));
    fire("pointerdown", x0, y0);
    for (let i = 1; i <= 8; i++) {
      await new Promise(requestAnimationFrame);
      fire("pointermove", x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8);
    }
    if (end !== "none") fire(end, x1, y1);
  }, [from, to, end] as const);
}

/** Vuốt từ mép trái sang, như cử chỉ quay lại của iPhone. */
export const swipeBack = (page: Page) => swipe(page, [4, 420], [260, 424]);

/** Chữ này nhấn giữ có bôi đen được không. */
export const selectable = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const style = getComputedStyle(el) as CSSStyleDeclaration & { webkitUserSelect?: string };
    return (style.webkitUserSelect || style.userSelect) !== "none";
  });
