import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Page, expect, test } from "@playwright/test";
import {
  ANALYSIS, ANSWERS, CV, type FakeAi, AI_URL, SECRETS, TITLES, TOKEN, atSearch, back, connectAi, cvBox, layout, openJobs, openMe, phone, secondDevice, signUp, slotsOf, startSetup,
} from "./jobsSetup";
import { openApp, tab } from "./phone";

// Hành trình hồ sơ Tìm việc, và những điều server không bao giờ được thấy.
// AI là một hàm giả chặn ngay trong trình duyệt (page.route): Worker không gọi được AI thật vì URL phải là https công khai,
// và test không bao giờ dùng token thật.

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

// ---------- Hành trình chính: một người, một máy ----------

test.describe("hồ sơ Tìm việc", () => {
  let an: Page, fake: FakeAi, anCode: string;
  const seen: string[] = []; // mọi yêu cầu rời trình duyệt, trừ POST /api/ai: không được mang token hay chữ của CV

  test.beforeAll(async ({ browser }) => {
    ({ page: an, fake } = await phone(browser));
    an.on("request", (request) => {
      if (request.method() === "POST" && new URL(request.url()).pathname === "/api/ai") return;
      seen.push(`${request.method()} ${request.url()}\n${JSON.stringify(request.headers())}\n${request.postData() ?? ""}`);
    });
  });

  test("tạo tài khoản, nối AI bằng token giả, thử kết nối thành công", async ({}, testInfo) => {
    anCode = await signUp(an, "An Tìm Việc");
    await openJobs(an);
    await startSetup(an);
    await expect(an.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
    await layout(an, testInfo, "ai", "light");
    // Chọn nơi quen thì khỏi gõ địa chỉ và tên model, nhưng vẫn đổi được địa chỉ (Azure, cổng riêng).
    const base = an.getByLabel("AI Base URL");
    await an.getByRole("button", { name: "OpenAI" }).click();
    await expect(base).toHaveValue("");
    await expect(base).toHaveAttribute("placeholder", "https://api.openai.com/v1");
    await expect(an.getByLabel("Tên model")).not.toHaveValue("");
    await layout(an, testInfo, "ai-openai", "light");
    // Địa chỉ giống OpenAI nhưng là máy khác: màn hình nói đúng tên máy sẽ nhận khóa và CV.
    await base.fill("https://api.openai.com.ke-gian.example/v1");
    await expect(an.getByRole("status").filter({ hasText: "Khóa và CV sẽ gửi tới" })).toHaveText("Khóa và CV sẽ gửi tới api.openai.com.ke-gian.example");
    await layout(an, testInfo, "ai-dia-chi-rieng", "dark");
    // Đổi nơi thì địa chỉ cũ phải mất, không thì khóa của nơi mới đi tới máy cũ.
    await an.getByRole("button", { name: "Google Gemini" }).click();
    await expect(base).toHaveValue("");
    await expect(an.getByText("Khóa và CV sẽ gửi tới", { exact: false })).toHaveCount(0);
    // Dán địa chỉ gốc của Azure: app tự thêm phần còn lại, và gửi đúng model là tên deployment.
    await an.getByRole("button", { name: "OpenAI" }).click();
    await base.fill("https://ten-toi.openai.azure.com/");
    await expect(an.getByText("điền tên deployment", { exact: false })).toBeVisible();
    await an.getByLabel("Token").fill(TOKEN);
    await an.getByLabel("Tên model").fill("deployment-gia");
    fake.denied = true;
    await an.getByRole("button", { name: "Thử kết nối" }).click();
    await expect(an.getByRole("alert")).toHaveText(/AI từ chối token/);
    expect(JSON.parse(fake.calls[0]!.raw)).toMatchObject({ url: "https://ten-toi.openai.azure.com/openai/v1", token: TOKEN, model: "deployment-gia" });
    fake.denied = false;
    fake.calls.length = 0;
    await an.getByLabel("Tên model").fill("");
    await an.getByRole("button", { name: "Nơi khác" }).click();
    await expect(an.getByLabel("Tên model")).toHaveValue("");
    await layout(an, testInfo, "ai-other", "light");
    // Chuyển ô khi bàn phím đã mở, rồi bàn phím cao thêm: ô đang gõ luôn cách mép bàn phím một khoảng, không chỉ lúc bàn phím vừa hiện.
    const size = an.viewportSize()!;
    const gap = (label: string) => an.getByLabel(label).evaluate((el) => window.innerHeight - el.getBoundingClientRect().bottom);
    // App phải đo xong bề ngang này trước, thì màn thấp đi mới là bàn phím (không phải xoay máy). Máy chậm báo đổi cỡ trễ, nên tự báo một lần rồi chờ khung hình đo.
    await expect.poll(() => an.evaluate(() => [innerWidth, innerHeight, visualViewport!.width])).toEqual([size.width, size.height, size.width]);
    await an.evaluate(() => new Promise((done) => { visualViewport!.dispatchEvent(new Event("resize")); requestAnimationFrame(() => requestAnimationFrame(done)); }));
    await an.getByLabel("AI Base URL").focus();
    await an.setViewportSize({ ...size, height: 420 });
    await expect(an.locator("html")).toHaveClass(/keyboard/);
    await an.getByLabel("Tên model").evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
    await expect.poll(() => gap("Tên model")).toBeGreaterThanOrEqual(12);
    await an.setViewportSize({ ...size, height: 340 });
    await expect.poll(() => gap("Tên model")).toBeGreaterThanOrEqual(12);
    await an.setViewportSize(size);
    await connectAi(an);
    // Lần gọi thử đi qua server chuyển tiếp với đúng địa chỉ, token và model đã nhập.
    const body = JSON.parse(fake.calls[0]!.raw) as { url: string; token: string; model: string };
    expect(body).toMatchObject({ url: AI_URL, token: TOKEN, model: "model-gia" });
    await expect(an.getByLabel("Token")).toHaveCount(0);
  });

  test("dán CV, AI trả JSON hỏng: báo lỗi và server không có ô hồ sơ mới", async ({}, testInfo) => {
    await layout(an, testInfo, "cv", "light");
    await cvBox(an).fill(CV);
    const before = (await slotsOf(an)).count; // đã có ô AI
    fake.broken = true;
    await an.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(an.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    await expect(an.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại.");
    expect((await slotsOf(an)).count).toBe(before + 1); // thêm đúng ô CV
    await an.getByRole("button", { name: "Thử lại" }).click();
    await expect(an.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại.");
    await expect(an.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    // Lần đầu và lần thử lại đều hỏng: server vẫn chỉ có ô AI và ô CV, không có ô hồ sơ.
    expect((await slotsOf(an)).count).toBe(before + 1);
  });

  test("AI trả hồ sơ: thấy tóm tắt và hồ sơ gọn, sửa chức danh, lưu", async ({}, testInfo) => {
    fake.broken = false;
    await an.getByRole("button", { name: "Thử lại" }).click();
    await expect(an.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();
    await expect(an.getByLabel("Tóm tắt về bạn")).toHaveValue(ANALYSIS.summary);
    await expect(an.getByLabel("Chức danh muốn tìm").locator("visible=true")).toHaveValue("Backend Developer, QA Engineer");
    await expect(an.getByLabel("Kỹ năng")).toHaveValue("TypeScript, BIMATKYNANG");
    await expect(an.getByLabel("Nơi muốn làm việc")).toHaveValue("BIMATVUNG");
    await layout(an, testInfo, "profile", "light");
    await an.getByLabel("Chức danh muốn tìm").locator("visible=true").fill(TITLES);
    const before = (await slotsOf(an)).count;
    await an.getByRole("button", { name: "Lưu và tiếp tục" }).click();
    await expect(an.getByRole("heading", { name: "Kể chuyện" })).toBeVisible();
    expect((await slotsOf(an)).count).toBe(before + 1);
  });

  test("trả lời hai câu hỏi rồi bấm Đủ rồi", async ({}, testInfo) => {
    await expect(an.getByRole("heading", { name: "Câu hỏi thứ 1: bạn tự hào về điều gì?" })).toBeVisible();
    await layout(an, testInfo, "ask", "light");
    await an.getByLabel("Câu trả lời của bạn").fill(ANSWERS[0]!);
    await an.getByRole("button", { name: "Trả lời" }).click();
    await expect(an.getByRole("heading", { name: "Câu hỏi thứ 2: bạn tự hào về điều gì?" })).toBeVisible();
    await an.getByLabel("Câu trả lời của bạn").fill(ANSWERS[1]!);
    await an.getByRole("button", { name: "Trả lời" }).click();
    await expect(an.getByRole("heading", { name: "Câu hỏi thứ 3: bạn tự hào về điều gì?" })).toBeVisible();
    await an.getByRole("button", { name: "Đủ rồi" }).click();
    await expect(an.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
    await expect(an.getByText(TITLES)).toBeVisible();
    await layout(an, testInfo, "overview", "light");
    // iPhone nhỏ: việc chính phải thấy ngay, không phải cuộn.
    await back(an);
    await atSearch(an);
    await an.setViewportSize({ width: 375, height: 647 }); // iPhone SE, đã trừ thanh giờ
    // Chờ app co xong rồi mới đo: đo sớm thì thanh tab còn ở chỗ cũ, và test xanh trong khi nút đang bị che.
    const over = () => an.evaluate(() => {
      const bar = document.querySelector(".tabbar")!.getBoundingClientRect();
      const go = [...document.querySelectorAll("button")].find((b) => b.textContent === "Tìm")!.getBoundingClientRect();
      return { settled: Math.round(bar.bottom) === innerHeight, hidden: Math.max(0, Math.ceil(go.bottom - bar.top)) };
    });
    await expect.poll(over).toEqual({ settled: true, hidden: 0 });
    await expect(an.getByRole("button", { name: "Tìm", exact: true })).toBeInViewport({ ratio: 1 });
    await an.screenshot({ path: testInfo.outputPath("search-se.png") });
    await openMe(an);
    // Danh sách gom nhóm: hàng sau nằm ngay dưới hàng trước, rộng bằng nhau, đủ to để bấm.
    const box = async (name: string) => (await an.getByRole("button", { name }).boundingBox())!;
    const first = await box("Sửa hồ sơ"), second = await box("Sửa CV");
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height - 1);
    expect(second.width).toBe(first.width);
    expect(first.height).toBeGreaterThanOrEqual(44);
    await an.setViewportSize({ width: 390, height: 844 });
  });

  test("tải lại trang: hồ sơ, CV và câu trả lời còn nguyên", async () => {
    await an.reload();
    await expect(an.getByRole("heading", { name: "Chào An Tìm Việc" })).toBeVisible();
    await openJobs(an);
    await openMe(an);
    await expect(an.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
    await expect(an.getByText(TITLES)).toBeVisible();
    await expect(an.getByText(ANALYSIS.summary)).toBeVisible();
    // Câu trả lời và CV không hiện trên màn này; mở "Kể thêm chuyện" thì app giải mã chúng và đưa vào lời nhắn cho AI.
    fake.calls.length = 0;
    await an.getByRole("button", { name: "Kể thêm chuyện" }).click();
    await expect(an.getByRole("heading", { name: "Câu hỏi thứ 3: bạn tự hào về điều gì?" })).toBeVisible();
    const sent = fake.calls.at(-1)!.raw;
    for (const text of [CV, ...ANSWERS]) expect(sent).toContain(JSON.stringify(text).slice(1, -1));
    await an.getByRole("button", { name: "Đủ rồi" }).click();
    await expect(an.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
  });

  test("dò server: không token, không chữ nào của CV, chức danh hay câu trả lời", async () => {
    const { text, count } = await slotsOf(an);
    expect(count).toBeGreaterThanOrEqual(4); // ai, cv, hồ sơ, câu trả lời: có dữ liệu thật mà vẫn không đọc được
    for (const secret of SECRETS) expect(text, `slots chứa ${secret}`).not.toContain(secret);

    // Không một yêu cầu nào ngoài POST /api/ai (URL, header, thân) mang token hay chữ của CV.
    expect(seen.length).toBeGreaterThan(10);
    for (const request of seen) for (const secret of SECRETS) expect(request, `yêu cầu mang ${secret}`).not.toContain(secret);

    // Cả dữ liệu trên đĩa của server cũng vậy (D1 và Durable Object), như flow.spec.ts làm với tin nhắn.
    const files = readdirSync(".wrangler/e2e", { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    expect(files.length).toBeGreaterThan(3);
    for (const file of files) {
      const data = readFileSync(join(file.parentPath, file.name));
      for (const secret of [...SECRETS, anCode, anCode.replaceAll("-", "")]) expect(data.includes(secret), `${file.name} chứa ${secret}`).toBe(false);
    }
  });

  test("dò POST /api/ai: token chỉ nằm trong thân, không ở URL hay header", async ({ baseURL }) => {
    expect(fake.all.length).toBeGreaterThanOrEqual(6);
    for (const call of fake.all) {
      expect(call.url).toBe(`${baseURL}/api/ai`);
      expect(call.raw).toContain(TOKEN); // đúng thiết kế: server cần token để gọi AI của người dùng
      expect(JSON.parse(call.raw)).toMatchObject({ token: TOKEN });
      expect(call.url).not.toContain("sk-test");
      expect(JSON.stringify(call.headers)).not.toContain("sk-test");
      expect(JSON.stringify(call.headers)).not.toContain("SEELENNAH-FAKE");
      expect(Object.keys(call.headers).some((name) => /authorization|token/i.test(name))).toBe(false);
    }
  });

  test("tối: mọi màn của Tìm việc vẫn gọn", async ({}, testInfo) => {
    await layout(an, testInfo, "overview", "dark");
    await an.getByRole("button", { name: "Đổi AI" }).click();
    await expect(an.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
    await layout(an, testInfo, "ai", "dark");
    await an.getByRole("button", { name: "Quay lại" }).click();
    await an.getByRole("button", { name: "Sửa hồ sơ" }).click();
    await expect(an.getByRole("heading", { name: "Sửa hồ sơ" })).toBeVisible();
    await layout(an, testInfo, "profile", "dark");
    await an.getByRole("button", { name: "Quay lại" }).click();
    await an.getByRole("button", { name: "Kể thêm chuyện" }).click();
    await expect(an.getByRole("heading", { name: /^Câu hỏi thứ 3/ })).toBeVisible();
    await layout(an, testInfo, "ask", "dark");
    await an.getByRole("button", { name: "Đủ rồi" }).click();
    await expect(an.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
    await an.emulateMedia({ colorScheme: "light" });
  });

  test("Sửa CV từ màn tổng quan: không đổi gì thì về thẳng; đổi thì AI phân tích lại, xem và sửa trước khi lưu", async () => {
    await an.getByRole("button", { name: "Sửa CV" }).click();
    await expect(an.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
    await expect(cvBox(an)).toHaveValue(CV);
    fake.calls.length = 0;
    await an.getByRole("button", { name: "Lưu CV" }).click();
    await expect(an.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
    expect(fake.calls).toHaveLength(0); // CV y như cũ: không gửi lại cho AI

    await an.getByRole("button", { name: "Sửa CV" }).click();
    await cvBox(an).fill(`${CV} Thêm BIMATCV Rust.`);
    await an.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(an.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();
    expect(fake.calls.at(-1)!.raw).toContain("Thêm BIMATCV Rust.");
    // Phân tích mới đè chức danh đã sửa: người dùng thấy và sửa lại trước khi lưu, không bị lưu ngầm.
    await expect(an.getByLabel("Chức danh muốn tìm").locator("visible=true")).toHaveValue("Backend Developer, QA Engineer");
    await an.getByLabel("Chức danh muốn tìm").locator("visible=true").fill(TITLES);
    await an.getByRole("button", { name: "Lưu và tiếp tục" }).click();
    await expect(an.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
    await expect(an.getByText(TITLES)).toBeVisible();

    // Đổi CV rồi quay lại giữa chừng: hồ sơ cũ còn nguyên.
    await an.getByRole("button", { name: "Sửa CV" }).click();
    await cvBox(an).fill(CV);
    await an.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(an.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();
    await an.getByRole("button", { name: "Quay lại" }).click();
    await expect(an.getByText(TITLES)).toBeVisible();
  });

  test("đổi máy: máy 2 vào bằng mã khôi phục, thấy đủ dữ liệu, token chỉ hiện 4 ký tự cuối", async ({ browser }) => {
    const second = await secondDevice(browser, anCode, "An Tìm Việc");
    await openJobs(second.page);
    await openMe(second.page);
    await expect(second.page.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
    await expect(second.page.getByText(TITLES)).toBeVisible();
    await expect(second.page.getByText(ANALYSIS.summary)).toBeVisible();
    await second.page.getByRole("button", { name: "Đổi AI" }).click();
    await expect(second.page.getByLabel("AI Base URL")).toHaveValue(AI_URL);
    await expect(second.page.getByLabel("Tên model")).toHaveValue("model-gia");
    await expect(second.page.getByText("••••1234")).toBeVisible();
    // Token không được lộ ra chữ: không trong ô nhập, không trong trang.
    await expect(second.page.getByLabel("Token")).toHaveValue("");
    expect(await second.page.locator("body").innerText()).not.toContain("sk-test");
    expect(await second.page.content()).not.toContain("SEELENNAH-FAKE");
    await second.page.getByRole("button", { name: "Quay lại" }).click();

    // Xóa dữ liệu: server không còn ô nào.
    expect((await slotsOf(second.page)).count).toBeGreaterThanOrEqual(4);
    await second.page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
    await second.page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
    await atSearch(second.page);
    const res = await second.page.request.get("/api/jobs/slots");
    expect(await res.json()).toEqual({ slots: [] });
    await second.page.context().close();
  });
});

// ---------- Hai máy cùng một tài khoản: CV quá lớn và dữ liệu đã đổi ở máy khác ----------

test.describe("CV quá lớn và máy khác vừa đổi", () => {
  let one: Page, oneFake: FakeAi, lanCode: string, two: Awaited<ReturnType<typeof secondDevice>>;

  test.beforeAll(async ({ browser }) => {
    ({ page: one, fake: oneFake } = await phone(browser));
    oneFake.broken = true;
    oneFake.noQuestions = true;
  });

  test("CV 20.000 chữ ệ bấm lưu được; báo quá lớn, nút vẫn bấm lại được", async ({}, testInfo) => {
    lanCode = await signUp(one, "Lan Hai Máy");
    await openJobs(one);
    await startSetup(one);
    await connectAi(one);
    await cvBox(one).fill("CV ban đầu của Lan");
    await one.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(one.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại.");
    await one.getByRole("button", { name: "Sửa CV" }).click();
    await expect(one.getByRole("heading", { name: "CV của bạn" })).toBeVisible();

    // 20.000 chữ vẫn trong giới hạn chữ, nhưng chữ có dấu 3 byte nên 60 KB vượt chỗ lưu của ô.
    await cvBox(one).fill("ệ".repeat(20_000));
    await expect(one.getByText("20.000/20.000")).toBeVisible();
    const save = one.getByRole("button", { name: "Lưu và để AI đọc" });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(one.getByRole("alert")).toContainText("quá dài");
    await expect(one.getByText("Chữ có dấu tốn chỗ hơn")).toBeVisible();
    await expect(save).toBeEnabled(); // không kẹt ở trạng thái đang lưu
    await layout(one, testInfo, "cv-too-big", "light");
    await layout(one, testInfo, "cv-too-big", "dark");
    await one.emulateMedia({ colorScheme: "light" });

    // Rút ngắn thì lưu lại được, và lỗi cũ không còn.
    await cvBox(one).fill("CV ban đầu của Lan");
    await save.click();
    await expect(one.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    await one.getByRole("button", { name: "Sửa CV" }).click();
    await expect(cvBox(one)).toHaveValue("CV ban đầu của Lan");
    await expect(one.getByText("quá dài")).toHaveCount(0);
  });

  test("máy khác đổi CV: máy 1 thấy bản của máy 2 chứ không ghi đè, rồi lưu tiếp được", async ({ browser }) => {
    // Mỗi tài khoản một phiên: máy 2 vào thì máy 1 mất phiên. Chép cookie phiên sang máy 1 để cả hai cùng đăng nhập,
    // đúng tình huống mà lớp dữ liệu phải chịu được (hai nơi cùng mở một tài khoản).
    two = await secondDevice(browser, lanCode, "Lan Hai Máy");
    await one.context().addCookies(await two.page.context().cookies());
    two.fake.broken = true;
    await openJobs(two.page);
    await startSetup(two.page);
    await expect(two.page.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại.");
    await two.page.getByRole("button", { name: "Sửa CV" }).click();
    await expect(cvBox(two.page)).toHaveValue("CV ban đầu của Lan");
    await cvBox(two.page).fill("CV mới từ máy 2");
    await two.page.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(two.page.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();

    // Máy 1 vẫn đang mở ô CV với bản cũ.
    await expect(cvBox(one)).toHaveValue("CV ban đầu của Lan");
    await cvBox(one).fill("CV Lan sửa ở máy 1");
    await one.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(one.getByRole("alert")).toContainText("Máy khác vừa đổi. Đây là bản mới nhất");
    await expect(cvBox(one)).toHaveValue("CV mới từ máy 2"); // bản của máy 2, không phải chữ vừa gõ ở máy 1
    await expect(one.getByText("Máy khác vừa đổi dữ liệu")).toHaveCount(0);
    await expect(one.getByRole("heading", { name: "CV của bạn" })).toBeVisible();

    // Sửa trên bản của máy 2 rồi lưu: thành công, lời báo biến mất.
    await cvBox(one).fill("CV mới từ máy 2, thêm ở máy 1");
    await one.getByRole("button", { name: "Lưu và để AI đọc" }).click();
    await expect(one.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    await expect(one.getByText("Máy khác vừa đổi. Đây là bản mới nhất")).toHaveCount(0);

    // Server giữ bản dựng trên CV của máy 2: máy 2 tải lại trang rồi đọc từ server. (Máy 1 mất passkey khi máy 2 khôi phục
    // bằng mã, nên không tải lại được nếu không nhập mã; việc đó đã có ở flow.spec.ts.)
    await two.page.reload();
    await openJobs(two.page);
    await startSetup(two.page);
    await two.page.getByRole("button", { name: "Sửa CV" }).click();
    await expect(cvBox(two.page)).toHaveValue("CV mới từ máy 2, thêm ở máy 1");
  });

  test("máy khác đổi hồ sơ: máy 1 thấy chức danh của máy 2, lưu tiếp thì giữ cả hai phần", async () => {
    // Máy 1 đang ở màn phân tích (AI vừa hỏng): cho AI chạy được, lưu hồ sơ, rồi mở sửa hồ sơ.
    oneFake.broken = false;
    await one.getByRole("button", { name: "Thử lại" }).click();
    await expect(one.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();
    await one.getByRole("button", { name: "Lưu và tiếp tục" }).click();
    await one.getByRole("button", { name: "Xong" }).click();
    await expect(one.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();

    await one.getByRole("button", { name: "Sửa hồ sơ" }).click();
    await expect(one.getByRole("heading", { name: "Sửa hồ sơ" })).toBeVisible();

    await two.page.reload();
    await openJobs(two.page);
    await openMe(two.page);
    await two.page.getByRole("button", { name: "Sửa hồ sơ" }).click();
    await two.page.getByLabel("Chức danh muốn tìm").locator("visible=true").fill("Chức danh máy 2");
    await two.page.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(two.page.getByText("Chức danh máy 2")).toBeVisible();

    await one.getByLabel("Chức danh muốn tìm").locator("visible=true").fill("Chức danh máy 1");
    await one.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(one.getByRole("alert")).toContainText("Máy khác vừa đổi. Đây là bản mới nhất");
    await expect(one.getByLabel("Chức danh muốn tìm").locator("visible=true")).toHaveValue("Chức danh máy 2");
    await one.getByLabel("Kỹ năng").fill("Rust");
    await one.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(one.getByText("Chức danh máy 2")).toBeVisible();
    await expect(one.getByText("Rust")).toBeVisible();

    await two.page.reload();
    await openJobs(two.page);
    await openMe(two.page);
    await expect(two.page.getByText("Chức danh máy 2")).toBeVisible();
    await expect(two.page.getByText("Rust")).toBeVisible();
    await two.page.context().close();
  });
});

// ---------- Thanh tab: Chat, Học, Việc ----------

/** Thanh tab: đúng ba mục, mỗi mục cao ≥ 44px, nằm trọn trong màn và sát đáy. */
async function expectTabs(page: Page, width: number) {
  const items = page.getByRole("navigation", { name: "Mục chính" }).getByRole("button");
  await expect(items).toHaveText([/^Chat/, /^Học/, /^Việc/]);
  for (const item of await items.all()) {
    const box = (await item.boundingBox())!;
    expect(box.height, `${width}px`).toBeGreaterThanOrEqual(44);
    expect(box.x, `${width}px`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}px`).toBeLessThanOrEqual(width);
    expect(box.y + box.height, `${width}px`).toBeGreaterThanOrEqual(page.viewportSize()!.height - 8);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
}

test("đầu màn chat canh trái, thanh tab Chat/Học/Việc ở đáy", async ({ browser }, testInfo) => {
  const cu = (await phone(browser, false)).page;
  const dung = (await phone(browser, false)).page;
  const name = "Nguyễn Thị Thùy Linh";
  await signUp(cu, "Cụ Bí Danh");
  await signUp(dung, name);
  await cu.getByRole("button", { name: /^Tôi mời/ }).click();
  const code = (await cu.getByTestId("invite-code").textContent())!;
  await dung.getByRole("button", { name: /^Tôi được mời/ }).click();
  await dung.getByLabel("Hoặc dán mã").fill(code);
  await dung.getByRole("button", { name: "Tiếp tục" }).click();
  await cu.getByRole("button", { name: "Giống nhau" }).click();
  await dung.getByRole("button", { name: "Giống nhau" }).click();
  await expect(cu.getByRole("heading", { name })).toBeVisible();

  // Học và Việc không nằm ở đầu màn mà ở thanh tab.
  await expect(cu.locator(".chat__header").getByRole("button", { name: /^(Học|Việc)/ })).toHaveCount(0);

  for (const scheme of ["light", "dark"] as const) {
    await cu.emulateMedia({ colorScheme: scheme });
    for (const width of [375, 440]) {
      await cu.setViewportSize({ width, height: 844 });
      await cu.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))));
      const header = cu.locator(".chat__header");
      const settings = cu.getByRole("button", { name: "Cài đặt" });
      const [settingsBox, stageBox] = await Promise.all([settings.boundingBox(), cu.locator(".stage").boundingBox()]);
      expect(settingsBox!.height, `${width}px`).toBeGreaterThanOrEqual(44);
      expect(settingsBox!.width, `${width}px`).toBeGreaterThanOrEqual(44);
      expect(await cu.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

      // Hai vòng tròn sát mép trái như ảnh đại diện ở app khác, rồi tới tên.
      const orbs = (await cu.locator(".stage .orbs").boundingBox())!;
      expect(orbs.x, `mép trái ở ${width}px`).toBeLessThanOrEqual(24);
      expect(stageBox!.x + stageBox!.width).toBeLessThanOrEqual(settingsBox!.x);

      // Tên không đè lên nút nào, và nếu bị cắt thì cắt bằng dấu "…" chứ không mất hẳn.
      const title = cu.locator(".stage h1");
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.x).toBeGreaterThanOrEqual(orbs.x + orbs.width);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(settingsBox!.x);
      expect(titleBox.width).toBeGreaterThanOrEqual(100);
      if (!(await title.evaluate((el) => el.scrollWidth <= el.clientWidth))) expect(await title.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");

      // Nhãn khoảng cách dễ chạm dù chữ nhỏ; và lúc mất mạng có thêm chữ thì vẫn không tràn.
      const tall = await cu.locator(".stage__label").evaluate((el) => {
        const { x, y, width: w, height: h } = el.getBoundingClientRect();
        return Array.from({ length: 80 }, (_, i) => y + h / 2 - 40 + i).filter((at) => el.contains(document.elementFromPoint(x + w / 2, at))).length;
      });
      expect(tall, `vùng chạm khoảng cách ở ${width}px`).toBeGreaterThanOrEqual(44);
      const show = (state: string) => cu.evaluate((value) => {
        Object.defineProperty(document, "visibilityState", { value, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);
      await show("hidden");
      await expect(cu.locator(".stage [role=status]")).toHaveText("Đang nối…");
      const label = (await cu.locator(".stage__label").boundingBox())!;
      expect(label.x + label.width).toBeLessThanOrEqual(settingsBox!.x);
      expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await show("visible");
      await expect(cu.locator(".stage [role=status]")).toHaveText(/Đang mở app|Không hoạt động/);
      if (width === 375) await cu.screenshot({ path: testInfo.outputPath(`chat-header-${scheme}-375.png`), clip: { x: 0, y: 0, width, height: 120 } });

      await expectTabs(cu, width);
    }
  }
  await cu.emulateMedia({ colorScheme: "light" });
  await cu.setViewportSize({ width: 390, height: 844 });

  // Sang Việc rồi về Chat; Học cũng vậy. Ở màn gốc không có nút Quay lại.
  await openApp(cu, "Tìm việc");
  await atSearch(cu);
  await expect(tab(cu, "Việc")).toHaveAttribute("aria-current", "page");
  await expect(cu.getByRole("button", { name: "Quay lại" })).toHaveCount(0);
  // Chữ đang gõ dở không mất khi đổi tab. Token chỉ ở bộ nhớ: tải lại trang là mất, và không nằm trong kho nào của trình duyệt.
  await cu.getByLabel("Chức danh muốn tìm").locator("visible=true").fill("BIMATDANGGODO");
  await startSetup(cu);
  await cu.getByRole("button", { name: "OpenRouter" }).click();
  await expect(cu.getByLabel("Tên model")).toHaveValue("openrouter/auto");
  await cu.getByLabel("Token").fill("sk-DANGGODO-FAKE");
  await back(cu);
  await back(cu);
  await tab(cu, "Chat").click();
  await expect(cu.getByRole("heading", { name })).toBeVisible();
  await openApp(cu, "Tìm việc");
  await expect(cu.getByLabel("Chức danh muốn tìm").locator("visible=true")).toHaveValue("BIMATDANGGODO");
  await startSetup(cu);
  await expect(cu.getByLabel("Token")).toHaveValue("sk-DANGGODO-FAKE");
  const stored = await cu.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain("DANGGODO");
  await back(cu);
  await back(cu);
  await tab(cu, "Chat").click();
  await openApp(cu, "Học tiếng Đức");
  await expect(cu.getByRole("heading", { name: /^Học / })).toBeVisible();
  await tab(cu, "Chat").click();
  await expect(cu.getByRole("heading", { name })).toBeVisible();
  await cu.context().close();
  await dung.context().close();
});

test("màn chính chưa ghép: thanh tab mở được Học và Tìm việc", async ({ browser }, testInfo) => {
  const page = (await phone(browser, false)).page;
  await signUp(page, "Nam Màn Chính");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [375, 440]) {
      await page.setViewportSize({ width, height: 844 });
      await expectTabs(page, width);
      if (width === 375) await page.screenshot({ path: testInfo.outputPath(`home-tabs-${scheme}-375.png`) });
    }
  }
  await page.emulateMedia({ colorScheme: "light" });

  await openApp(page, "Học tiếng Đức");
  await expect(page.getByRole("heading", { name: /^Học / })).toBeVisible();
  await tab(page, "Chat").click();
  await expect(page.getByRole("heading", { name: "Chào Nam Màn Chính" })).toBeVisible();
  await openApp(page, "Tìm việc");
  await atSearch(page);
  await page.context().close();
});

// ---------- Lối ra khi AI hỏng mãi, và khi máy không đọc được dữ liệu ----------

test("AI luôn từ chối token: ở bước phân tích và bước hỏi vẫn có Đổi AI, và Đủ rồi thoát được bước hỏi", async ({ browser }, testInfo) => {
  const { page, fake } = await phone(browser);
  await signUp(page, "Minh AI Hỏng");
  await openJobs(page);
  await startSetup(page);
  await connectAi(page);
  const denied = "AI từ chối token. Kiểm tra token và quyền.";

  // Bước phân tích: Thử lại không bao giờ được, nên phải có Đổi AI.
  fake.denied = true;
  await cvBox(page).fill(CV);
  await page.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  await expect(page.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText(denied);
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("alert")).toHaveText(denied);
  await layout(page, testInfo, "analyze-denied", "light");
  await page.getByRole("button", { name: "Đổi AI" }).click();
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  // Token mới cũng bị từ chối thì không lưu, vẫn ở đây.
  await page.getByLabel("Token").fill("sk-test-SEELENNAH-FAKE-5678");
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  await expect(page.getByRole("alert")).toHaveText(denied);
  fake.denied = false;
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  // Nối lại được thì quay về đúng bước phân tích, và lần này AI chạy.
  await expect(page.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();

  // Bước hỏi: AI hỏng ngay câu đầu. Không được treo ở "AI đang nghĩ".
  fake.denied = true;
  await page.getByRole("button", { name: "Lưu và tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: "Kể chuyện" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText(denied);
  await expect(page.getByText("Chưa lấy được câu hỏi.")).toBeVisible();
  await layout(page, testInfo, "ask-denied", "light");
  await layout(page, testInfo, "ask-denied", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: "Đổi AI" }).click();
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  await page.getByRole("button", { name: "Quay lại" }).click();
  // Quay lại đúng bước hỏi; AI vẫn hỏng, nên bấm Đủ rồi để xong mà không cần câu nào.
  await expect(page.getByRole("heading", { name: "Kể chuyện" })).toBeVisible();
  await expect(page.getByText("Chưa lấy được câu hỏi.")).toBeVisible();
  await page.getByRole("button", { name: "Đủ rồi" }).click();
  await expect(page.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
  await page.context().close();
});

test("máy không đọc được dữ liệu: không ghi gì, nhưng xóa được sau khi hỏi lại, rồi bắt đầu lại", async ({ browser, baseURL }, testInfo) => {
  const { page } = await phone(browser);
  await signUp(page, "Hà Ô Hỏng");
  await openJobs(page);
  await startSetup(page);
  await connectAi(page);
  await cvBox(page).fill(CV);
  await page.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  await expect(page.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();

  // Giả một ô mà máy này không mở được (như ô khóa bằng khóa khác): sửa một ký tự giữa bản mã, đúng version.
  const { slots } = (await (await page.request.get("/api/jobs/slots")).json()) as { slots: { slot: string; box: string; version: number }[] };
  expect(slots.length).toBe(2);
  const row = slots[0]!;
  const at = Math.floor(row.box.length / 2);
  const box = row.box.slice(0, at) + (row.box[at] === "A" ? "B" : "A") + row.box.slice(at + 1);
  const put = await page.request.put(`/api/jobs/slots/${row.slot}`, { data: { box, version: row.version }, headers: { Origin: baseURL! } });
  expect(put.ok()).toBe(true);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Chào Hà Ô Hỏng" })).toBeVisible();
  await openJobs(page);
  await expect(page.getByRole("alert")).toHaveText("Máy này không đọc được dữ liệu. Server vẫn giữ nguyên.");
  await layout(page, testInfo, "unreadable", "light");

  // Hỏi lại trước khi xóa, và nói rõ là không khôi phục được. Bấm Không thì chưa mất gì.
  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await expect(page.getByRole("heading", { name: "Xóa dữ liệu Tìm việc?" })).toBeVisible();
  await expect(page.getByText("Không khôi phục được.", { exact: false })).toBeVisible();
  await expect(page.getByText("không xem lại được", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Không" }).click();
  await expect(page.getByRole("alert")).toHaveText("Máy này không đọc được dữ liệu. Server vẫn giữ nguyên.");
  expect((await slotsOf(page)).count).toBe(2);

  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await atSearch(page);
  expect((await slotsOf(page)).count).toBe(0);
  // Bắt đầu lại được: ô mới ghi bằng khóa của máy này và đọc lại được sau khi tải lại trang.
  await startSetup(page);
  await connectAi(page);
  await page.reload();
  await openJobs(page);
  await startSetup(page);
  await expect(page.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
  await page.context().close();
});
