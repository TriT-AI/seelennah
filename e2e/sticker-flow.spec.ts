// Sticker động giữa hai máy thật. Điều phải giữ: nhìn mọi yêu cầu mạng cũng không đoán được ai đang gõ hay nhận hình nào.
import { type Page, expect, test } from "@playwright/test";
import { STICKERS } from "../src/chat/stickers";
import { keepCode, more, newPhone, tab } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page, binh: Page;
const asked: string[] = []; // mọi yêu cầu HTTP của hai máy, trừ hình nhúng sẵn
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined);
const box = (page: Page) => page.getByLabel("Tin nhắn mới");
const strip = (page: Page) => page.getByRole("group", { name: "Gợi ý sticker" });
const inStrip = (page: Page) => strip(page).getByRole("button").evaluateAll((all) => all.map((el) => el.querySelector("img")?.alt ?? el.textContent));
const all = Object.keys(STICKERS);

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 220), await newPhone(browser, { latitude: 0, longitude: 0 }, 220)];
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
    page.on("request", (r) => { if (!r.url().startsWith("data:")) asked.push(r.url()); });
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

test("gõ “vui” là có sticker động; chạm là gửi, bàn phím vẫn mở, ô soạn trống", async () => {
  await expect(strip(an)).toHaveCount(0);
  await box(an).click();
  await box(an).pressSequentially("vui");
  await expect(strip(an)).toBeVisible();
  expect(await inStrip(an)).toEqual(["😄", "🥳", "💃", "🤣"]);
  for (const button of await strip(an).getByRole("button").all()) {
    const size = (await button.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
  }
  await shot(an, "sticker-1-goi-y");
  await box(an).blur(); // iPhone bỏ tiêu điểm khi chạm nút dù đã chặn pointerdown: app phải tự trả lại, không thì bàn phím đóng
  await strip(an).getByRole("button", { name: "Gửi sticker Nhảy" }).click();
  await expect(box(an)).toHaveValue("");
  await expect(box(an)).toBeFocused();
  await expect(strip(an)).toHaveCount(0);
  await expect(binh.locator(".bubble img[alt='💃'][data-moving]")).toBeVisible();
  expect(await binh.locator(".bubble img[alt='💃']").evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(160);
  await shot(binh, "sticker-2-nhan");
});

test("có chữ khác thì chữ còn nguyên; dải ẩn tới khi chữ đổi", async () => {
  await box(an).fill("hôm nay vui quá");
  await strip(an).getByRole("button", { name: "Gửi sticker Ăn mừng" }).click();
  await expect(binh.locator(".bubble img[alt='🥳']")).toBeVisible();
  await expect(box(an)).toHaveValue("hôm nay vui quá");
  await an.waitForTimeout(400);
  await expect(strip(an)).toHaveCount(0);
  await box(an).pressSequentially(" haha");
  await expect(strip(an)).toBeVisible();
  await box(an).fill("");
});

test("gõ ngang qua một từ khóa thì dải không nháy", async () => {
  await box(an).evaluate((el) => {
    (window as any).seen = 0;
    new MutationObserver(() => { if (document.querySelector("[aria-label='Gợi ý sticker']")) (window as any).seen++; }).observe(el.closest("main")!, { childList: true, subtree: true });
  });
  await box(an).pressSequentially("hiểu rồi", { delay: 60 }); // đi qua "hi"
  await an.waitForTimeout(400);
  expect(await an.evaluate(() => (window as any).seen)).toBe(0);
  await box(an).fill("");
});

test("lời nhớ đang chờ thì tới trước sticker", async () => {
  await more(an, "Lời nhớ");
  await an.getByRole("dialog", { name: "Lời nhớ" }).getByRole("button", { name: "Anh nhớ em quá" }).click();
  await box(an).fill("haha");
  await strip(an).getByRole("button", { name: "Gửi sticker Cười lăn" }).click();
  await expect(binh.locator(".bubble img[alt='🤣']")).toBeVisible();
  await expect(binh.locator(".bubble").nth(-2)).toContainText("Anh nhớ em quá");
});

test("tấn công: gõ mọi từ khóa, mở bảng, gửi và nhận đủ bộ mà server không thấy yêu cầu nào", async () => {
  expect(asked.filter((url) => url.endsWith(".bin"))).toHaveLength(2); // mỗi máy đúng một lần, từ lúc mở chat
  asked.length = 0;
  for (const word of ["buồn", "nhớ", "yêu", "giận", "ngủ ngon", "đói", "sốc", "ngại", "ok", "cảm ơn", "chúc mừng", "cố lên", "sinh nhật", "chào", "xịn"]) {
    await box(an).fill(word);
    await expect(strip(an), word).toBeVisible();
  }
  await box(an).fill("");
  for (const emoji of all) {
    await an.getByRole("button", { name: "Chọn sticker" }).click();
    const sheet = an.getByRole("dialog", { name: "Sticker" });
    await expect(sheet.getByRole("button", { name: /^Gửi sticker/ })).toHaveCount(27);
    if (emoji === all[0]) { await an.waitForTimeout(500); await shot(an, "sticker-3-bang"); }
    await sheet.getByRole("button", { name: `Gửi sticker ${STICKERS[emoji]}`, exact: true }).click();
    await expect(sheet).toHaveCount(0);
  }
  await expect(binh.locator(`.bubble img[alt='${all.at(-1)}']`)).toBeVisible();
  for (const emoji of all) expect(await binh.locator(`.bubble img[alt='${emoji}']`).count(), emoji).toBeGreaterThan(0);
  expect(asked).toEqual([]);
});

test("tấn công: người cầm máy không đọc được dạo này chủ máy gõ gì, gửi hình nào", async () => {
  for (const page of [an, binh]) {
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
    for (const trace of [...all, "vui", "haha", "buồn", "ngủ"]) expect(kept).not.toContain(trace);
  }
});

test("dồn nhiều sticker: chỉ 5 hình mới nhất chuyển động; bật Giảm chuyển động thì dừng ngay", async () => {
  await expect(binh.locator(".bubble img.sticker")).toHaveCount(30);
  await expect(binh.locator(".bubble img[data-moving]")).toHaveCount(5);
  await binh.emulateMedia({ reducedMotion: "reduce" });
  await expect(binh.locator(".bubble img[data-moving]")).toHaveCount(0);
  await expect(binh.locator(".bubble img.sticker")).toHaveCount(30);
  await binh.emulateMedia({ reducedMotion: "no-preference" });
});

test("tắt gợi ý trong Cài đặt: không hiện dải nữa, bảng sticker vẫn dùng được", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Tắt gợi ý sticker" }).click();
  await expect(an.getByRole("button", { name: "Bật gợi ý sticker" })).toBeVisible();
  await an.getByText("Quyền riêng tư").click();
  await expect(an.getByText("Noto Emoji Animation")).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await box(an).fill("vui");
  await an.waitForTimeout(400);
  await expect(strip(an)).toHaveCount(0);
  await an.getByRole("button", { name: "Chọn sticker" }).click();
  await an.getByRole("button", { name: "Gửi sticker Cháy" }).click();
  await expect(binh.locator(".bubble img[alt='🔥']")).toHaveCount(2);
  await expect(box(an)).toHaveValue("vui"); // gửi từ bảng thì không đụng tới chữ đang soạn
  await box(an).fill("");
});

test("không tải được gói: tin vẫn hiện emoji to, không trống", async () => {
  await binh.route(/\.bin$/, (route) => route.abort());
  await binh.reload();
  await expect(binh.locator(".bubble--emoji").last()).toContainText("🔥");
  await expect(binh.locator(".bubble img.sticker")).toHaveCount(0);
  await tab(binh, "Chat").click();
});
