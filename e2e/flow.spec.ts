import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Browser, type Page, expect, test } from "@playwright/test";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

async function newPhone(browser: Browser, position: { latitude: number; longitude: number }) {
  const context = await browser.newContext({ permissions: ["geolocation", "clipboard-read", "clipboard-write"], geolocation: position });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return page;
}

async function keepCode(page: Page): Promise<string> {
  await expect(page.locator(".code li")).toHaveCount(9);
  const groups = await page.locator(".code li").allTextContents();
  await page.getByRole("button", { name: "Tôi đã lưu mã" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  return groups.join("-");
}

async function signUp(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Tạo tài khoản mới" }).click();
  await page.getByLabel("Tên gọi").fill(name);
  await page.getByRole("button", { name: "Tạo bằng Face ID" }).click();
  const code = await keepCode(page);
  await expect(page.getByRole("heading", { name: `Chào ${name}` })).toBeVisible();
  return code;
}

const say = async (page: Page, text: string) => {
  await page.getByLabel("Tin nhắn mới").fill(text);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
};

let an: Page, binh: Page, anCode: string;

test.beforeAll(async ({ browser }) => {
  an = await newPhone(browser, { latitude: 21.0285, longitude: 105.8542 });
  binh = await newPhone(browser, { latitude: 21.0485, longitude: 105.8542 });
});

test("tạo tài khoản", async () => {
  anCode = await signUp(an, "An Bí Danh");
  await signUp(binh, "Bình Bí Danh");
});

test("ghép cặp, hai bên thấy cùng bốn hình", async () => {
  await an.getByRole("button", { name: "Mời người ấy" }).click();
  await expect(an.getByRole("img", { name: "Mã QR mời ghép cặp" })).toBeVisible();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: "Tôi có mã mời" }).click();
  await binh.getByLabel("Hoặc dán mã").fill(code);
  await binh.getByRole("button", { name: "Tiếp tục" }).click();
  const emoji = (page: Page) => page.getByLabel("Bốn hình xác nhận").textContent();
  expect(await emoji(an)).toBe(await emoji(binh));
  await an.getByRole("button", { name: "Giống nhau" }).click();
  await binh.getByRole("button", { name: "Giống nhau" }).click();
  await expect(an.getByRole("heading", { name: "Bình Bí Danh" })).toBeVisible();
  await expect(binh.getByRole("heading", { name: "An Bí Danh" })).toBeVisible();
});

test("nhắc bật thông báo trong chat; bỏ qua một lần thì chỉ còn trong Cài đặt", async () => {
  const ask = an.getByText("Bạn chưa bật thông báo cho hội thoại này.");
  await expect(ask).toBeVisible();
  await expect(an.getByRole("button", { name: "Đồng ý" })).toBeVisible();
  await an.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(ask).toHaveCount(0);
  await an.reload();
  await expect(an.getByRole("heading", { name: "Bình Bí Danh" })).toBeVisible();
  await an.waitForTimeout(500); // lời nhắc hiện sau một nhịp, nên chờ rồi mới kết luận là không có
  await expect(ask).toHaveCount(0);
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await expect(an.getByRole("button", { name: "Bật thông báo" })).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(binh.getByText("Bạn chưa bật thông báo cho hội thoại này.")).toBeVisible();
});

