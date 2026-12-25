// Hai máy thật gửi ảnh và link cho nhau. Trang ngoài thì giả ở /api/link; phần server tự đọc trang đã có test/worker/link-preview.test.ts.
import { type Page, expect, test } from "@playwright/test";
import { keepCode, newPhone } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page, binh: Page;
const outside: string[] = []; // mọi request rời khỏi app, của cả hai máy
const sent: { url: string; body: Buffer | null }[] = [];
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined);

/** PNG vẽ ngay trong trang; JPEG thì chèn thêm EXIF giả để xem nó có bị bỏ không. */
const picture = (page: Page, w: number, h: number, type: string) => page.evaluate(async ([w, h, type]) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), ctx = canvas.getContext("2d")!;
  const sky = ctx.createLinearGradient(0, 0, w as number, h as number);
  sky.addColorStop(0, "#ff9f86"); sky.addColorStop(1, "#3b4db8");
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w as number, h as number);
  const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), type as string));
  return [...new Uint8Array(await blob.arrayBuffer())];
}, [w, h, type] as const).then((bytes) => Buffer.from(bytes));

async function withGps(page: Page): Promise<Buffer> {
  const jpeg = await picture(page, 2400, 1800, "image/jpeg"), exif = Buffer.from("Exif\0\0GPS-BIMAT-21.0285");
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, jpeg.subarray(2)]);
}

test.beforeAll(async ({ browser }) => {
  [an, binh] = [await newPhone(browser, { latitude: 0, longitude: 0 }, 150), await newPhone(browser, { latitude: 0, longitude: 0 }, 150)];
  for (const page of [an, binh]) page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost") && !r.url().startsWith("data:")) outside.push(r.url());
    if (r.method() === "POST") sent.push({ url: r.url(), body: r.postDataBuffer() });
  });
  for (const [page, name] of [[an, "An"], [binh, "Bình"]] as const) {
    await page.goto("/");
    await page.getByRole("button", { name: "Bắt đầu" }).click();
    await page.getByLabel("Tên gọi").fill(name);
    await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
    await keepCode(page);
  }
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  await an.getByRole("button", { name: "Tạo mã mời" }).click();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: /^Tôi được mời/ }).click();
  await binh.getByLabel("Hoặc dán mã").fill(code);
  await binh.getByRole("button", { name: "Tiếp tục" }).click();
  for (const page of [an, binh]) await page.getByRole("button", { name: "Giống nhau" }).click();
  await expect(an.getByRole("heading", { name: "Bình" })).toBeVisible();
  await expect(binh.getByRole("heading", { name: "An" })).toBeVisible();
});

const write = (page: Page, text: string) => page.getByLabel("Tin nhắn mới").fill(text);
const send = (page: Page) => page.getByRole("button", { name: "Gửi", exact: true }).click();

test("gửi ảnh: xem lại, gửi, người kia thấy; EXIF bị bỏ và server chỉ nhận bản mã", async () => {
  await an.getByLabel("Gửi ảnh").setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: await withGps(an) });
  await expect(an.getByAltText("Ảnh sắp gửi")).toBeVisible();
  await shot(an, "1-xem-lai-anh");
  expect(sent.filter((r) => r.url.includes("/photos"))).toHaveLength(0); // chưa bấm gửi thì chưa có gì rời máy
  await an.getByRole("button", { name: "Gửi cho Bình" }).click();
  await expect(an.getByRole("dialog")).toHaveCount(0);
  await expect(binh.getByRole("button", { name: "Xem ảnh" })).toBeVisible();
  const [upload] = sent.filter((r) => r.url.includes("/photos"));
  expect(upload!.body!.includes(Buffer.from([0xff, 0xd8, 0xff]))).toBe(false);
  const src = await binh.locator(".picture img").getAttribute("src");
  const jpeg = Buffer.from(src!.split(",")[1]!, "base64");
  expect(jpeg.includes("GPS-BIMAT")).toBe(false);
  expect(await binh.locator(".picture img").evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1440, 1080]);
});

test("tệp không phải ảnh thì báo, không gửi", async () => {
  await an.getByLabel("Gửi ảnh").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await expect(an.getByRole("alert")).toContainText("Không đọc được ảnh này");
  await expect(an.getByRole("button", { name: "Gửi cho Bình" })).toBeDisabled();
  await an.getByRole("button", { name: "Đóng" }).click();
  await expect(an.getByRole("dialog")).toHaveCount(0);
});

const LINK = "https://youtu.be/ee11yEsDUgQ?is=LBrXBiFTg1tYZfAm";

test("link: chưa bật thì server không biết gì, link vẫn bấm được", async () => {
  await write(an, "xem https://bao.vn/BIMAT nè");
  await expect(an.getByText("Máy chủ sẽ thấy link bạn gửi")).toBeVisible();
  await shot(an, "2-hoi-bat-xem-truoc");
  await send(an);
  await expect(binh.getByRole("link", { name: "https://bao.vn/BIMAT" })).toHaveAttribute("rel", "noopener noreferrer");
  expect(sent.filter((r) => r.url.includes("/api/link"))).toHaveLength(0);
});

