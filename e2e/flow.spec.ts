import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Browser, type Page, type Response, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { selectable, swipeBack } from "./gestures";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

/** Face ID có nhận ra chủ máy không. Giả trong trang, vì passkey ảo quét sai vài lần là tự khóa hẳn. */
const faceId = (page: Page, ok: boolean) => page.evaluate((value) => sessionStorage.setItem("face-id", value), ok ? "ok" : "no");

/** Màn chào chỉ có hai nút; người đã có tài khoản chọn cách vào trong một bảng. */
const haveAccount = (page: Page, way: "Passkey" | "Mã khôi phục") =>
  page.getByRole("button", { name: "Tôi đã có tài khoản" }).click()
    .then(() => page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${way}`) }).click());

let phones = 0;

async function newPhone(browser: Browser, position: { latitude: number; longitude: number }) {
  const context = await browser.newContext({
    permissions: ["geolocation", "clipboard-read", "clipboard-write"],
    geolocation: position,
    // Mỗi máy một địa chỉ mạng, để không dùng chung hạn mức đăng nhập. Cloudflare thật luôn ghi đè header này.
    extraHTTPHeaders: { "CF-Connecting-IP": `192.0.2.${++phones}` },
  });
  await context.clock.install(); // đồng hồ vẫn chạy bình thường, nhưng tua nhanh được thay vì ngồi chờ thật
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.addInitScript(() => {
    const real = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async (options) => {
      const asked = JSON.parse(sessionStorage.getItem("asked") ?? "[]");
      sessionStorage.setItem("asked", JSON.stringify([...asked, options?.mediation ?? "bắt buộc"]));
      if (sessionStorage.getItem("face-id") === "no") throw new DOMException("", "NotAllowedError");
      return real(options);
    };
  });
  return page;
}

async function keepCode(page: Page): Promise<string> {
  await expect(page.locator(".code li")).toHaveCount(9);
  const groups = await page.locator(".code li").allTextContents();
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  return groups.join("-");
}

async function signUp(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill(name);
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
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

test("người mới tinh: không bao giờ bị mời quét QR hay cắm khóa USB", async () => {
  // Máy chưa có passkey mà bị hỏi passkey thì hệ điều hành chỉ còn cách mời quét QR.
  for (const page of [an, binh]) {
    const asked: string[] = await page.evaluate(() => JSON.parse(sessionStorage.getItem("asked") ?? "[]"));
    expect(asked).not.toContain("bắt buộc");
  }
});

test("ghép cặp, hai bên thấy cùng bốn hình", async ({ baseURL }) => {
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  // Người ấy chưa có app: gửi địa chỉ app, tuyệt đối không kèm mã mời.
  await an.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await an.getByRole("button", { name: "Gửi link cài app" }).click();
  await expect(an.getByRole("button", { name: "Đã sao chép link" })).toBeVisible();
  expect(await an.evaluate(() => navigator.clipboard.readText())).toBe(`Cài Seelennah để nhắn riêng với mình nhé 💛 ${baseURL}`);
  await an.getByRole("button", { name: "Tạo mã mời" }).click();
  await expect(an.getByRole("img", { name: "Mã QR mời ghép cặp" })).toBeVisible();
  await expect(an.getByText(/Còn (10:00|9:\d\d)/)).toBeVisible();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: /^Tôi được mời/ }).click();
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
  const ask = an.getByText("Bật thông báo để biết khi người ấy nhắn.");
  await expect(ask).toBeVisible();
  await expect(an.getByRole("button", { name: "Bật", exact: true })).toBeVisible();
  await an.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(ask).toHaveCount(0);
  await an.reload();
  await expect(an.getByRole("heading", { name: "Bình Bí Danh" })).toBeVisible();
  await an.waitForTimeout(500); // lời nhắc hiện sau một nhịp, nên chờ rồi mới kết luận là không có
  await expect(ask).toHaveCount(0);
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await expect(an.getByRole("button", { name: "Bật thông báo" })).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(binh.getByText("Bật thông báo để biết khi người ấy nhắn.")).toBeVisible();
});

test("đầu màn chat gọn, và liền màu với thanh trạng thái", async () => {
  await say(an, "tin đầu tiên");
  const header = an.locator(".chat__header");
  // Không có vùng an toàn (máy tính): hai vòng tròn 40, dòng tên 24, khe 3, đệm trên dưới 8. Thừa ra là header cồng kềnh.
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(76);
  const color = (selector: string) => an.locator(selector).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(await color(".chat__header")).toBe(await color(".top-edge"));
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

test("hủy đổi mã khôi phục giữa chừng: mở lại app vẫn vào được chat", async () => {
  await binh.getByRole("button", { name: "Cài đặt" }).click();
  await binh.getByRole("button", { name: "Tạo mã khôi phục mới" }).click();
  await expect(binh.getByText("Mã cũ hết hiệu lực ngay")).toBeVisible();
  await binh.route("**/api/recovery", (route) => route.fulfill({ status: 403, json: { error: "reauth" } }));
  await binh.evaluate(() => { navigator.credentials.get = () => Promise.reject(new DOMException("", "NotAllowedError")); });
  await binh.getByRole("button", { name: "Tạo mã mới" }).click();
  await expect(binh.getByRole("alert")).toContainText("Chưa xác nhận được");
  await binh.unroute("**/api/recovery");
  await binh.reload();
  await expect(binh.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("mất mạng: tin chờ, rồi tự gửi đúng thứ tự khi có lại", async () => {
  let cut = true;
  await an.routeWebSocket(/room\/ws/, (ws) => { if (cut) void ws.close({ code: 1011 }); else ws.connectToServer(); });
  await an.reload();
  await expect(an.getByText("Đang kết nối…")).toBeVisible();
  await expect(an.getByText("Đang mở tin nhắn…")).toBeVisible();
  await expect(an.getByRole("heading", { name: "Người ấy" })).toBeVisible();
  cut = false;
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible({ timeout: 20_000 });
  for (const n of [1, 2, 3]) await say(an, `sau khi có mạng ${n}`);
  await expect(binh.getByText("sau khi có mạng 3")).toBeVisible();
  await expect(binh.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
});

test("app bị tắt khi tin chưa gửi: mở lại thì tự gửi", async () => {
  let swallow = true;
  await an.routeWebSocket(/room\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((data) => { if (!(swallow && String(data).includes('"t":"msg"'))) server.send(data); });
  });
  await an.reload();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await say(an, "tin bị kẹt");
  await expect(an.getByText("Đang gửi…")).toBeVisible();
  await an.waitForTimeout(300);
  swallow = false;
  await an.reload();
  await expect(binh.getByText("tin bị kẹt")).toBeVisible();
  await expect(an.getByText("tin bị kẹt")).toHaveCount(1);
  await expect(binh.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
});

test("mở Cài đặt rồi quay lại: không mất tin đang soạn", async () => {
  await an.getByLabel("Tin nhắn mới").fill("đang viết dở");
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("đang viết dở");
  await an.getByLabel("Tin nhắn mới").fill("");
});

test("vuốt từ mép trái để về chat, từ Cài đặt và từ màn Học", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await swipeBack(an);
  await expect(an.getByLabel("Tin nhắn mới")).toBeVisible();
  await an.getByRole("button", { name: "Học", exact: true }).click();
  await expect(an.getByRole("heading", { name: /^Học / })).toBeVisible();
  await swipeBack(an);
  await expect(an.getByLabel("Tin nhắn mới")).toBeVisible();
});

test("nhấn giữ: tin nhắn thì copy được, phần còn lại của màn chat thì không", async () => {
  expect(await selectable(an, ".bubble p")).toBe(true);
  for (const selector of [".stage h1", ".messages__row time", ".messages__day"]) expect(await selectable(an, selector)).toBe(false);
});

test("khoảng cách, rồi tắt", async () => {
  for (const page of [an, binh]) {
    await page.getByRole("button", { name: "Bật khoảng cách" }).click();
    await expect(page.getByText("nhận được vị trí chính xác của bạn")).toBeVisible();
    await page.getByRole("button", { name: "Bật khoảng cách" }).click();
  }
  await expect(an.getByTestId("distance")).toContainText("2,2 km");
  // Cách nhau 2,2 km thì hai vòng tròn phải rời nhau.
  await expect.poll(async () => {
    const [left, right] = await Promise.all([0, 1].map((i) => an.locator(".stage .orb").nth(i).boundingBox()));
    return right!.x - (left!.x + left!.width);
  }).toBeGreaterThan(10);

  // Chưa nối được thì chưa biết, không được nói là người ấy chưa bật.
  let cut = true;
  await an.routeWebSocket(/room\/ws/, (ws) => { if (cut) void ws.close({ code: 1011 }); else ws.connectToServer(); });
  await an.reload();
  await expect(an.getByText("Đang tải…")).toBeVisible();
  await expect(an.getByText("Người ấy chưa bật")).toHaveCount(0);
  cut = false;
  await expect(an.getByTestId("distance")).toContainText("2,2 km", { timeout: 20_000 });
  await expect(binh.getByTestId("distance")).toContainText("2,2 km");

  await an.getByTestId("distance").click();
  const sheet = an.getByRole("dialog");
  await expect(sheet).toContainText("Bình Bí Danh gửi vị trí: vừa xong");
  await expect(sheet).toContainText("Bạn gửi vị trí: vừa xong");
  // Đứng yên: GPS không báo gì mới nhưng vẫn phải gửi được. Không đặt hạn chờ thì GPS im mãi, như máy thật.
  await an.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_, fail, options) => { if (options?.timeout) fail?.({ code: 3 } as GeolocationPositionError); };
  });
  await sheet.getByRole("button", { name: "Gửi vị trí của tôi ngay" }).click();
  await expect(sheet.getByText("Đã gửi ✓")).toBeVisible();
  await sheet.getByRole("button", { name: "Đóng" }).click();
  await expect(sheet).toHaveCount(0);

  // Một chạm là gửi lời nhớ, kèm khoảng cách.
  await an.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await an.getByRole("dialog").getByRole("button", { name: "Anh nhớ em quá" }).click();
  await expect(binh.getByText("Anh nhớ em quá 💗 Đang cách nhau 2,2 km")).toBeVisible();
  await expect(an.getByRole("button", { name: "Gửi lời nhớ" })).toBeDisabled(); // chặn bấm liền tay
  await an.clock.fastForward(3_000);
  await an.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await expect(binh.getByText("Anh nhớ em quá 💗 Đang cách nhau 2,2 km")).toHaveCount(2);
  // Mẹo chỉ hiện tới khi người dùng đã hiểu.
  await expect(an.getByText("Nhấn giữ 💗 để đổi câu")).toBeVisible();
  await an.getByRole("button", { name: "Đã hiểu" }).click();
  await expect(an.getByText("Nhấn giữ 💗 để đổi câu")).toHaveCount(0);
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
  await expect(an.getByText("Bạn đang chia sẻ")).toBeVisible();
});

test("đang đọc tin cũ mà có tin mới thì được báo", async () => {
  await binh.getByRole("button", { name: "Quay lại" }).click();
  await binh.locator(".messages").hover();
  await binh.mouse.wheel(0, -3000);
  await binh.waitForTimeout(300);
  const reading = binh.locator(".bubble").first();
  const top = (await reading.boundingBox())!.y;
  await say(an, "tin mới toanh");
  await expect(binh.getByRole("button", { name: "Tin mới ↓" })).toBeVisible();
  // Tin mới chèn ở đáy không đẩy chỗ đang đọc đi. Dung sai 1 px, không phải 0,5: app bù bằng scrollTop, mà trình duyệt làm tròn
  // scrollTop theo điểm ảnh còn bố cục thì lẻ (dòng cao 67,28 px...), nên lệch dưới nửa điểm ảnh là chuyện thường. Một lần
  // bù hỏng thì lệch cả chiều cao một tin (hàng chục px), vẫn bị bắt.
  expect(Math.abs((await reading.boundingBox())!.y - top)).toBeLessThanOrEqual(1);
  await binh.getByRole("button", { name: "Tin mới ↓" }).click();
  await expect(binh.getByText("tin mới toanh")).toBeInViewport();
  await expect(binh.getByRole("button", { name: "Tin mới ↓" })).toHaveCount(0);
  // Trình đọc màn hình biết ai nói.
  await expect(binh.locator(".bubble").last()).toContainText("An Bí Danh:");
});

test("đang đọc tin cũ, mở Cài đặt rồi quay lại: vẫn ở chỗ cũ, không bị kéo xuống đáy", async () => {
  const messages = binh.locator(".messages");
  // Chờ "Tin mới ↓" cuộn mượt xuống tới đáy, kẻo cú cuộn đó đè lên chỗ mình đặt.
  await expect.poll(() => messages.evaluate((el) => Math.abs(el.scrollTop))).toBeLessThan(2); // mốc ở đáy: 0 là đáy, cuộn lên thì âm
  // Lưng chừng, không phải đỉnh: gắn lại mà quên khôi phục thì cũng ra 0, test sẽ qua oan.
  const middle = await messages.evaluate((el) => (el.scrollTop = -Math.floor((el.scrollHeight - el.clientHeight) / 2)));
  expect(middle).toBeLessThan(-60);
  await binh.getByRole("button", { name: "Cài đặt" }).click();
  await binh.getByRole("button", { name: "Quay lại" }).click();
  expect(Math.abs((await messages.evaluate((el) => el.scrollTop)) - middle)).toBeLessThanOrEqual(2); // lệch nửa điểm ảnh khi làm tròn
  // Tin cuối không nảy lại như tin vừa tới.
  expect(await binh.locator(".bubble").last().evaluate((el) => el.getAnimations().length)).toBe(0);
  await messages.hover();
  await binh.mouse.wheel(0, 30000);
});

/** Nhấn giữ nút tym. */
async function hold(page: Page) {
  await page.getByRole("button", { name: "Gửi lời nhớ" }).hover();
  await page.mouse.down();
  await expect(page.getByRole("dialog", { name: "Đổi lời nhớ" })).toBeVisible();
  await page.mouse.up();
  await page.waitForTimeout(200); // nhả tay không được làm đóng bảng hay gửi tin
  await expect(page.getByRole("dialog", { name: "Đổi lời nhớ" })).toBeVisible();
}

test("nhấn giữ tym để đổi lời nhớ; mỗi người một câu, tự viết được", async () => {
  const before = await an.locator(".bubble").count();
  await hold(an);
  await an.getByRole("button", { name: "Tự viết" }).click();
  await an.getByLabel("Câu của bạn").fill("Nhớ em xỉu BIMATDAYNE");
  await an.getByRole("button", { name: "Lưu" }).click();
  await expect(an.locator(".bubble")).toHaveCount(before); // đổi câu thì không gửi

  await hold(binh);
  await binh.getByRole("button", { name: "Em nhớ anh quá" }).click();

  await an.getByLabel("Tin nhắn mới").focus();
  await an.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await expect(an.getByLabel("Tin nhắn mới")).toBeFocused(); // đang gõ mà bấm tym thì bàn phím không bị đóng
  await expect(binh.getByText("Nhớ em xỉu BIMATDAYNE 💗")).toBeVisible();
  await binh.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await expect(an.getByText("Em nhớ anh quá 💗")).toBeVisible();

  // Câu riêng tư: mở lại app vẫn nhớ, nhưng không nằm ở chỗ ai cũng đọc được trên máy.
  expect(await an.evaluate(() => JSON.stringify(localStorage))).not.toContain("xỉu");
  await an.reload();
  await expect(an.getByRole("button", { name: "Gửi lời nhớ" })).toBeEnabled({ timeout: 10_000 });
  await an.getByRole("button", { name: "Gửi lời nhớ" }).click();
  await expect(binh.getByText("Nhớ em xỉu BIMATDAYNE 💗")).toHaveCount(2);

  // Không biết nhấn giữ thì vào Cài đặt vẫn đổi được.
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đổi lời nhớ" }).click();
  await expect(an.getByRole("dialog", { name: "Đổi lời nhớ" })).toBeVisible();
  await an.getByRole("button", { name: "Đóng" }).click();
});

test("server giấu một tin: cảnh báo, và giải thích được", async () => {
  await an.routeWebSocket(/room\/ws/, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((data) => {
      const message = JSON.parse(String(data) === "pong" ? "{}" : String(data));
      if (message.t === "page") message.messages.splice(3, 1);
      ws.send(message.t ? JSON.stringify(message) : data);
    });
  });
  await an.reload();
  await expect(an.getByText("Có thể thiếu tin nhắn")).toBeVisible();
  await an.getByRole("button", { name: "Nghĩa là gì?" }).click();
  await expect(an.getByRole("dialog")).toContainText("số thứ tự");
  await an.getByRole("button", { name: "Đóng" }).click();
  await expect(an.getByText("Có thể thiếu tin nhắn")).toBeVisible();
  await an.routeWebSocket(/room\/ws/, (ws) => void ws.connectToServer());
  await an.reload();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await expect(an.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
});

const dictionary = new Map(deck.lessons.flatMap((lesson) => lesson.cards).map((card) => [card.word, card]));
/** Nút bỏ qua cú chạm thừa ngay sau khi đổi màn, nên tua đồng hồ rồi mới bấm. */
async function tap(page: Page, name: string | RegExp) {
  await page.clock.fastForward(350);
  await page.getByRole("button", { name, ...(typeof name === "string" && { exact: true }) }).click();
}
async function shot(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${process.env.SHOTS}/${name}-${colorScheme}.png` });
  }
}
const isQuiz = (page: Page) => page.getByText("Kiểm tra nhanh").isVisible();
const cardOf = async (page: Page) => {
  const word = await page.locator(".study__word").innerText();
  return (dictionary.get(word) ?? dictionary.get(word.replace(/^(der|die|das) /, "")))!; // "die Eltern" là cả từ
};
const bar = async (page: Page) => {
  const el = page.getByRole("progressbar");
  return Number(await el.getAttribute("aria-valuenow")) / Number(await el.getAttribute("aria-valuemax"));
};
/** Mở mặt sau của thẻ tự học, chọn đúng hết. */
async function reveal(page: Page) {
  const card = await cardOf(page);
  if (!card.article) return tap(page, "Lật thẻ");
  await tap(page, card.article);
  if (await page.getByText("Số nhiều là gì?").isVisible()) await tap(page, card.plural!);
}
/** Làm đúng một thẻ, dù là thẻ gì, rồi chờ sang thẻ sau. */
async function doCard(page: Page) {
  await expect(page.locator(".study__meaning")).toHaveCount(0); // thẻ trước đã bay đi
  const before = await bar(page);
  if (await isQuiz(page)) await tap(page, (await cardOf(page)).meaning);
  else {
    await reveal(page);
    await tap(page, /^Nhớ rồi/);
  }
  await page.clock.fastForward(1000); // khỏi chờ thẻ bay đi
  // Thẻ nào xong thanh cũng phải nhích lên.
  await expect.poll(() => bar(page)).toBeGreaterThan(before);
  await expect(page.locator(".study__answer--right, .study__yes")).toHaveCount(0);
}
async function finishLesson(page: Page) {
  await expect(page.locator(".study__word")).toBeVisible(); // màn học đổi sau một khung hình (chuyển màn), chờ nó rồi mới đếm thẻ
  for (let i = 0; i < 80 && (await page.locator(".study__word").isVisible()); i++) await doCard(page);
}