test("nhắn tin hai chiều, HTML chỉ là chữ", async () => {
  await say(an, "Anh nhớ em BIMATDAYNE");
  await expect(binh.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await say(binh, "<img src=x onerror=\"window.hacked=1\"><b>đậm</b>");
  await expect(an.getByText("<b>đậm</b>")).toBeVisible();
  expect(await an.evaluate(() => "hacked" in window)).toBe(false);
  for (let i = 1; i <= 5; i++) await say(an, `liên tiếp ${i}`);
  await expect(binh.getByText("liên tiếp 5")).toBeVisible();
  await expect(binh.getByRole("alert")).toHaveCount(0);
});

test("tải lại trang vẫn đọc được", async () => {
  await binh.reload();
  await expect(binh.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("mất mạng: tin chờ, rồi tự gửi đúng thứ tự khi có lại", async () => {
  let cut = true;
  await an.routeWebSocket(/room\/ws/, (ws) => { if (cut) void ws.close({ code: 1011 }); else ws.connectToServer(); });
  await an.reload();
  await expect(an.getByText("Đang kết nối…")).toBeVisible();
  await expect(an.getByRole("heading", { name: "Người ấy" })).toBeVisible();
  cut = false;
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible({ timeout: 20_000 });
  for (const n of [1, 2, 3]) await say(an, `sau khi có mạng ${n}`);
  await expect(binh.getByText("sau khi có mạng 3")).toBeVisible();
  await expect(binh.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
});

test("khoảng cách, rồi tắt", async () => {
  for (const page of [an, binh]) {
    await page.getByRole("button", { name: "Bật khoảng cách" }).click();
    await page.getByRole("button", { name: "Bật khoảng cách" }).click();
    await page.getByRole("button", { name: "Bật khoảng cách" }).click();
  }
  await expect(an.getByTestId("distance")).toContainText("2,2 km");
  await expect(binh.getByTestId("distance")).toContainText("2,2 km");

  await an.getByTestId("distance").click();
  const sheet = an.getByRole("dialog");
  await expect(sheet).toContainText("Bình Bí Danh gửi vị trí: vừa xong");
  await expect(sheet).toContainText("Bạn gửi vị trí: vừa xong");
  // Đứng yên một lúc rồi mới bấm: GPS không báo gì mới nhưng vẫn phải gửi được.
  await an.waitForTimeout(11_000);
  await sheet.getByRole("button", { name: "Gửi vị trí của tôi ngay" }).click();
  await expect(sheet.getByText("Đã gửi ✓")).toBeVisible({ timeout: 15_000 });
  await sheet.getByRole("button", { name: "Đóng" }).click();
  await expect(sheet).toHaveCount(0);

  // Một chạm là gửi lời nhớ, kèm khoảng cách.
  await an.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await an.getByRole("dialog").getByRole("button", { name: "Anh nhớ em quá" }).click();
  await expect(binh.getByText("Anh nhớ em quá 💗 Đang cách nhau 2,2 km")).toBeVisible();
  await expect(an.getByRole("button", { name: "Gửi lời nhớ" })).toBeEnabled({ timeout: 10_000 });
  await an.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await expect(binh.getByText("Anh nhớ em quá 💗 Đang cách nhau 2,2 km")).toHaveCount(2);
  await expect(binh.getByText("Anh nhớ em quá 💗 Đang cách nhau 2,2 km").last()).toBeInViewport();

  // Điện thoại khóa: service worker tự giải mã và hiện đúng câu.
  await binh.context().grantPermissions(["notifications", "geolocation"]);
  const cdp = await binh.context().newCDPSession(binh);
  const registered = new Promise<string>((resolve) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { if (e.registrations[0]) resolve(e.registrations[0].registrationId); }));
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: new URL(binh.url()).origin, registrationId: await registered, data: "" });
  await expect.poll(() => binh.evaluate(async () => {
    const list = await (await navigator.serviceWorker.ready).getNotifications();
    return list.map((n) => `${n.title}: ${n.body}`);
  })).toEqual(["An Bí Danh: Anh nhớ em quá 💗 Đang cách nhau 2,2 km"]);

  await binh.getByRole("button", { name: "Cài đặt" }).click();
  await binh.getByRole("button", { name: "Tắt chia sẻ khoảng cách" }).click();
  await expect(an.getByTestId("distance")).toHaveCount(0);
  await expect(an.getByText("Người ấy chưa bật")).toBeVisible();
});

test("dò toàn bộ dữ liệu server: không có nội dung, tên, tọa độ hay khóa", async () => {
  const secrets = ["BIMATDAYNE", "Bí Danh", "105.8542", "21.0285", anCode, anCode.replaceAll("-", "")];
  const files = readdirSync(".wrangler/e2e", { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  expect(files.length).toBeGreaterThan(3);
  let sawUsers = false;
  for (const file of files) {
    const data = readFileSync(join(file.parentPath, file.name));
    sawUsers ||= data.includes("recovery_public_key");
    for (const secret of secrets) expect(data.includes(secret), `${file.name} chứa ${secret}`).toBe(false);
  }
  expect(sawUsers).toBe(true);
});

test("máy mới: khôi phục bằng mã, đọc lại tin cũ", async ({ browser }) => {
  const old = an;
  an = await newPhone(browser, { latitude: 21.0285, longitude: 105.8542 });
  await an.goto("/");
  await an.getByRole("button", { name: "Dùng mã khôi phục" }).click();
  await an.getByLabel("Mã khôi phục").fill("SAI-MA");
  await an.getByRole("button", { name: "Khôi phục" }).click();
  await expect(an.getByRole("alert")).toContainText("chưa đúng");
  await an.getByLabel("Mã khôi phục").fill(anCode.toLowerCase());
  await an.getByRole("button", { name: "Khôi phục" }).click();
  await an.getByRole("button", { name: "Bật Face ID" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await say(an, "từ máy mới");
  await binh.reload();
  await expect(binh.getByText("từ máy mới")).toBeVisible();
  await expect(binh.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
  await expect(old.getByRole("button", { name: "Đăng nhập bằng Face ID" })).toBeVisible();
});

test("đổi mã ở máy khác: máy cũ phải nhập mã mới, không ghi đè bản sao", async ({ browser }) => {
  const other = await newPhone(browser, { latitude: 21.0285, longitude: 105.8542 });
  await other.goto("/");
  await other.getByRole("button", { name: "Dùng mã khôi phục" }).click();
  await other.getByLabel("Mã khôi phục").fill(anCode);
  await other.getByRole("button", { name: "Khôi phục" }).click();
  await other.getByRole("button", { name: "Để sau" }).click();
  await other.getByRole("button", { name: "Cài đặt" }).click();
  await other.getByRole("button", { name: "Tạo mã khôi phục mới" }).click();
  const oldCode = anCode;
  anCode = await keepCode(other);
  expect(anCode).not.toBe(oldCode);

  await an.getByRole("button", { name: "Đăng nhập bằng Face ID" }).click();
  await an.getByLabel("Mã khôi phục").fill(oldCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByRole("alert")).toContainText("không thuộc tài khoản");
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await other.context().close();
});

test("đặt lại Face ID bằng mã khôi phục", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đặt lại Face ID" }).click();
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Tiếp tục" }).click();
  await an.getByRole("button", { name: "Bật Face ID" }).click();
  await expect(an.getByRole("button", { name: "Đặt lại Face ID" })).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("hủy ghép rồi cùng khôi phục", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Hủy ghép cặp" }).click();
  await an.getByRole("button", { name: "Hủy ghép cặp" }).click();
  await expect(an.getByText("Cặp đã hủy")).toBeVisible();
  await expect(binh.getByText("Cặp đã hủy")).toBeVisible();
  await an.getByRole("button", { name: "Khôi phục" }).click();
  await expect(an.getByText("Đang chờ người ấy đồng ý.")).toBeVisible();
  await binh.reload();
  await binh.getByRole("button", { name: "Người ấy muốn quay lại. Đồng ý" }).click();
  await expect(binh.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await an.getByRole("button", { name: "Kiểm tra lại" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("đăng xuất, đăng nhập lại cần mã", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đăng xuất" }).click();
  await an.getByRole("button", { name: "Đăng xuất" }).click();
  await an.getByRole("button", { name: "Đăng nhập bằng Face ID" }).click();
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("button", { name: "Tạo tài khoản mới" })).toBeVisible();
}

test("bật Face ID cho máy mới: đọc lại tin cũ không cần mã, PRF không rời máy", async () => {
  // Cả bộ test đăng nhập quá 20 lần một phút. Giả một địa chỉ mạng khác; Cloudflare thật luôn ghi đè header này.
  await an.context().setExtraHTTPHeaders({ "CF-Connecting-IP": "192.0.2.1" });
  const sent: string[] = [];
  an.on("request", (r) => sent.push(r.postData() ?? ""));
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đọc tin ở máy mới bằng Face ID" }).click();
  await an.getByRole("button", { name: "Bật Face ID" }).click();
  await expect(an.getByText("Face ID đọc được tin ở máy mới.")).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await signOut(an); // xóa sạch khóa trên máy, giống một máy mới
  await an.getByRole("button", { name: "Đăng nhập bằng Face ID" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  expect(sent.some((body) => body.includes("wrappedKey"))).toBe(true);
  expect(sent.join()).not.toContain("prf");
});

test("đã có passkey mà bấm tạo mới: vào lại tài khoản cũ", async () => {
  await signOut(an);
  await an.getByRole("button", { name: "Tạo tài khoản mới" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("máy còn phiên nhưng mất khóa: mở bằng Face ID", async () => {
  await an.evaluate(() => new Promise((done) => { indexedDB.deleteDatabase("seelennah").onsuccess = done; }));
  await an.reload();
  await an.getByRole("button", { name: "Mở bằng Face ID" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("đổi mã khôi phục: Face ID không mở được bản sao nữa, tới khi bật lại", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Tạo mã khôi phục mới" }).click();
  anCode = await keepCode(an);
  await signOut(an);
  await an.getByRole("button", { name: "Đăng nhập bằng Face ID" }).click();
  await expect(an.getByRole("heading", { name: "Mở khóa tin nhắn" })).toBeVisible();
  await expect(an.getByRole("button", { name: "Mở bằng Face ID" })).toHaveCount(0);
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("xóa tài khoản", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Xóa tài khoản" }).click();
  await an.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(an.getByRole("button", { name: "Tạo tài khoản mới" })).toBeVisible();
  await expect(binh.getByRole("button", { name: "Mời người ấy" })).toBeVisible();
});
