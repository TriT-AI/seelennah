// Thả tim và trả lời giữa hai máy thật. Điều phải giữ: server không phân biệt được chúng với tin thường, và khung trích không bao giờ
// lấy chữ từ máy kia.
import { type Page, expect, test } from "@playwright/test";
import { swipe } from "./gestures";
import { keepCode, newPhone } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page, binh: Page;
const frames: Record<string, unknown>[] = []; // mọi khung tin hai máy gửi lên server
const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(500);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
  await page.emulateMedia({ colorScheme: "light" });
};
const box = (page: Page) => page.getByLabel("Tin nhắn mới");
const say = async (page: Page, text: string) => { await box(page).fill(text); await page.getByRole("button", { name: "Gửi", exact: true }).click(); };
const row = (page: Page, text: string) => page.locator(".messages__row", { has: page.locator(".bubble", { hasText: text }) });
const menu = (page: Page) => page.getByRole("dialog", { name: "Tin nhắn" });
/** Nhấn giữ như ngón tay tới khi bảng mở rồi mới nhả. Đếm giờ từ ngoài thì máy chậm nhận lúc nhấn trễ hơn lúc nhả, thành một cú chạm. */
const hold = async (page: Page, target: string) => {
  const at = (await page.locator(target).last().boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await expect(menu(page)).toBeVisible();
  await page.mouse.up();
};
/** Đặt tay lên tin, đi dọc `dy` ngay, nhả sau `ms`, rồi chờ quá giờ nhấn giữ. Chạy hẳn trong trang: đồng hồ của test và của app là một. */
const press = (page: Page, text: string, dy: number, ms: number) => row(page, text).locator(".bubble").evaluate(async (bubble, [dy, ms]) => {
  const { x, y } = bubble.getBoundingClientRect();
  const fire = (type: string, dy: number) => bubble.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 5, pointerType: "touch", isPrimary: true, clientX: x + 40, clientY: y + 10 + dy }));
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  fire("pointerdown", 0);
  if (dy) fire("pointermove", dy);
  await wait(ms);
  fire("pointerup", dy);
  await wait(600);
}, [dy, ms] as const);
const openMenu = async (page: Page, text: string) => {
  await row(page, text).locator(".bubble").click({ button: "right" });
  await expect(menu(page)).toBeVisible();
};

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 235), await newPhone(browser, { latitude: 0, longitude: 0 }, 235)];
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
    page.on("websocket", (ws) => ws.on("framesent", ({ payload }) => { if (String(payload).includes('"msg"')) frames.push(JSON.parse(String(payload))); }));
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