/** Ghi lại cao độ các tiếng app phát ra. */
const listen = (page: Page) => page.evaluate(() => {
  const heard: number[] = ((window as any).heard = []);
  const ramp = AudioParam.prototype.exponentialRampToValueAtTime;
  AudioParam.prototype.exponentialRampToValueAtTime = function (value, at) {
    if (value > 1) heard.push(value); // dưới 1 là độ to
    return ramp.call(this, value, at);
  };
});
const heard = (page: Page): Promise<number[]> => page.evaluate(() => (window as any).heard.splice(0));

test("học thẻ: tự học, kiểm tra, xong 10 từ thì app thôi nhắc", async () => {
  await an.getByRole("button", { name: "Học", exact: true }).click();
  await expect(an.getByText("Cùng Bình Bí Danh nhóm lửa nhé")).toBeVisible();
  await expect(an.getByRole("button", { name: "Học 10 từ hôm nay" })).toBeVisible();
  await shot(an, "1-home");
  expect(await an.locator(".page").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0); // không tràn ngang

  // Chưa lật thì chưa thấy nghĩa, chưa chấm được.
  await an.getByRole("button", { name: "Học 10 từ hôm nay" }).click();
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  await expect(an.getByText("xin chào", { exact: true })).toHaveCount(0);
  await expect(an.getByRole("button", { name: /nhớ/i })).toHaveCount(0);
  await shot(an, "2-front");
  expect(await bar(an)).toBe(0);
  await an.waitForTimeout(350);
  await an.locator(".study__card").click(); // chạm đâu trên thẻ cũng lật
  await expect(an.getByText("xin chào", { exact: true })).toBeVisible();
  await shot(an, "3-back");

  // Chưa nhớ cũng là xong một thẻ, nên thanh vẫn nhích. Lỡ tay thì hoàn tác.
  const length = async () => (await an.locator(".bar span").boundingBox())!.width;
  const short = await length();
  await tap(an, /^Chưa nhớ/);
  await expect(an.getByText("guten Morgen", { exact: false })).toBeVisible();
  expect(await bar(an)).toBeGreaterThan(0);
  await expect.poll(length).toBeGreaterThan(short + 5); // mắt phải thấy được
  await an.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  expect(await bar(an)).toBe(0);

  // Vuốt phải là nhớ rồi; vuốt hụt thì thẻ về chỗ cũ.
  await tap(an, "Lật thẻ");
  await an.waitForTimeout(450);
  await swipe(60);
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  await swipe(150);
  await expect(an.getByText("hallo", { exact: true })).toHaveCount(0);
  await expect(an.getByText("lát mình kiểm tra nha")).toBeVisible();
  await shot(an, "4-next");

  // Một lát sau thì bị kiểm tra. Trả lời sai thì thấy đáp án, và phải học lại.
  while (!(await isQuiz(an))) await doCard(an);
  await shot(an, "5-quiz");
  await listen(an);
  const asked = await cardOf(an);
  const choices = await an.getByRole("group", { name: "Nghĩa là gì?" }).getByRole("button").allInnerTexts();
  expect(choices).toHaveLength(4);
  const before = await bar(an);
  await tap(an, choices.find((choice) => choice !== asked.meaning)!);
  await expect(an.getByText("Nhớ lại nè")).toBeVisible();
  const wrong = await heard(an);
  await expect(an.getByText(asked.example)).toBeVisible();
  expect(await bar(an)).toBeGreaterThan(before);
  await shot(an, "6-quiz-wrong");
  await tap(an, "Tiếp");

  // Sai thì tiếng trầm xuống; đúng thì tiếng cao lên, khác hẳn nhau.
  while (!(await isQuiz(an))) await doCard(an);
  await heard(an);
  await doCard(an);
  const right = await heard(an);
  expect(wrong.length).toBeGreaterThan(0);
  expect(Math.min(...right)).toBeGreaterThan(Math.min(...wrong));

  // Thoát giữa chừng rồi vào lại: còn đúng số từ chưa xong.
  for (let i = 0; i < 5; i++) await doCard(an);
  await an.getByRole("button", { name: "Dừng học" }).click();
  const left = Number((await an.getByRole("button", { name: /^Học tiếp, còn/ }).innerText()).match(/\d+/)![0]);
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(10);
  await an.getByRole("button", { name: /^Học tiếp/ }).click();
  await finishLesson(an);

  await expect(an.getByText("Xong bài hôm nay")).toBeVisible();
  await expect(an.getByText("Còn chờ Bình Bí Danh nữa")).toBeVisible();
  await shot(an, "7-end");
  await an.getByRole("button", { name: "Xong", exact: true }).click();
  await expect(an.getByText("Bạn xong rồi, còn chờ Bình Bí Danh")).toBeVisible();
  await expect(an.getByRole("button", { name: /^(Học 10|Học tiếp|Cứu lửa)/ })).toHaveCount(0);
  await expect(an.getByRole("button", { name: "Học thêm" })).toBeVisible();
  await shot(an, "8-home-done");

  async function swipe(by: number) {
    const box = (await an.locator(".study__card").boundingBox())!;
    await an.mouse.move(box.x + 120, box.y + 90);
    await an.mouse.down();
    await an.mouse.move(box.x + 120 + by, box.y + 95, { steps: 6 });
    await an.mouse.up();
  }
});

