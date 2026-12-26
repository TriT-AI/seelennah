import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Page, type Response, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { cloze } from "../src/study/exercise";
import { selectable, swipeBack } from "./gestures";
import { faceId, haveAccount, keepCode, more, newPhone, openApp, tab } from "./phone";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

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

/** Chọn đòn rồi giữ nút `ms` mili giây. */
async function throwPrank(page: Page, name: string, ms: number) {
  await page.getByRole("button", { name, exact: true }).click();
  const box = (await page.getByRole("button", { name: "Giữ để nạp lực" }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

/** Chùi khắp màn cho tới khi sạch. */
async function wipe(page: Page) {
  const box = (await page.getByTestId("prank-stage").boundingBox())!;
  for (let round = 0; round < 8 && await page.getByTestId("stain").count(); round++) {
    await page.mouse.move(box.x + 8, box.y + 8);
    await page.mouse.down();
    for (let y = box.y + 8; y < box.y + box.height; y += 40) {
      await page.mouse.move(box.x + box.width - 8, y, { steps: 10 });
      await page.mouse.move(box.x + 8, y + 20, { steps: 10 });
    }
    await page.mouse.up();
  }
  await expect(page.getByTestId("stain")).toHaveCount(0);
}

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
  await an.getByRole("button", { name: "Người ấy chưa có app? Gửi link" }).click();
  await expect(an.getByRole("button", { name: "Đã sao chép link" })).toBeVisible();
  expect(await an.evaluate(() => navigator.clipboard.readText())).toBe(`Cài Seelennah để nhắn riêng với mình nhé 💛 ${baseURL}`);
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
  // Đang gõ thì màn hình chỉ còn một nửa: lời nhắc nhường chỗ cho tin nhắn, gõ xong thì hiện lại.
  const size = an.viewportSize()!;
  await an.getByLabel("Tin nhắn mới").focus();
  await an.setViewportSize({ width: size.width, height: size.height - 340 });
  await expect(ask).toBeHidden();
  await an.setViewportSize(size);
  await expect(ask).toBeVisible();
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
  // Không có vùng an toàn (máy tính): một hàng, hai dòng chữ 58, đệm trên dưới 8. Thừa ra là header cồng kềnh.
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(68);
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
  await expect(an.getByText("Đang nối…")).toBeVisible();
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

test("quậy màn hình: dọn sạch thì được trả đũa; đang gõ thì không bị cắt ngang; tắt thì chỉ còn tin nhắn", async () => {
  await more(an, "Quậy máy");
  await throwPrank(an, "Mèo", 1_300);
  const onBinh = binh.getByRole("dialog", { name: "An Bí Danh quậy máy bạn" });
  await expect(onBinh.getByText("Chùi sạch dấu chân mèo")).toBeVisible();
  await expect(binh.getByTestId("stain")).toHaveCount(9);
  await binh.waitForTimeout(1_500);
  await shot(binh, "prank-1-cat");
  await wipe(binh);
  await shot(binh, "prank-2-revenge");

  // Trả đũa khi An đang gõ: chờ An gõ xong mới bày.
  await an.getByLabel("Tin nhắn mới").fill("đang gõ");
  await onBinh.getByRole("button", { name: "Chan đê!" }).click();
  await shot(binh, "prank-3-sheet");
  await throwPrank(binh, "Cà chua", 100);
  await expect(an.getByText("Chan đê! Ném cà chua")).toBeVisible();
  const onAn = an.getByRole("dialog", { name: "Bình Bí Danh quậy máy bạn" });
  await expect(onAn).toHaveCount(0);
  await an.getByLabel("Tin nhắn mới").fill("");
  await expect(onAn).toBeVisible();
  await expect(an.getByTestId("stain")).toHaveCount(4); // mức 1 là 2, trả đũa gấp đôi
  await an.waitForTimeout(800);
  await shot(an, "prank-4-tomato");
  await onAn.getByRole("button", { name: "Bỏ qua" }).click();
  await an.reload(); // đã bày một lần thì không bày lại
  await expect(an.getByText("Chan đê! Ném cà chua")).toBeVisible();
  await an.waitForTimeout(500);
  await expect(onAn).toHaveCount(0);

  // Người nhận tắt: tin vẫn tới, không có gì tự bày ra, nhưng vẫn mở xem được.
  await more(binh, "Quậy máy");
  await binh.getByRole("switch", { name: "Cho An Bí Danh quậy máy này", checked: true }).click();
  await expect(binh.getByText("An Bí Danh không biết bạn đã tắt.")).toBeVisible();
  await binh.getByRole("button", { name: "Đóng" }).click();
  await more(an, "Quậy máy");
  await throwPrank(an, "Muỗi", 100);
  await expect(binh.getByText("Thả muỗi")).toBeVisible();
  await binh.waitForTimeout(500);
  await expect(onBinh).toHaveCount(0);
  await binh.getByRole("button", { name: "Bày ra xem" }).last().click();
  await expect(binh.getByTestId("stain")).toHaveCount(2);
  await binh.waitForTimeout(400);
  await shot(binh, "prank-5-mosquito");
  for (let i = 0; i < 60 && await binh.getByTestId("stain").count(); i++) {
    const spot = await binh.getByTestId("stain").first().boundingBox();
    if (spot) await binh.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await binh.waitForTimeout(60);
  }
  await onBinh.getByRole("button", { name: "Thôi, hòa nhé" }).click();
  await more(binh, "Quậy máy");
  await binh.getByRole("switch", { name: "Cho An Bí Danh quậy máy này", checked: false }).click();
  await binh.getByRole("button", { name: "Đóng" }).click();
});

test("mở Cài đặt rồi quay lại: không mất tin đang soạn", async () => {
  await an.getByLabel("Tin nhắn mới").fill("đang viết dở");
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("đang viết dở");
  await an.getByLabel("Tin nhắn mới").fill("");
});

test("vuốt từ mép trái để về chat từ Cài đặt; màn Học là một tab nên về bằng thanh tab", async () => {
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await swipeBack(an);
  await expect(an.getByLabel("Tin nhắn mới")).toBeVisible();
  await openApp(an, "Học tiếng Đức");
  await expect(an.getByRole("heading", { name: /^Học / })).toBeVisible();
  await expect(an.getByRole("button", { name: "Quay lại" })).toHaveCount(0);
  await tab(an, "Chat").click();
  await expect(an.getByLabel("Tin nhắn mới")).toBeVisible();
});

test("tin nhắn chép được qua bảng của app; không chữ nào trên màn chat bị bôi đen khi nhấn giữ", async () => {
  const text = await an.locator(".bubble p").last().textContent();
  await an.locator(".bubble p").last().click({ button: "right" });
  await an.getByRole("dialog", { name: "Tin nhắn" }).getByRole("button", { name: "Sao chép" }).click();
  expect(await an.evaluate(() => navigator.clipboard.readText())).toBe(text);
  for (const selector of [".bubble p", ".stage h1", ".messages__row time", ".messages__day"]) expect(await selectable(an, selector)).toBe(false);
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

  // Lần đầu thì chọn câu. Lời nhớ kèm khoảng cách, và nằm lại máy 4 giây để còn rút lại được.
  const line = "Anh nhớ em quá 💗 Đang cách nhau 2,2 km";
  await more(an, "Lời nhớ");
  await an.getByRole("dialog", { name: "Lời nhớ" }).getByRole("button", { name: "Anh nhớ em quá" }).click();
  await expect(an.getByText("Sắp gửi “Anh nhớ em quá 💗")).toBeVisible();
  await expect((await more(an)).getByRole("button", { name: /^Lời nhớ/ })).toBeDisabled(); // đang chờ thì không bấm chồng
  await an.getByRole("button", { name: "Đóng" }).click();
  await an.clock.fastForward(4_000);
  await expect(binh.getByText(line)).toBeVisible();
  await expect(an.getByRole("button", { name: "Hoàn tác" })).toHaveCount(0);

  // Hoàn tác: người ấy không nhận gì, máy mình cũng không còn dấu.
  await more(an, "Lời nhớ");
  await an.getByRole("button", { name: "Hoàn tác" }).click();
  await an.clock.fastForward(10_000);
  await say(an, "sau khi hoàn tác");
  await expect(binh.getByText("sau khi hoàn tác")).toBeVisible();
  for (const page of [an, binh]) await expect(page.getByText(line)).toHaveCount(1);

  // Gửi tin khác ngay sau đó thì lời nhớ tới trước, không phải chờ.
  await more(an, "Lời nhớ");
  await say(an, "ngay sau lời nhớ");
  await expect(binh.getByText("ngay sau lời nhớ")).toBeVisible();
  await expect(binh.locator(".bubble").nth(-2)).toContainText(line);

  // Bấm rồi cất máy luôn: tin vẫn tới ngay, không chờ lần mở app sau.
  await more(an, "Lời nhớ");
  await an.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(binh.getByText(line)).toHaveCount(3);
  await an.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(an.getByLabel("Tin nhắn mới")).toBeVisible();
  await expect(binh.getByText(line).last()).toBeInViewport();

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

test("đổi lời nhớ ở bảng +; mỗi người một câu, tự viết được", async () => {
  const before = await an.locator(".bubble").count();
  await more(an, "Đổi lời nhớ");
  await an.getByRole("dialog", { name: "Đổi lời nhớ" }).getByRole("button", { name: "Tự viết" }).click();
  await an.getByLabel("Câu của bạn").fill("Nhớ em xỉu BIMATDAYNE");
  await an.getByRole("button", { name: "Lưu" }).click();
  await expect(an.getByLabel("Tin nhắn mới")).toBeVisible();
  await expect(an.getByText("Sắp gửi")).toHaveCount(0); // đổi câu thì không gửi
  await expect(an.locator(".bubble")).toHaveCount(before);

  // Máy chưa chọn câu nào: không có gì để đổi, bấm Lời nhớ thì được hỏi chứ không gửi câu tùy tiện.
  await expect((await more(binh)).getByRole("button", { name: "Đổi lời nhớ" })).toHaveCount(0);
  await binh.getByRole("dialog").getByRole("button", { name: "Lời nhớ" }).click();
  await binh.getByRole("dialog", { name: "Lời nhớ" }).getByRole("button", { name: "Em nhớ anh quá" }).click();
  await binh.clock.fastForward(4_000);
  await expect(an.getByText("Em nhớ anh quá 💗")).toBeVisible();

  // Bảng cho biết trước câu sẽ gửi. Chữ đang soạn không mất.
  await an.getByLabel("Tin nhắn mới").fill("đang viết dở");
  await expect((await more(an)).getByRole("button", { name: /^Lời nhớ/ })).toContainText("Nhớ em xỉu BIMATDAYNE");
  await an.getByRole("dialog").getByRole("button", { name: /^Lời nhớ/ }).click();
  await expect(an.getByLabel("Tin nhắn mới")).toHaveValue("đang viết dở");
  await an.getByLabel("Tin nhắn mới").fill("");
  await an.clock.fastForward(4_000);
  await expect(binh.getByText("Nhớ em xỉu BIMATDAYNE 💗")).toBeVisible();

  // Câu riêng tư: mở lại app vẫn nhớ, nhưng không nằm ở chỗ ai cũng đọc được trên máy.
  expect(await an.evaluate(() => JSON.stringify(localStorage))).not.toContain("xỉu");
  await an.reload();
  await expect(an.getByRole("button", { name: "Thêm", exact: true })).toBeEnabled({ timeout: 10_000 });
  await more(an, "Lời nhớ");
  await tab(an, "Học").click(); // sang tab khác thì không còn thấy nút Hoàn tác: gửi luôn
  await expect(binh.getByText("Nhớ em xỉu BIMATDAYNE 💗")).toHaveCount(2);
  await tab(an, "Chat").click();

  // Trong Cài đặt cũng đổi được.
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đổi lời nhớ" }).click();
  await expect(an.getByRole("dialog", { name: "Đổi lời nhớ" })).toBeVisible();
  await an.getByRole("button", { name: "Đóng" }).click();
});

test("nút ở chỗ quen: đầu màn chỉ có Cài đặt, ô nhập không nhảy khi gõ, chạm tên không bật khoảng cách", async () => {
  await expect(an.locator(".chat__header").getByRole("button")).toHaveCount(2); // nhãn khoảng cách và Cài đặt
  const box = an.getByLabel("Tin nhắn mới");
  const empty = (await box.boundingBox())!;
  await box.fill("a");
  const typing = (await box.boundingBox())!;
  expect([typing.x, typing.width]).toEqual([empty.x, empty.width]);
  await expect(an.locator(".composer").getByRole("button")).toHaveCount(3); // Thêm, Chọn sticker, Gửi
  await box.fill("");
  await an.locator(".stage h1").click();
  await an.locator(".stage .orbs").click();
  await an.waitForTimeout(300);
  await expect(box).toBeVisible();
  await expect(an.getByRole("dialog")).toHaveCount(0);

  await say(an, "🥰");
  await expect(binh.locator(".bubble--emoji img")).toHaveAttribute("alt", "🥰");
  await say(an, "🍕🍕");
  await expect(binh.locator(".bubble--emoji").last()).toContainText("🍕🍕"); // không có trong bộ sticker: emoji to
  await shot(an, "chat-1-emoji");
  await more(an);
  await an.waitForTimeout(500);
  await shot(an, "chat-2-them");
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
  await expect(an.getByRole("dialog")).toContainText("tin bị thiếu");
  await an.getByRole("button", { name: "Đóng" }).click();
  await expect(an.getByText("Có thể thiếu tin nhắn")).toBeVisible();
  await an.routeWebSocket(/room\/ws/, (ws) => void ws.connectToServer());
  await an.reload();
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  await expect(an.getByText("Có thể thiếu tin nhắn")).toHaveCount(0);
});

const cardsAll = deck.lessons.flatMap((lesson) => lesson.cards);
const dictionary = new Map(cardsAll.map((card) => [card.word, card]));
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
const isMeet = (page: Page) => page.getByText("Từ mới ✨").isVisible();
const articles = (page: Page) => page.getByRole("group", { name: "Mạo từ nào?" });
const meanings = (page: Page) => page.getByRole("group", { name: "Nghĩa là gì?" });
/** Mở mặt sau của thẻ lật, chọn đúng hết. */
async function reveal(page: Page) {
  const card = await cardOf(page);
  if (!card.article) return tap(page, "Lật thẻ");
  await tap(page, card.article);
  if (await page.getByText("Số nhiều là gì?").isVisible()) await tap(page, card.plural!);
}
/** Thẻ trước đã bay đi, thẻ sau đã hiện. */
const settled = (page: Page) => expect(page.locator(".study__answer--right, .study__yes, .study__wrong")).toHaveCount(0);
/** Làm đúng một thẻ, dù là dạng gì, rồi chờ sang thẻ sau. Riêng bài nghe thì có thể trượt: từ bị giấu. */
async function doCard(page: Page) {
  await settled(page);
  const before = await bar(page);
  if (await isMeet(page)) await tap(page, "Tiếp");
  else if (await page.getByLabel("Câu trả lời").isVisible()) {
    const meaning = await page.locator(".study__prompt").innerText();
    const first = (await page.locator(".study__card .hint").innerText()).match(/“(.)”/)![1];
    const card = cardsAll.find((c) => c.meaning === meaning && c.word.startsWith(first!))!;
    await page.getByLabel("Câu trả lời").fill(card.article ? `${card.article} ${card.word}` : card.word);
    await tap(page, "Kiểm tra");
  } else if (await page.locator(".study__gap").isVisible()) {
    const hint = await page.locator(".study__card .hint").innerText();
    const card = cardsAll.find((c) => c.exampleMeaning === hint && cloze(c))!;
    await tap(page, cloze(card)!.answer);
  } else if (await isQuiz(page)) {
    if (!(await page.locator(".study__word").isVisible())) { // bài nghe
      await page.clock.fastForward(350);
      await meanings(page).getByRole("button").first().click();
      if (await page.getByText("Nhớ lại nè").isVisible()) await tap(page, "Tiếp");
    } else {
      if (await articles(page).isVisible()) await tap(page, (await cardOf(page)).article!);
      await tap(page, (await cardOf(page)).meaning);
    }
  } else {
    await reveal(page);
    await tap(page, /^Nhớ rồi/);
  }
  await page.clock.fastForward(1000); // khỏi chờ thẻ bay đi
  // Thẻ nào xong thanh cũng phải nhích lên.
  await expect.poll(() => bar(page)).toBeGreaterThan(before);
  await settled(page);
}
async function finishLesson(page: Page) {
  await expect(page.locator(".study__card")).toBeVisible(); // màn học đổi sau một khung hình (chuyển màn), chờ nó rồi mới đếm thẻ
  for (let i = 0; i < 100 && (await page.locator(".study__card").isVisible()); i++) await doCard(page);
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

test("học thẻ: từ mới xem trước, rồi kiểm tra; xong 10 từ thì app thôi nhắc", async () => {
  await openApp(an, "Học tiếng Đức");
  await expect(an.getByText("Cùng Bình Bí Danh nhóm lửa nhé")).toBeVisible();
  await expect(an.getByRole("button", { name: "Học 10 từ hôm nay" })).toBeVisible();
  await expect(an.getByRole("button", { name: /Begrüßung/ })).toContainText("Đang học · 0/116");
  await shot(an, "1-home");
  expect(await an.locator(".page").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0); // không tràn ngang

  // Từ mới: thấy luôn nghĩa, không bị đố, không bị chấm.
  await an.getByRole("button", { name: "Học 10 từ hôm nay" }).click();
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  await expect(an.getByText("xin chào", { exact: true })).toBeVisible();
  await expect(an.getByRole("button", { name: /nhớ/i })).toHaveCount(0);
  await expect(articles(an)).toHaveCount(0);
  await shot(an, "2-meet");
  expect(await bar(an)).toBe(0);

  // Thanh nhích lên thấy được. Lỡ tay thì hoàn tác.
  const length = async () => (await an.locator(".bar span").boundingBox())!.width;
  const short = await length();
  await tap(an, "Tiếp");
  await expect(an.getByText("hallo", { exact: true })).toHaveCount(0);
  await expect.poll(length).toBeGreaterThan(short + 5);
  await an.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(an.getByText("hallo", { exact: true })).toBeVisible();
  expect(await bar(an)).toBe(0);

  // Vài thẻ sau thì bị kiểm tra. Trả lời sai thì thấy đáp án, và phải làm lại.
  while (!(await meanings(an).isVisible())) await doCard(an);
  await shot(an, "5-quiz");
  await listen(an);
  const asked = await cardOf(an);
  const choices = await meanings(an).getByRole("button").allInnerTexts();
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
  while (!(await meanings(an).isVisible()) || (await articles(an).isVisible())) await doCard(an);
  await heard(an);
  await doCard(an);
  const right = await heard(an);
  expect(wrong.length).toBeGreaterThan(0);
  expect(Math.min(...right)).toBeGreaterThan(Math.min(...wrong));

  // Thoát giữa chừng rồi vào lại: còn đúng số từ chưa xong.
  for (let i = 0; i < 12; i++) await doCard(an);
  await an.getByRole("button", { name: "Dừng học" }).click();
  const left = Number((await an.getByRole("button", { name: /^Học tiếp, còn/ }).innerText()).match(/\d+/)![0]);
  expect(left).toBeGreaterThan(0);
  expect(left).toBeLessThan(10);
  await an.getByRole("button", { name: /^Học tiếp/ }).click();
  await finishLesson(an);

  await expect(an.getByText("Xong bài hôm nay")).toBeVisible();
  await expect(an.getByText("Còn chờ Bình Bí Danh nữa")).toBeVisible();

  // Đặt một câu với từ vừa học rồi gửi cho người kia, như tin nhắn thường.
  const word = an.locator(".share__words button").first();
  const chosen = await word.innerText();
  await word.click();
  await an.getByLabel("Câu của bạn").fill("Hallo, wie geht's?");
  await an.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(an.getByText("Đã gửi cho Bình Bí Danh")).toBeVisible();
  await expect(binh.getByText(`📖 ${chosen}:`)).toBeVisible();
  await expect(binh.getByText("Hallo, wie geht's?")).toBeVisible();
  await shot(an, "7-end");
  await an.getByRole("button", { name: "Xong", exact: true }).click();
  await expect(an.getByText("Bạn xong rồi, còn chờ Bình Bí Danh")).toBeVisible();
  await expect(an.getByRole("button", { name: /^(Học 10|Học tiếp|Cứu lửa)/ })).toHaveCount(0);
  await expect(an.getByRole("button", { name: "Học thêm" })).toBeVisible();
  await shot(an, "8-home-done");
});

test("lửa chung: chọc người kia, cả hai học xong thì lửa cháy ở cả hai máy", async () => {
  await an.getByRole("button", { name: "Chọc Bình Bí Danh" }).click();
  await throwPrank(an, "Nụ hôn", 100);
  await expect(an.getByRole("button", { name: "Đã chọc ✓" })).toBeDisabled();
  const stage = binh.getByRole("dialog", { name: "An Bí Danh quậy máy bạn" });
  await expect(stage).toBeVisible();
  await stage.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(binh.getByText("🔥 Giữ lửa với mình nha!")).toBeVisible();

  await openApp(binh, "Học tiếng Đức");
  await expect(binh.getByText("An Bí Danh xong rồi, chờ bạn đó")).toBeVisible();
  await shot(binh, "9-partner-waits");
  await binh.getByRole("button", { name: "Học 10 từ hôm nay" }).click();
  await finishLesson(binh);
  await expect(binh.getByText("Hai bạn giữ được lửa rồi")).toBeVisible();
  await shot(binh, "10-end-both");
  await binh.getByRole("button", { name: "Xong", exact: true }).click();
  await tab(binh, "Chat").click();
  await expect(binh.getByRole("button", { name: "Học, chuỗi 1 ngày" })).toBeVisible();

  // An đang xem màn học thì thấy lửa cháy ngay.
  await expect(an.getByText("Xong hôm nay rồi, mai gặp nhé")).toBeVisible();
  await expect(an.getByText("Chuỗi 1 ngày")).toBeVisible();
  await expect(an.getByRole("button", { name: /Chọc/ })).toHaveCount(0);
  await shot(an, "11-home-both");
});

test("học thêm: nhớ hơn thì lật thẻ, chọn sai mạo từ thì làm lại, đang học vẫn thấy tin mới", async () => {
  // Cố định may rủi: từ quen mặt sẽ ra thẻ lật, từ thân quen sẽ phải gõ.
  await an.evaluate(() => { Math.random = () => 0; });
  await an.getByRole("button", { name: /Familie/ }).click();
  await expect(an.getByText("Familie", { exact: true })).toBeVisible();
  await expect(an.getByText("die Familien", { exact: true })).toBeVisible(); // từ mới: cho xem mạo từ và số nhiều
  await shot(an, "12-meet-noun");
  await tap(an, "Tiếp");

  // Gặp lại thì đố mạo từ trước, rồi mới tới nghĩa.
  const familie = async () => an.getByText("Familie", { exact: true }).isVisible();
  while (!((await isQuiz(an)) && (await familie()))) await doCard(an);
  await tap(an, "der");
  await expect(an.getByText("Nhớ lại nè")).toBeVisible();
  await expect(an.getByText("die Familie", { exact: true })).toBeVisible();
  await shot(an, "13-article-wrong");
  await tap(an, "Tiếp");

  // Trả lời đúng một lần thì lần sau là thẻ lật, đố cả số nhiều.
  for (let i = 0; i < 40 && !((await familie()) && !(await isQuiz(an)) && !(await isMeet(an))); i++) { await doCard(an); }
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

  // Đang học mà có tin thì phải thấy, vì app đang mở nên không có thông báo.
  await say(binh, "em đang học à");
  await expect(an.getByRole("button", { name: "1 tin mới, về chat" })).toBeVisible();
  await shot(an, "16-news");
  await an.getByRole("button", { name: "1 tin mới, về chat" }).click();
  await expect(an.getByText("em đang học à")).toBeVisible();
  await shot(an, "17-chat");

  // Mở lại app vẫn còn, và trên máy không nằm ở dạng đọc được.
  await an.reload();
  await openApp(an, "Học tiếng Đức");
  await expect(an.getByRole("button", { name: /Familie/ })).toContainText(/\d+\/1\d\d/);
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

  // Từ đã thân quen thì phải tự gõ. Bài nào ra từ nào tùy may rủi của các bài trước, nên cố định may rủi
  // (chọn nghĩa đúng thì lên bậc) và đi tiếp vài đợt cách nhau 10 ngày cho tới khi gặp ô gõ.
  await an.evaluate(() => { Math.random = () => 0.5; });
  const typing = an.getByLabel("Câu trả lời");
  for (let round = 1; round <= 4; round++) {
    await an.clock.setSystemTime(now + round * 10 * 86_400_000);
    await an.clock.fastForward(31_000);
    await an.getByRole("button", { name: /^(Học 10 từ|Học tiếp|Cứu lửa)/ }).click();
    await expect(an.locator(".study__card")).toBeVisible();
    for (let i = 0; i < 60 && (await an.locator(".study__card").isVisible()) && !(await typing.isVisible()); i++) await doCard(an);
    if (await typing.isVisible()) break;
    await an.getByRole("button", { name: "Xong", exact: true }).click();
  }
  await expect(typing).toBeVisible();
  await shot(an, "15b-write");
  await fits();
  // Bàn phím iPhone lấy mất nửa màn: ô gõ và nút Kiểm tra vẫn phải nằm trong phần còn thấy.
  const size = an.viewportSize()!;
  // Đợi app đo xong đúng cỡ này (vừa đổi bề ngang ở trên), rồi thấp đi mới được tính là bàn phím.
  await expect.poll(() => an.evaluate(() => document.documentElement.style.getPropertyValue("--height"))).toBe(`${size.height}px`);
  await an.getByLabel("Câu trả lời").focus();
  await an.setViewportSize({ width: size.width, height: 440 });
  await expect(an.locator("html")).toHaveClass(/keyboard/);
  await expect(an.getByLabel("Câu trả lời")).toBeInViewport({ ratio: 1 });
  await expect(an.getByRole("button", { name: "Kiểm tra", exact: true })).toBeInViewport({ ratio: 1 });
  await shot(an, "15c-write-keyboard");
  await an.getByLabel("Câu trả lời").blur();
  await an.setViewportSize(size);
  await an.getByRole("button", { name: "Dừng học" }).click();
  await an.clock.setSystemTime(now);
  await an.clock.fastForward(31_000);

  // Tắt âm thanh thì nhớ luôn.
  await an.getByRole("button", { name: "Tắt âm thanh" }).click();
  await an.reload();
  await openApp(an, "Học tiếng Đức");
  await listen(an);
  await an.getByRole("button", { name: /Wohnen/ }).click();
  await doCard(an);
  expect(await heard(an)).toEqual([]);
  await an.getByRole("button", { name: "Dừng học" }).click();
  await an.getByRole("button", { name: "Bật âm thanh" }).click();
  expect((await heard(an)).length).toBeGreaterThan(0);
  await tab(an, "Chat").click();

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
  await openApp(an, "Học tiếng Đức");
  expect((await packed).ok()).toBe(true);
  await (await packed).finished();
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
  await an.getByRole("button", { name: /Einkaufen/ }).click(); // từ mới được đọc ngay khi thẻ hiện
  await an.clock.fastForward(350);
  const played = () => an.evaluate(() => (window as any).played);
  await expect.poll(played).toHaveLength(1); // bấm tiếp quá sớm là ngắt tiếng đang phát
  await an.getByRole("button", { name: "Nghe câu" }).click();
  await expect.poll(played).toEqual([["blob:", expect.any(Number)], ["blob:", expect.any(Number)]]);
  // Trình duyệt tự lấy icon app cho bảng điều khiển nhạc; lần nào cũng như nhau nên không lộ từ nào.
  expect(asked.filter((url) => !url.endsWith("/icons/icon-192.png"))).toEqual([]);
  if (process.env.SHOTS) await an.screenshot({ path: `${process.env.SHOTS}/audio.png` });
  await an.getByRole("button", { name: "Dừng học" }).click();
  await tab(an, "Chat").click();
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

async function signOut(page: Page, hold = true) {
  await page.getByRole("button", { name: "Cài đặt" }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  // Ghi lại nếu câu báo hiện dù chỉ thoáng qua: tự bấm Đăng xuất mà bị báo như có người khác vào là dọa người dùng.
  await page.evaluate(() => {
    const seen = () => { if (document.body.textContent!.includes("Bạn đã bị đăng xuất")) (window as any).scared = true; };
    new MutationObserver(seen).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  // Phòng chat bị đóng trước khi câu trả lời Đăng xuất về tới máy (mạng chậm): lúc đó khóa còn nguyên, nhưng không được coi là bị đuổi.
  if (hold) await page.route("**/api/auth/logout", async (route) => {
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, 400));
    await route.fulfill({ response });
  }, { times: 1 });
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.getByRole("button", { name: "Tôi đã có tài khoản" })).toBeVisible();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => "scared" in window)).toBe(false);
}

test("bật passkey cho máy mới: đọc lại tin cũ không cần mã, PRF không rời máy", async () => {
  // Riêng máy này đăng nhập quá 20 lần một phút, nên đổi sang mạng khác.
  await an.context().setExtraHTTPHeaders({ "CF-Connecting-IP": "192.0.2.99" });
  const sent: string[] = [];
  an.on("request", (r) => sent.push(r.postData() ?? ""));
  await an.getByRole("button", { name: "Cài đặt" }).click();
  await an.getByRole("button", { name: "Đọc tin ở máy mới bằng passkey" }).click();
  await an.getByRole("button", { name: "Bật", exact: true }).click();
  await expect(an.getByText("Đọc tin ở máy mớiĐã bật")).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await signOut(an); // xóa sạch khóa trên máy, giống một máy mới
  await haveAccount(an, "Passkey");
  await expect(an.getByText("Anh nhớ em BIMATDAYNE")).toBeVisible();
  expect(sent.some((body) => body.includes("wrappedKey"))).toBe(true);
  expect(sent.join()).not.toContain('"prf"'); // tìm tên trường: chữ ký ngẫu nhiên đôi khi chứa sẵn ba chữ "prf"
});

test("tài khoản mới bấm Bật: không quét lần hai, và passkey đó mở được tin trên máy sạch", async ({ browser }) => {
  const page = await newPhone(browser, { latitude: 21.0285, longitude: 105.8542 });
  const sent: string[] = [];
  page.on("request", (r) => sent.push(r.postData() ?? ""));
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill("Mới Tinh");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await page.getByRole("button", { name: "Đã cất" }).click();
  await expect(page.getByRole("heading", { name: "Đổi máy, vẫn đọc được tin" })).toBeVisible();
  expect(sent.some((body) => body.includes("wrappedKey"))).toBe(false); // chưa bấm thì chưa gửi gì
  // Từ đây Face ID luôn từ chối: vẫn bật được nghĩa là không có lần quét nào.
  await faceId(page, false);
  await page.getByRole("button", { name: "Bật", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Chào Mới Tinh" })).toBeVisible();
  expect(sent.some((body) => body.includes("wrappedKey"))).toBe(true);
  expect(sent.join()).not.toContain('"prf"');
  await faceId(page, true);
  await signOut(page);
  await haveAccount(page, "Passkey"); // bí mật lúc tạo và lúc quét phải là một, nếu không thì phải nhập mã
  await expect(page.getByRole("heading", { name: "Chào Mới Tinh" })).toBeVisible();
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
  await signOut(an, false); // test này tự giữ câu trả lời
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