test("nhấn giữ là mở bảng; thả, đổi, bỏ biểu tượng thấy ở cả hai máy", async () => {
  await say(binh, "Tối nay ăn phở nha");
  await expect(row(an, "Tối nay")).toBeVisible();
  await hold(an, ".bubble");
  await expect(menu(an)).toBeVisible();
  for (const button of await menu(an).getByRole("button").all()) {
    const size = (await button.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
  }
  await shot(an, "tim-1-bang");
  await menu(an).getByRole("button", { name: "Thương" }).click();
  for (const page of [an, binh]) await expect(row(page, "Tối nay").locator(".reactions")).toContainText("❤️");
  await openMenu(binh, "Tối nay");
  await menu(binh).getByRole("button", { name: "Thương" }).click();
  for (const page of [an, binh]) await expect(row(page, "Tối nay").locator(".reactions")).toContainText("❤️ 2");
  await shot(binh, "tim-2-hai-nguoi");
  await openMenu(an, "Tối nay");
  await expect(menu(an).getByRole("button", { name: "Thương" })).toHaveAttribute("aria-pressed", "true");
  await menu(an).getByRole("button", { name: "Cười" }).click();
  await expect(row(binh, "Tối nay").locator(".reactions")).toContainText("An thả Cười, Bạn thả Thương");
  await openMenu(binh, "Tối nay");
  await menu(binh).getByRole("button", { name: "Thương" }).click();
  await expect(row(an, "Tối nay").locator(".reactions")).toHaveText(/^Bạn thả Cười😂$/);
  await expect(an.locator(".bubble")).toHaveCount(1); // không lượt thả nào thành bong bóng
});

test("tấn công: khung gửi lên server không cho biết đâu là thả tim", async () => {
  expect(frames.length).toBeGreaterThanOrEqual(5);
  for (const frame of frames) expect(Object.keys(frame)).toEqual(["t", "id", "box"]);
  expect(new Set(frames.map((f) => (f.box as string).length)).size).toBe(1);
});

test("trả lời: thanh trích, bàn phím mở, khung trích ở cả hai máy, chạm là tới tin gốc", async () => {
  await openMenu(an, "Tối nay");
  await menu(an).getByRole("button", { name: "Trả lời" }).click();
  await expect(menu(an)).toHaveCount(0);
  await expect(an.locator(".replying")).toHaveText("Trả lời BìnhTối nay ăn phở nha");
  await expect(box(an)).toBeFocused();
  await shot(an, "tim-3-dang-tra-loi");
  await say(an, "Phở bò hay phở gà");
  await expect(an.locator(".replying")).toHaveCount(0);
  await expect(row(an, "Phở bò").locator(".quote")).toHaveText("Trả lời: BìnhTối nay ăn phở nha");
  await expect(row(binh, "Phở bò").locator(".quote")).toHaveText("Trả lời: BạnTối nay ăn phở nha");
  await shot(binh, "tim-4-khung-trich");
  // Tin gốc chỉ sáng 1,2 giây, hỏi từ ngoài có thể trượt: canh sẵn trong trang trước khi chạm.
  const lit = binh.locator(".messages").evaluate((list) => new Promise<string>((resolve) => {
    new MutationObserver(() => {
      const goal = list.querySelector(".messages__row--goal");
      if (goal) resolve(goal.textContent!);
    }).observe(list, { subtree: true, attributeFilter: ["class"] });
  }));
  await row(binh, "Phở bò").locator(".quote").click();
  expect(await lit).toContain("Tối nay");
  await say(an, "Tin sau thì không trích nữa");
  await expect(row(binh, "Tin sau").locator(".quote")).toHaveCount(0);
});

test("trả lời bằng sticker; bỏ trả lời thì gửi như thường", async () => {
  await openMenu(binh, "Phở bò");
  await menu(binh).getByRole("button", { name: "Trả lời" }).click();
  await binh.getByRole("button", { name: "Chọn sticker" }).click();
  await binh.getByRole("button", { name: "Gửi sticker Ngon" }).click();
  await expect(an.locator(".messages__row", { has: an.locator("img[alt='😋']") }).locator(".quote")).toContainText("Phở bò hay phở gà");
  await expect(binh.locator(".replying")).toHaveCount(0);
  await openMenu(binh, "Phở bò");
  await menu(binh).getByRole("button", { name: "Trả lời" }).click();
  await binh.getByRole("button", { name: "Bỏ trả lời" }).click();
  await say(binh, "Uống trà đá luôn");
  await expect(row(an, "Uống trà đá luôn").locator(".quote")).toHaveCount(0);
});

test("chạm nhanh, cuộn từ trên bong bóng: không mở bảng; giữ trúng link: mở bảng chứ không mở link", async () => {
  await say(binh, "Quán đây https://vi.wikipedia.org/wiki/Pho");
  const link = an.locator(".bubble a").last();
  await expect(link).toBeVisible();
  await press(an, "Uống trà đá luôn", 0, 100);
  await expect(menu(an)).toHaveCount(0);
  await press(an, "Uống trà đá luôn", 50, 600);
  await expect(menu(an)).toHaveCount(0);
  const pages = an.context().pages().length;
  await hold(an, ".bubble a");
  await an.waitForTimeout(300);
  expect(an.context().pages()).toHaveLength(pages);
  await menu(an).getByRole("button", { name: "Sao chép" }).click();
  expect(await an.evaluate(() => navigator.clipboard.readText())).toBe("Quán đây https://vi.wikipedia.org/wiki/Pho");
});

test("giữ link tới khi bảng mở rồi nhả: cú bấm rơi vào link không mở nó; chạm thường thì link vẫn mở", async () => {
  // iPhone gửi cú bấm sau khi nhả tay cho đúng chỗ đã đặt tay, dù bảng đã che lên. Chuột của Playwright thì bấm vào bảng, nên phải tự phát.
  const press = (ms: number) => an.locator(".bubble a").last().evaluate(async (link, ms) => {
    const { x, y } = link.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, clientX: x + 5, clientY: y + 5 };
    const fire = (type: string) => link.dispatchEvent(new PointerEvent(type, { ...at, pointerId: 6, pointerType: "touch", isPrimary: true }));
    let opens = false; // cú bấm đi hết đường mà app không chặn; chặn ở đây để test không mở tab thật
    const last = (e: Event) => { opens = !e.defaultPrevented; e.preventDefault(); };
    window.addEventListener("click", last);
    fire("pointerdown");
    await new Promise((resolve) => setTimeout(resolve, ms));
    const menu = document.querySelector("dialog[open]") !== null;
    fire("pointerup");
    link.dispatchEvent(new MouseEvent("click", { ...at, detail: 1 }));
    window.removeEventListener("click", last);
    return { menu, opens };
  }, ms);
  expect(await press(600)).toEqual({ menu: true, opens: false });
  await an.keyboard.press("Escape");
  await expect(menu(an)).toHaveCount(0);
  expect(await press(50)).toEqual({ menu: false, opens: true });
});

