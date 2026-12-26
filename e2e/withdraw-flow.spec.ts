// Thu hồi tin giữa hai máy thật. Điều phải giữ: bản mã mất khỏi server chứ không chỉ khỏi màn hình, và app không nói "đã thu hồi" khi
// người kia vẫn đọc được.
import { type Page, expect, test } from "@playwright/test";
import { keepCode, more, newPhone, tab } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page, binh: Page;
let pages: { id: string; box: string }[][] = []; // mọi trang tin server trả cho Bình
const sent: { id: string; drop?: string; photo?: string }[] = []; // khung tin An gửi lên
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
const bubble = (page: Page, text: string) => page.locator(".bubble", { hasText: text });
const goneLines = (page: Page) => page.locator(".bubble--gone");
const sheet = (page: Page) => page.getByRole("dialog");
const askUndo = async (page: Page, target = page.locator(".bubble").last()) => {
  await target.click({ button: "right" });
  await sheet(page).getByRole("button", { name: "Thu hồi" }).click();
  await expect(sheet(page)).toContainText("Người ấy có thể đã đọc");
};
const withdraw = async (page: Page, target?: ReturnType<Page["locator"]>) => {
  await askUndo(page, target);
  await sheet(page).getByRole("button", { name: "Thu hồi" }).click();
  await expect(sheet(page)).toHaveCount(0);
};
const calm = async () => { for (const page of [an, binh]) await expect(page.getByText("tin bị sửa")).toHaveCount(0); };

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 242), await newPhone(browser, { latitude: 0, longitude: 0 }, 242)];
  binh.on("websocket", (ws) => ws.on("framereceived", ({ payload }) => { if (String(payload).startsWith('{"t":"page"')) pages.push(JSON.parse(String(payload)).messages); }));
  an.on("websocket", (ws) => ws.on("framesent", ({ payload }) => { if (String(payload).startsWith('{"t":"msg"')) sent.push(JSON.parse(String(payload))); }));
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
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

test("thu hồi: hỏi lại, rồi mất ở cả hai máy và mất cả trong khung trích; server không trả bản mã nữa", async () => {
  await say(an, "Quà sinh nhật là vé xem phim");
  await expect(bubble(binh, "vé xem phim")).toBeVisible();
  await bubble(binh, "vé xem phim").click({ button: "right" });
  await expect(sheet(binh).getByRole("button", { name: "Thu hồi" })).toHaveCount(0); // tin của người kia
  await sheet(binh).getByRole("button", { name: "Trả lời" }).click();
  await say(binh, "Hả, gì cơ");
  await expect(binh.locator(".quote")).toContainText("vé xem phim");

  await bubble(an, "vé xem phim").click({ button: "right" });
  await shot(an, "thu-hoi-1-bang");
  await an.keyboard.press("Escape");
  await expect(sheet(an)).toHaveCount(0);
  await askUndo(an, bubble(an, "vé xem phim"));
  await shot(an, "thu-hoi-2-hoi-lai");
  await sheet(an).getByRole("button", { name: "Giữ lại" }).click();
  await an.keyboard.press("Escape");
  await expect(sheet(an)).toHaveCount(0);
  await expect(bubble(an, "vé xem phim")).toBeVisible();

  await withdraw(an, bubble(an, "vé xem phim"));
  for (const page of [an, binh]) {
    await expect(goneLines(page)).toHaveText(/Tin đã thu hồi$/);
    await expect(page.locator(".quote")).toContainText("Tin đã thu hồi");
    await expect(page.locator("body")).not.toContainText("vé xem phim");
  }
  await shot(binh, "thu-hoi-3-nguoi-kia");
  const { drop } = sent.at(-1)!;
  pages = [];
  await binh.reload();
  await expect(goneLines(binh)).toBeVisible();
  expect(pages.flat().find((m) => m.id === drop)).toMatchObject({ box: "" });
  await calm();
});

