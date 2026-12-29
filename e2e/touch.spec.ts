import { expect, test } from "@playwright/test";
import { selectable, swipe, swipeBack } from "./gestures";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.goto("/");
  await expect(page.locator(".intro")).toBeVisible(); // lúc đầu app vẽ <main> "đang tải" rồi thay cái khác: nắm nhầm cái cũ thì style đọc ra rỗng
});

test("nhấn giữ chữ thường không bôi đen; ô nhập thì vẫn chọn được", async ({ page }) => {
  expect(await selectable(page, "h1")).toBe(false);
  expect(await selectable(page, ".intro p")).toBe(false);
  expect(await selectable(page, "button")).toBe(false);
  await page.getByRole("button", { name: "Bắt đầu" }).tap();
  expect(await selectable(page, "input")).toBe(true);
});

test("chạm hai lần không phóng to, vuốt ngang tới được app", async ({ page }) => {
  // pan-y: trình duyệt chỉ tự lo cuộn dọc, vuốt ngang để app xử lý; bỏ manipulation nghĩa là chạm hai lần không zoom.
  // pinch-zoom: vẫn chụm hai ngón để phóng to được, cho người cần chữ to.
  for (const selector of ["html", "body", "main", ".intro"]) {
    expect(await page.locator(selector).first().evaluate((el) => getComputedStyle(el).touchAction)).toBe("pan-y pinch-zoom");
  }
});

// iPhone dừng cú vuốt quán tính mỗi khi trang tự gán scrollTop. Nên tin cũ chèn lên trên phải tự đứng yên nhờ CSS,
// không nhờ JavaScript chỉnh lại. Dựng khung tin bằng đúng class của app, chèn tin cũ, xem tin đang đọc có bị đẩy đi không.
test("tin cũ tải thêm ở trên: tin đang đọc đứng yên mà không cần chỉnh scrollTop", async ({ page }) => {
  const moved = await page.evaluate(async () => {
    const frame = new Promise(requestAnimationFrame);
    const box = document.createElement("div");
    box.className = "messages";
    box.style.cssText = "position: fixed; inset: 0; height: 500px; z-index: 9; background: white";
    const list = document.createElement("div");
    list.className = "messages__list";
    const row = (text: string) => {
      const el = document.createElement("div");
      el.className = "messages__row";
      const bubble = el.appendChild(document.createElement("div"));
      bubble.className = "bubble";
      bubble.appendChild(document.createElement("p")).textContent = text;
      return el;
    };
    for (let i = 0; i < 40; i++) list.append(row(`tin ${i}`));
    box.append(list);
    document.body.append(box);
    await frame;
    box.scrollBy(0, -300); // đang đọc lưng chừng
    await new Promise(requestAnimationFrame);
    const target = document.elementFromPoint(100, 250)!.closest(".messages__row")!;
    const top = target.getBoundingClientRect().top;
    const scroll = box.scrollTop;
    for (let i = 0; i < 10; i++) list.prepend(row(`tin cũ ${i}`));
    await new Promise(requestAnimationFrame);
    return { by: target.getBoundingClientRect().top - top, scrollChanged: box.scrollTop !== scroll };
  });
  expect(moved).toEqual({ by: 0, scrollChanged: false });
});

test("vuốt từ mép trái là quay lại", async ({ page }) => {
  await page.getByRole("button", { name: "Bắt đầu" }).tap();
  await expect(page.getByRole("heading", { name: "Bạn tên gì?" })).toBeVisible();
  await swipeBack(page);
  await expect(page.getByRole("button", { name: "Bắt đầu" })).toBeVisible();
});

test("vuốt ngang giữa màn hình, hay vuốt dọc từ mép: không quay lại", async ({ page }) => {
  await page.getByRole("button", { name: "Bắt đầu" }).tap();
  await swipe(page, [120, 420], [360, 424]);
  await swipe(page, [4, 300], [20, 600]);
  await page.waitForTimeout(400);
  await expect(page.getByRole("heading", { name: "Bạn tên gì?" })).toBeVisible();
  // Màn hình về đúng chỗ, không kẹt nửa chừng.
  expect(await page.locator("form.page").evaluate((el) => el.style.transform)).toBe("");
});