/** Kéo ngang bong bóng `dx` điểm, từ giữa bong bóng. */
const drag = async (page: Page, text: string, dx: number, dy = 0) => {
  await expect(page.locator("[data-pull]")).toHaveCount(0); // tin còn đang trượt về chỗ thì đo ra vị trí lệch
  const at = (await row(page, text).locator(".bubble").boundingBox())!;
  const x = at.x + at.width / 2, y = at.y + at.height / 2;
  await swipe(page, [x, y], [x + dx, y + dy]);
};

test("kéo tin sang phải hay sang trái là trả lời ngay, tin của ai cũng được", async () => {
  for (const [text, dx, bar] of [["Uống trà đá luôn", 90, "Trả lời Bình"], ["Uống trà đá luôn", -90, "Trả lời Bình"], ["Phở bò hay phở gà", 90, "Trả lời tin của bạn"], ["Phở bò hay phở gà", -90, "Trả lời tin của bạn"]] as const) {
    await drag(an, text, dx);
    await expect(an.locator(".replying")).toHaveText(bar + text);
    await expect(box(an)).toBeFocused();
    await expect(menu(an)).toHaveCount(0);
    await expect(an.locator("[data-pull]")).toHaveCount(0); // tin về lại chỗ cũ
    await an.getByRole("button", { name: "Bỏ trả lời" }).click();
  }
  await drag(an, "Uống trà đá luôn", 90);
  await expect(an.locator("[data-pull]")).toHaveCount(0); // tin về lại chỗ cũ
  await say(an, "Trà đá thì đi");
  await expect(row(binh, "Trà đá thì đi").locator(".quote")).toHaveText("Trả lời: BạnUống trà đá luôn");
  // Kéo bắt đầu trên link: nhả tay ra không được mở nó (swallowClick). Cú bấm giả ở đây là cú trình duyệt có thể bắn ngay sau khi nhả.
  const clicked = await an.evaluate(() => {
    const link = [...document.querySelectorAll(".bubble a")].at(-1)!;
    const { x, y } = link.getBoundingClientRect();
    const fire = (type: string, dx: number) => link.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 11, pointerType: "touch", isPrimary: true, clientX: x + 30 + dx, clientY: y + 5 }));
    fire("pointerdown", 0);
    fire("pointermove", 30);
    fire("pointermove", 90);
    fire("pointerup", 90);
    return !link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
  });
  expect(clicked).toBe(true);
  await an.getByRole("button", { name: "Bỏ trả lời" }).click();
});