test("lửa chung: chọc người kia, cả hai học xong thì lửa cháy ở cả hai máy", async () => {
  await an.getByRole("button", { name: "Chọc Bình Bí Danh" }).click();
  await expect(an.getByRole("button", { name: "Đã chọc ✓" })).toBeDisabled();
  await expect(binh.getByText("🔥 Giữ lửa với mình nha!")).toBeVisible();

  await binh.getByRole("button", { name: "Học", exact: true }).click();
  await expect(binh.getByText("An Bí Danh xong rồi, chờ bạn đó")).toBeVisible();
  await shot(binh, "9-partner-waits");
  await binh.getByRole("button", { name: "Học 10 từ hôm nay" }).click();
  await finishLesson(binh);
  await expect(binh.getByText("Hai bạn giữ được lửa rồi")).toBeVisible();
  await shot(binh, "10-end-both");
  await binh.getByRole("button", { name: "Xong", exact: true }).click();
  await binh.getByRole("button", { name: "Quay lại" }).click();
  await expect(binh.getByRole("button", { name: "Học, chuỗi 1 ngày" })).toBeVisible();

  // An đang xem màn học thì thấy lửa cháy ngay.
  await expect(an.getByText("Xong hôm nay rồi, mai gặp nhé")).toBeVisible();
  await expect(an.getByText("Chuỗi 1 ngày")).toBeVisible();
  await expect(an.getByRole("button", { name: /Chọc/ })).toHaveCount(0);
  await shot(an, "11-home-both");
});