test("bật rồi dán link YouTube: thấy thẻ trước khi gửi, người kia thấy thẻ mà không gọi ra ngoài", async () => {
  const thumb = await picture(an, 480, 360, "image/png");
  await an.route("**/api/link", (route) => route.fulfill({ json: { title: "Tại sao đồ ăn nhanh ngon nhất nước Mỹ lại ngày càng đắt", desc: "Kênh Thử Nghiệm", site: "YouTube", image: "https://i.ytimg.com/vi/x/hqdefault.jpg" } }));
  await an.route("**/api/link/image", (route) => route.fulfill({ body: thumb, contentType: "application/octet-stream" }));
  await write(an, LINK);
  await an.getByRole("button", { name: "Bật", exact: true }).last().click();
  await expect(an.locator(".linkdraft strong")).toContainText("Tại sao đồ ăn nhanh");
  await expect(an.locator(".linkdraft img")).toBeVisible();
  await shot(an, "3-the-truoc-khi-gui");
  await send(an);
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("");
  const card = binh.locator("a.linkcard");
  await expect(card).toContainText("youtu.be");
  await expect(card).toContainText("Tại sao đồ ăn nhanh");
  await expect(card).toHaveAttribute("href", LINK);
  await expect(card.locator("img")).toBeVisible();
  await expect(an.locator("a.linkcard img")).toBeVisible();
  await shot(binh, "4-nguoi-nhan");
  await shot(an, "5-nguoi-gui");
  expect(outside).toEqual([]);
});

test("gửi ngay khi vừa dán: chờ thẻ rồi mới đi; trang không trả lời thì bấm gửi lần nữa là đi luôn", async () => {
  await write(an, "https://a.vn/nhanh");
  await send(an);
  await expect(binh.locator("a.linkcard")).toHaveCount(2);
  await an.unroute("**/api/link");
  await an.route("**/api/link", () => {}); // im lặng mãi
  await write(an, "https://a.vn/cham");
  await send(an);
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("https://a.vn/cham");
  await send(an);
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("");
  await expect(binh.getByRole("link", { name: "https://a.vn/cham" })).toBeVisible();
  await expect(binh.locator("a.linkcard")).toHaveCount(2);
});

test("bỏ thẻ thì chỉ gửi link; lỗi mạng cũng không giữ tin lại", async () => {
  await an.unroute("**/api/link");
  await an.route("**/api/link", (route) => route.fulfill({ json: { title: "Không muốn" } }));
  await write(an, "https://a.vn/bo-the");
  await an.getByRole("button", { name: "Bỏ xem trước" }).click();
  await send(an);
  await expect(binh.getByRole("link", { name: "https://a.vn/bo-the" })).toBeVisible();
  await an.unroute("**/api/link");
  await an.route("**/api/link", (route) => route.abort());
  await write(an, "https://a.vn/loi");
  await send(an);
  await expect(binh.getByRole("link", { name: "https://a.vn/loi" })).toBeVisible();
  await expect(binh.getByText("Không muốn")).toHaveCount(0);
});

test("mở lại app vẫn thấy ảnh; người gửi xóa thì mất ở cả hai máy", async () => {
  await binh.reload();
  await binh.locator(".bubble--photo").scrollIntoViewIfNeeded(); // ảnh cũ chỉ tải khi cuộn tới
  await binh.getByRole("button", { name: "Xem ảnh" }).click();
  await expect(binh.getByRole("dialog").getByAltText("Ảnh")).toBeVisible();
  await expect(binh.getByRole("button", { name: "Xóa ảnh" })).toHaveCount(0); // không phải ảnh của mình
  await binh.getByRole("button", { name: "Đóng" }).click();
  await an.getByRole("button", { name: "Xem ảnh" }).click();
  await an.getByRole("button", { name: "Xóa ảnh" }).click();
  await an.getByRole("button", { name: "Xóa ảnh" }).click();
  await expect(an.getByText("Ảnh đã bị xóa")).toBeVisible();
  await binh.reload();
  await binh.locator(".bubble--photo").scrollIntoViewIfNeeded(); // ảnh cũ chỉ tải khi cuộn tới
  await expect(binh.getByText("Ảnh đã bị xóa")).toBeVisible();
  await expect(binh.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
});

test("tắt trong Cài đặt thì không gửi link lên server nữa", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Tắt xem trước link" }).click();
  await an.getByRole("button", { name: "Quay lại" }).click();
  sent.length = 0;
  await write(an, "https://a.vn/sau-khi-tat");
  await an.waitForTimeout(600);
  await send(an);
  await expect(binh.getByRole("link", { name: "https://a.vn/sau-khi-tat" })).toBeVisible();
  expect(sent.filter((r) => r.url.includes("/api/link"))).toHaveLength(0);
});