test("kéo chưa tới, cuộn dọc, hay kéo từ mép trái: không trả lời gì; đang kéo thì danh sách không trượt ngang", async () => {
  await drag(an, "Uống trà đá luôn", 14);
  await drag(an, "Uống trà đá luôn", 40, 120);
  // Đặt tay lại lên tin còn đang trượt về chỗ, giữ quá lúc nó về tới nơi, rồi mới cuộn dọc: tin không được kẹt cờ đang kéo.
  await row(an, "Uống trà đá luôn").locator(".bubble").evaluate(async (bubble) => {
    const { x, y } = bubble.getBoundingClientRect();
    const fire = (type: string, dx: number, dy = 0) => bubble.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 8, pointerType: "touch", isPrimary: true, clientX: x + 60 + dx, clientY: y + 10 + dy }));
    fire("pointerdown", 0);
    fire("pointermove", 14);
    fire("pointerup", 14);
    fire("pointerdown", 0);
    await new Promise((resolve) => setTimeout(resolve, 250));
    fire("pointermove", 0, 40);
    fire("pointerup", 0, 40);
  });
  await expect(an.locator("[data-pull]")).toHaveCount(0);
  const at = (await row(an, "Uống trà đá luôn").locator(".bubble").boundingBox())!;
  await swipe(an, [at.x + 3, at.y + 10], [at.x + 140, at.y + 12]);
  await expect(an.locator(".replying")).toHaveCount(0);
  const own = (await row(an, "Trà đá thì đi").locator(".bubble").boundingBox())!; // sát mép phải, kéo sang phải là ra khỏi khung
  const x = own.x + own.width / 2;
  await an.evaluate(([x, y]) => {
    const target = document.elementFromPoint(x!, y!)!;
    const fire = (type: string, dx: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: "touch", isPrimary: true, clientX: x! + dx, clientY: y! }));
    fire("pointerdown", 0);
    for (const dx of [20, 50, 90]) fire("pointermove", dx);
  }, [x, own.y + own.height / 2]);
  await expect(an.locator("[data-pull]")).toHaveCount(1);
  await expect(an.locator(".messages__reply")).toHaveAttribute("data-armed", "");
  await an.mouse.move(200, own.y - 40);
  await an.mouse.wheel(60, 0);
  await an.waitForTimeout(300);
  expect(await an.locator(".messages").evaluate((el) => el.scrollLeft)).toBe(0);
  await shot(an, "vuot-1-dang-keo");
  // Đã đủ xa mà hệ thống giành cử chỉ (cuộc gọi tới, bảng thông báo kéo xuống): không phải người dùng nhả tay.
  await an.evaluate((x) => window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 9, pointerType: "touch", isPrimary: true, clientX: x })), x + 90);
  await expect(an.locator("[data-pull]")).toHaveCount(0);
  await expect(an.locator(".replying")).toHaveCount(0);
});

test("chỉ dùng bàn phím cũng mở được bảng", async () => {
  await row(an, "Uống trà đá luôn").getByRole("button", { name: "Tùy chọn tin nhắn" }).focus();
  await an.keyboard.press("Enter");
  await expect(menu(an)).toBeVisible();
  await an.keyboard.press("Escape");
  await expect(menu(an)).toHaveCount(0);
});

test("mất mạng lúc thả tim: có mạng lại thì tự gửi", async () => {
  await an.context().setOffline(true);
  await openMenu(an, "Uống trà đá luôn");
  await menu(an).getByRole("button", { name: "Thích" }).click();
  await expect(row(an, "Uống trà đá luôn").locator(".reactions")).toContainText("👍");
  await expect(row(binh, "Uống trà đá luôn").locator(".reactions")).toHaveCount(0);
  await an.context().setOffline(false);
  await expect(row(binh, "Uống trà đá luôn").locator(".reactions")).toContainText("👍", { timeout: 30_000 });
});

test("mở lại app: biểu tượng và khung trích còn nguyên, không báo động; 375 px không tràn ngang", async () => {
  await binh.setViewportSize({ width: 375, height: 700 });
  await binh.reload();
  await expect(row(binh, "Tối nay").locator(".reactions")).toContainText("😂", { timeout: 20_000 }); // tải lại trang rồi nối lại phòng
  await expect(row(binh, "Phở bò").locator(".quote")).toContainText("Tối nay ăn phở nha");
  await expect(binh.getByText("tin bị sửa")).toHaveCount(0);
  expect(await binh.locator(".messages").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await shot(binh, "tim-5-mo-lai");
});