test("thu hồi ảnh lúc người ấy đang mở to: ảnh đóng lại, và server không còn bản mã", async () => {
  const jpeg = Buffer.from(await an.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 300, height: 200 });
    canvas.getContext("2d")!.fillRect(0, 0, 200, 100);
    return [...new Uint8Array(await (await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/jpeg"))).arrayBuffer())];
  }));
  await (await more(an)).getByLabel("Ảnh").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: jpeg });
  await an.getByRole("button", { name: "Gửi cho Bình" }).click();
  await binh.getByRole("button", { name: "Xem ảnh" }).click();
  await expect(sheet(binh).getByAltText("Ảnh")).toBeVisible();
  await expect(an.getByRole("button", { name: "Xem ảnh" })).toBeVisible();
  await withdraw(an, an.locator(".bubble--photo"));
  await expect(sheet(binh)).toHaveCount(0);
  for (const page of [an, binh]) {
    await expect(goneLines(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Xem ảnh" })).toHaveCount(0);
  }
  const { photo } = sent.at(-1)!;
  expect(await binh.evaluate(async (id) => (await fetch(`/api/room/photos/${id}`)).status, photo)).toBe(404);
});

test("cú quậy đã thu hồi thì không tự bày ra", async () => {
  await tab(binh, "Học").click();
  await more(an, "Quậy máy");
  await sheet(an).getByRole("button", { name: "Muỗi", exact: true }).click();
  const at = (await an.getByRole("button", { name: "Giữ để nạp lực" }).boundingBox())!;
  await an.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await an.mouse.down();
  await an.waitForTimeout(100);
  await an.mouse.up();
  await expect(sheet(an)).toHaveCount(0);
  await withdraw(an);
  await expect(goneLines(an)).toHaveCount(3);
  await tab(binh, "Chat").click();
  await expect(goneLines(binh)).toHaveCount(3);
  await binh.waitForTimeout(1_000);
  await expect(binh.getByTestId("prank-stage")).toHaveCount(0);
});

test("mất mạng rồi tắt app: không nói là đã thu hồi; mở lại thì lệnh tự đi, tin xếp sau không báo động giả", async () => {
  await say(an, "Nhắn nhầm người rồi");
  await expect(bubble(binh, "Nhắn nhầm")).toBeVisible();
  await an.context().setOffline(true);
  await withdraw(an, bubble(an, "Nhắn nhầm"));
  await expect(an.getByText("Đang thu hồi…")).toBeVisible();
  await expect(bubble(an, "Nhắn nhầm")).toBeVisible();
  await shot(an, "thu-hoi-4-dang-cho");
  await say(an, "Tin này xếp sau");
  await expect(an.getByText("Chưa thu hồi, thử lại")).toBeVisible({ timeout: 20_000 });
  await shot(an, "thu-hoi-5-chua-gui");
  await an.goto("about:blank");
  await expect(bubble(binh, "Nhắn nhầm")).toBeVisible();
  await an.context().setOffline(false);
  await an.goto("/");
  await expect(bubble(binh, "Tin này xếp sau")).toBeVisible({ timeout: 30_000 });
  for (const page of [an, binh]) {
    await expect(goneLines(page)).toHaveCount(4);
    await expect(page.locator("body")).not.toContainText("Nhắn nhầm");
  }
  await calm();
});

test("sticker cũng thu hồi được; 375 px không tràn; quá 24 giờ thì không còn nút", async () => {
  await an.getByRole("button", { name: "Chọn sticker" }).click();
  await an.getByRole("button", { name: "Gửi sticker Ngon" }).click();
  await expect(binh.locator("img[alt='😋']")).toBeVisible();
  await withdraw(an, an.locator(".bubble--emoji"));
  await expect(goneLines(binh)).toHaveCount(5);
  await expect(binh.locator("img[alt='😋']")).toHaveCount(0);
  await an.setViewportSize({ width: 375, height: 700 });
  expect(await an.locator(".messages").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await an.evaluate((day) => { const now = Date.now; Date.now = () => now() + day; }, 86_400_000);
  await bubble(an, "xếp sau").click({ button: "right" });
  await expect(sheet(an).getByRole("button", { name: "Trả lời" })).toBeVisible();
  await expect(sheet(an).getByRole("button", { name: "Thu hồi" })).toHaveCount(0);
  await calm();
});