test("học thêm: chọn sai mạo từ thì học lại, đang học vẫn thấy tin mới", async () => {
  await an.getByRole("button", { name: /Gia đình/ }).click();
  await expect(an.getByText("Familie", { exact: true })).toBeVisible();
  await shot(an, "12-article");
  await tap(an, "der");
  await expect(an.getByText("Chưa đúng, là die Familie")).toBeVisible();
  await expect(an.getByRole("button", { name: /nhớ/i })).toHaveCount(0);
  await shot(an, "13-article-wrong");
  await tap(an, "Học lại");

  // Gặp lại thì đố thêm số nhiều.
  while (!(await an.getByText("Familie", { exact: true }).isVisible())) await doCard(an);
  await tap(an, "die");
  await expect(an.getByText("Số nhiều là gì?")).toBeVisible();
  await shot(an, "14-plural");
  await tap(an, "Familien");
  await expect(an.getByText("Đúng rồi ✓")).toBeVisible();
  await expect(an.getByText("die Familien", { exact: true })).toBeVisible();
  await shot(an, "15-plural-back");

  // Vừa mọi cỡ iPhone, nút đủ to: mặt sau của thẻ, rồi thẻ kiểm tra.
  await fits();
  await tap(an, /^Nhớ rồi/);
  while (!(await isQuiz(an))) await doCard(an);
  await fits();

  // Đang học mà có tin thì phải thấy, vì app đang mở nên không có thông báo.
  await say(binh, "em đang học à");
  await expect(an.getByRole("button", { name: "1 tin mới, về chat" })).toBeVisible();
  await shot(an, "16-news");
  await an.getByRole("button", { name: "1 tin mới, về chat" }).click();
  await expect(an.getByText("em đang học à")).toBeVisible();
  await shot(an, "17-chat");

  // Mở lại app vẫn còn, và trên máy không nằm ở dạng đọc được.
  await an.reload();
  await an.getByRole("button", { name: "Học, chuỗi 1 ngày" }).click();
  await expect(an.getByRole("button", { name: /Gia đình/ })).toContainText(/\d+ trên 1\d\d từ/);
  const saved = await an.evaluate(() => new Promise<object>((done) => {
    const open = indexedDB.open("seelennah");
    open.onsuccess = () => { const get = open.result.transaction("vault").objectStore("vault").get("study"); get.onsuccess = () => done(Object.keys(get.result)); };
  }));
  expect(saved).toEqual(["iv", "data"]);

  // Qua ngày mới mà app vẫn mở: lại có bài, chuỗi hôm qua vẫn còn.
  await expect(an.getByRole("button", { name: /^Học 10 từ/ })).toHaveCount(0);
  const now = await an.evaluate(() => Date.now());
  await an.clock.setSystemTime(now + 86_400_000);
  await an.clock.fastForward(31_000);
  await expect(an.getByRole("button", { name: /^(Học 10 từ|Cứu lửa)/ })).toBeVisible();
  await expect(an.getByText("Chuỗi 1 ngày")).toBeVisible();
  await an.clock.setSystemTime(now);
  await an.clock.fastForward(31_000);

  // Tắt âm thanh thì nhớ luôn.
  await an.getByRole("button", { name: "Tắt âm thanh" }).click();
  await an.reload();
  await an.getByRole("button", { name: /^Học,/ }).click();
  await listen(an);
  await an.getByRole("button", { name: /Nhà ở/ }).click();
  await reveal(an);
  expect(await heard(an)).toEqual([]);
  await an.getByRole("button", { name: "Dừng học" }).click();
  await an.getByRole("button", { name: "Bật âm thanh" }).click();
  expect((await heard(an)).length).toBeGreaterThan(0);
  await an.getByRole("button", { name: "Quay lại" }).click();

  async function fits() {
    const size = an.viewportSize()!;
    await an.waitForTimeout(500);
    for (const width of [375, 440]) {
      await an.setViewportSize({ width, height: 667 });
      expect(await an.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      for (const button of await an.getByRole("button").all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    await an.setViewportSize(size);
  }
});

test("nghe giọng thu sẵn; server không biết nghe từ nào", async () => {
  await an.reload(); // bỏ gói đã tải, để đếm lại từ đầu
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  const asked: string[] = [];
  an.on("request", (r) => { if (!r.url().startsWith("blob:")) asked.push(r.url()); });
  const packed = an.waitForResponse(/\.bin$/);
  await an.getByRole("button", { name: /^Học/ }).click();
  expect((await packed).ok()).toBe(true);
  await (await packed).finished();
  await an.getByRole("button", { name: /Mua đồ/ }).click();
  await an.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    (window as any).played = [];
    HTMLMediaElement.prototype.play = function () {
      const done = play.call(this);
      done.then(() => (window as any).played.push([this.src.slice(0, 5), this.duration]), (e) => (window as any).played.push(String(e)));
      return done;
    };
  });
  asked.length = 0;
  await an.clock.fastForward(350);
  const played = () => an.evaluate(() => (window as any).played);
  await an.getByRole("button", { name: "Nghe từ" }).click();
  await expect.poll(played).toHaveLength(1); // bấm tiếp quá sớm là ngắt tiếng đang phát
  await an.getByRole("button", { name: /^(die|Lật thẻ)$/ }).click();
  await an.clock.fastForward(350);
  await an.getByRole("button", { name: "Nghe câu" }).click();
  await expect.poll(played).toEqual([["blob:", expect.any(Number)], ["blob:", expect.any(Number)]]);
  // Trình duyệt tự lấy icon app cho bảng điều khiển nhạc; lần nào cũng như nhau nên không lộ từ nào.
  expect(asked.filter((url) => !url.endsWith("/icons/icon-192.png"))).toEqual([]);
  if (process.env.SHOTS) await an.screenshot({ path: `${process.env.SHOTS}/audio.png` });
  await an.getByRole("button", { name: "Dừng học" }).click();
  await an.getByRole("button", { name: "Quay lại" }).click();
});

test("đổi tên gọi: người kia thấy ngay", async () => {
  await binh.getByRole("button", { name: "Cài đặt" }).click();
  await binh.getByRole("button", { name: "Đổi tên gọi" }).click();
  await expect(binh.getByRole("heading", { name: "Đổi tên gọi", level: 1 })).toBeVisible();
  await binh.getByLabel("Tên gọi").fill("Bình Mới Bí Danh");
  await binh.getByRole("button", { name: "Lưu" }).click();
  await expect(binh.getByRole("heading", { name: "Bình Mới Bí Danh" })).toBeVisible();
  await binh.getByRole("button", { name: "Quay lại" }).click();
  await expect(an.getByRole("heading", { name: "Bình Mới Bí Danh" })).toBeVisible();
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
  await haveAccount(an, "Mã khôi phục");
  await an.getByLabel("Mã khôi phục").fill("SAI-MA");
  await an.getByRole("button", { name: "Khôi phục" }).click();
  await expect(an.getByRole("alert")).toContainText("chưa đúng");
  await an.getByLabel("Mã khôi phục").fill(anCode.toLowerCase());
  await an.getByRole("button", { name: "Khôi phục" }).click();
  await an.getByRole("button", { name: "Tạo passkey" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await say(an, "từ máy mới");
  await binh.reload();
  await expect(binh.getByText("từ máy mới")).toBeVisible();
  await expect(binh.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
  await expect(old.getByRole("button", { name: "Tôi đã có tài khoản" })).toBeVisible();
  await expect(old.getByText("Bạn đã bị đăng xuất")).toBeVisible();
});

test("đổi mã ở máy khác: máy cũ phải nhập mã mới, không ghi đè bản sao", async ({ browser }) => {
  const other = await newPhone(browser, { latitude: 21.0285, longitude: 105.8542 });
  await other.goto("/");
  await haveAccount(other, "Mã khôi phục");
  await other.getByLabel("Mã khôi phục").fill(anCode);
  await other.getByRole("button", { name: "Khôi phục" }).click();
  await other.getByRole("button", { name: "Để sau" }).click();
  await other.getByRole("button", { name: "Cài đặt" }).click();
  await other.getByRole("button", { name: "Tạo mã khôi phục mới" }).click();
  await other.getByRole("button", { name: "Tạo mã mới" }).click();
  const oldCode = anCode;
  anCode = await keepCode(other);
  expect(anCode).not.toBe(oldCode);

  await haveAccount(an, "Passkey");
  await an.getByLabel("Mã khôi phục").fill(oldCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByRole("alert")).toContainText("không thuộc tài khoản");
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await other.context().close();
});

test("đặt lại passkey bằng mã khôi phục", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đặt lại passkey" }).click();
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Tiếp tục" }).click();
  await an.getByRole("button", { name: "Tạo passkey" }).click();
  await expect(an.getByRole("button", { name: "Đặt lại passkey" })).toBeVisible();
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
  // Ghép mới thì mất đường quay lại, nên phải hỏi trước.
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  await expect(an.getByText("không khôi phục được cặp cũ")).toBeVisible();
  await an.getByRole("button", { name: "Không", exact: true }).click();
  // Không ai phải tải lại trang: app tự hỏi lại server mỗi 10 giây.
  await binh.clock.fastForward(10_000);
  await binh.getByRole("button", { name: "Người ấy muốn quay lại. Đồng ý" }).click();
  await expect(binh.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await an.clock.fastForward(10_000);
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("đăng xuất, đăng nhập lại cần mã", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đăng xuất" }).click();
  await an.getByRole("button", { name: "Đăng xuất" }).click();
  await haveAccount(an, "Passkey");
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("button", { name: "Tôi đã có tài khoản" })).toBeVisible();
}

test("bật passkey cho máy mới: đọc lại tin cũ không cần mã, PRF không rời máy", async () => {
  // Riêng máy này đăng nhập quá 20 lần một phút, nên đổi sang mạng khác.
  await an.context().setExtraHTTPHeaders({ "CF-Connecting-IP": "192.0.2.99" });
  const sent: string[] = [];
  an.on("request", (r) => sent.push(r.postData() ?? ""));
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đọc tin ở máy mới bằng passkey" }).click();
  await an.getByRole("button", { name: "Bật", exact: true }).click();
  await expect(an.getByText("Passkey đọc được tin ở máy mới.")).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await signOut(an); // xóa sạch khóa trên máy, giống một máy mới
  await haveAccount(an, "Passkey");
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  expect(sent.some((body) => body.includes("wrappedKey"))).toBe(true);
  expect(sent.join()).not.toContain("prf");
});

test("đã có passkey mà bấm tạo mới: vào lại tài khoản cũ", async () => {
  // Đăng xuất làm hai lần tải lại chạy cùng lúc: phòng chat bị server đóng, và nút Đăng xuất sau khi xóa khóa.
  // Lần của phòng chat đọc khóa lúc chưa xóa. Cho nó về sau cùng: màn chào vẫn phải theo lần mới hơn,
  // không thì hiện "bị đăng xuất" và hai nút đổi chỗ ngay dưới ngón tay.
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
  let stale = false;
  await an.route("**/api/auth/logout", async (route) => {
    stale = true;
    const response = await route.fetch();
    await wait(300); // phòng đã bị đóng, khóa thì chưa xóa
    await route.fulfill({ response });
  });
  await an.route("**/api/me", async (route) => {
    if (stale) { stale = false; await wait(900); } // lần của phòng chat về sau cùng
    await route.continue();
  });
  let left = 2;
  let bothBack!: () => void;
  const back = new Promise<void>((done) => { bothBack = done; });
  const count = (r: Response) => { if (r.url().endsWith("/api/me") && r.status() === 401 && --left === 0) bothBack(); };
  an.on("response", count);
  await signOut(an);
  await back;
  an.off("response", count);
  await an.unrouteAll();
  await an.waitForTimeout(300); // cho React vẽ xong kết quả về muộn
  await expect(an.getByText("Bạn đã bị đăng xuất")).toHaveCount(0); // tự đăng xuất thì không hù dọa
  await an.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("máy còn phiên nhưng mất khóa: mở bằng passkey", async () => {
  await an.evaluate(() => new Promise((done) => { indexedDB.deleteDatabase("seelennah").onsuccess = done; }));
  await an.reload();
  await an.getByRole("button", { name: "Mở bằng passkey" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

test("đổi mã khôi phục: passkey không mở được bản sao nữa, tới khi bật lại", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Tạo mã khôi phục mới" }).click();
  await an.getByRole("button", { name: "Tạo mã mới" }).click();
  anCode = await keepCode(an);
  await signOut(an);
  await haveAccount(an, "Passkey");
  await expect(an.getByRole("heading", { name: "Mở khóa tin nhắn" })).toBeVisible();
  await expect(an.getByRole("button", { name: "Mở bằng passkey" })).toHaveCount(0);
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
});

/** Giả việc rời app rồi quay lại. */
const leave = (page: Page) => page.evaluate(() => {
  for (const state of ["hidden", "visible"]) {
    Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }
});
const locked = (page: Page) => page.getByRole("dialog", { name: "Seelennah đang khóa" });

test("chuyển app khác rồi quay lại: không hỏi Face ID, còn nguyên tin đang soạn", async () => {
  await faceId(an, false);
  await an.getByLabel("Tin nhắn mới").fill("đang soạn dở");
  await leave(an);
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await expect(locked(an)).toHaveCount(0);
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("đang soạn dở");
  await say(an, "vừa quay lại");
  await expect(binh.getByText("vừa quay lại")).toBeVisible();
});

test("tắt app mở lại: phải Face ID, không lách được", async () => {
  await faceId(an, false);
  await an.reload();
  await expect(locked(an)).toBeVisible();
  await an.getByRole("button", { name: "Mở bằng Face ID" }).click();
  await expect(locked(an).getByRole("alert")).toBeVisible();
  for (const _ of [1, 2, 3]) await an.keyboard.press("Escape");
  await leave(an);
  await expect(locked(an)).toBeVisible();
  await expect(an.getByText("vừa quay lại")).not.toBeVisible();

  await expect(an.getByRole("button", { name: "Mở bằng Face ID" })).toBeEnabled();
  await faceId(an, true);
  await an.getByRole("button", { name: "Mở bằng Face ID" }).click();
  await expect(locked(an)).toHaveCount(0);
  await expect(an.getByText("vừa quay lại")).toBeVisible();
});

test("màn khóa mở được bằng mã khôi phục", async () => {
  await faceId(an, false);
  await an.reload();
  await locked(an).getByRole("button", { name: "Dùng mã khôi phục" }).click();
  await an.getByLabel("Mã khôi phục").fill(anCode.split("-").reverse().join("-"));
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByRole("alert")).toContainText("chưa đúng");
  await an.getByLabel("Mã khôi phục").fill(anCode);
  await an.getByRole("button", { name: "Mở khóa" }).click();
  await expect(an.getByText("vừa quay lại")).toBeVisible();
  await faceId(an, true);
});

test("xóa tài khoản", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Xóa tài khoản" }).click();
  await an.getByRole("button", { name: "Xóa vĩnh viễn" }).click();
  await expect(an.getByRole("button", { name: "Tôi đã có tài khoản" })).toBeVisible();
  await expect(binh.getByRole("button", { name: /^Tôi mời/ })).toBeVisible();
  await haveAccount(an, "Passkey");
  const gone = an.getByRole("dialog", { name: "Passkey này không còn tài khoản" });
  await expect(gone).toBeVisible();
  // Dòng về mã QR chỉ hợp với "chưa có passkey" (hay bị nhờ quét hộ), không hợp khi passkey có mà tài khoản đã xóa.
  await expect(gone).not.toContainText("Thấy mã QR thì đừng nhờ ai quét.");
});
