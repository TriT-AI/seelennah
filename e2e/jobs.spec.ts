import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Browser, type Page, type TestInfo, expect, test } from "@playwright/test";
import { haveAccount, keepCode, newPhone, openApp } from "./phone";

// Hành trình hồ sơ Tìm việc, và những điều server không bao giờ được thấy.
// AI là một hàm giả chặn ngay trong trình duyệt (page.route): Worker không gọi được AI thật vì URL phải là https công khai,
// và test không bao giờ dùng token thật.

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

const IP_BASE = 100; // dải địa chỉ mạng giả riêng, không đụng flow.spec.ts
const HANOI = { latitude: 21.0285, longitude: 105.8542 };

const TOKEN = "sk-test-SEELENNAH-FAKE-1234";
const AI_URL = "https://ai.example.test/v1";
const CV = "Nguyễn Bí Mật. Lập trình viên backend, TypeScript và SQL. Làm tại CongTyBIMATCV từ 2019 đến 2023, tại Berlin.";
const TITLES = "Kỹ sư BIMATCHUCDANH, QA Engineer";
const ANSWERS = ["BIMATTRALOI một: tôi tự hào về hệ thống thanh toán.", "BIMATTRALOI hai: tôi muốn làm việc nhóm nhỏ."];
// Mỗi phần của hồ sơ AI trả về có một dấu riêng (BIMATTOMTAT, BIMATKYNANG, BIMATVUNG): lọt phần nào thì biết ngay phần đó.
const SECRETS = [
  "sk-test", "SEELENNAH-FAKE", "ai.example.test", "BIMATCV", "BIMATCHUCDANH", "BIMATTRALOI", "Backend Developer", "thanh toán", "Nguyễn Bí Mật",
  "BIMATTOMTAT", "BIMATKYNANG", "BIMATVUNG",
];

// ---------- AI giả ----------

type Call = { url: string; headers: Record<string, string>; raw: string };
type FakeAi = {
  broken: boolean; noQuestions: boolean;
  /** Nhà cung cấp từ chối token (401), như khi token bị thu hồi: server báo lại 502 ai_auth. Thử lại bao nhiêu cũng vậy. */
  denied: boolean;
  calls: Call[]; /** Mọi lần gọi từ đầu tới giờ; `calls` thì test được phép xóa. */ all: Call[];
};

const ANALYSIS = {
  summary: "Lập trình viên backend BIMATTOMTAT ba năm kinh nghiệm, quen TypeScript và SQL.",
  profile: {
    titles: ["Backend Developer", "QA Engineer"], skills: ["TypeScript", "BIMATKYNANG"], regions: ["BIMATVUNG"],
    languages: { de: "B1", en: "C1" }, seniority: "mid", contract: ["vollzeit"], remote: "hybrid", salaryMin: 55000, workAuth: "yes",
  },
};

/** Trả lời đúng khuôn mà src/jobs/prompts.ts đọc được; `broken` thì trả JSON cụt, để thử đường lỗi. */
async function fakeAi(page: Page): Promise<FakeAi> {
  const fake: FakeAi = { broken: false, noQuestions: false, denied: false, calls: [], all: [] };
  await page.route("**/api/ai", async (route) => {
    const request = route.request();
    const raw = request.postData() ?? "";
    const call = { url: request.url(), headers: await request.allHeaders(), raw };
    fake.calls.push(call);
    fake.all.push(call);
    if (fake.denied) return route.fulfill({ status: 502, json: { error: "ai_auth" } });
    const { messages } = JSON.parse(raw) as { messages: { role: string; content: string }[] };
    const system = messages[0]!.role === "system" ? messages[0]!.content : "";
    let text: string;
    if (system.includes("interviewing")) {
      const asked = messages.filter((m) => m.role === "assistant").length;
      text = fake.noQuestions ? '{"done": true}' : JSON.stringify({ question: `Câu hỏi thứ ${asked + 1}: bạn tự hào về điều gì?` });
    } else if (system.includes("short summary")) {
      text = fake.broken ? '{"summary": "Tóm tắt dở dang", "profile": {"titles": ["Back' : `Đây là kết quả:\n${JSON.stringify(ANALYSIS)}`;
    } else {
      text = "ok";
    }
    await route.fulfill({ json: { text } });
  });
  return fake;
}

// ---------- Máy và tài khoản ----------

async function phone(browser: Browser, ai = true) {
  const page = await newPhone(browser, HANOI, IP_BASE);
  await page.setViewportSize({ width: 390, height: 844 });
  return { page, fake: ai ? await fakeAi(page) : null! };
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

/** Máy thứ hai của cùng tài khoản, vào bằng mã khôi phục (cách flow.spec.ts làm). */
async function secondDevice(browser: Browser, code: string, name: string) {
  const second = await phone(browser);
  await second.page.goto("/");
  await haveAccount(second.page, "Mã khôi phục");
  await second.page.getByLabel("Mã khôi phục").fill(code);
  await second.page.getByRole("button", { name: "Khôi phục" }).click();
  await second.page.getByRole("button", { name: "Tạo passkey" }).click();
  await expect(second.page.getByRole("heading", { name: `Chào ${name}` })).toBeVisible();
  return second;
}

const openJobs = (page: Page) => openApp(page, "Tìm việc");

async function connectAi(page: Page) {
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  await page.getByLabel("Địa chỉ AI").fill(AI_URL);
  await page.getByLabel("Token").fill(TOKEN);
  await page.getByLabel("Tên model").fill("model-gia");
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  await expect(page.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
}

const cvBox = (page: Page) => page.getByLabel("Nội dung CV");

/** Những gì máy chủ giữ cho người dùng này, gộp thành một chuỗi để dò chữ. */
async function slotsOf(page: Page): Promise<{ text: string; count: number }> {
  const res = await page.request.get("/api/jobs/slots");
  expect(res.ok()).toBe(true);
  const text = await res.text();
  return { text, count: (JSON.parse(text) as { slots: unknown[] }).slots.length };
}

// ---------- Bố cục ----------

/** Mọi lần mở màn Tìm việc ở ba cỡ iPhone: không tràn ngang, nút đủ 44px, ô nhập đủ 16px. */
async function layout(page: Page, testInfo: TestInfo, step: string, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  for (const width of [375, 390, 440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))));
    const found = await page.evaluate(() => {
      const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest(".visually-hidden"); };
      const label = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 30);
      const small = [...document.querySelectorAll("button, label.jobs__chip")].filter(shown)
        .filter((el) => el.getBoundingClientRect().height < 44).map((el) => `${label(el)} (${Math.round(el.getBoundingClientRect().height)}px)`);
      const fields = [...document.querySelectorAll("input:not([type=checkbox]):not([type=file]), textarea, select")].filter(shown)
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).map(label);
      return { scrollWidth: document.documentElement.scrollWidth, small, fields };
    });
    expect(found, `${step} ${scheme} ${width}px`).toEqual({ scrollWidth: width, small: [], fields: [] });
    await page.screenshot({ path: testInfo.outputPath(`${step}-${scheme}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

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
    await expect(an.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
    await layout(an, testInfo, "ai", "light");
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
    await an.getByRole("button", { name: "Lưu CV" }).click();
    await expect(an.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    await expect(an.getByRole("alert")).toHaveText("AI trả lời chưa đúng khuôn, bấm Thử lại.");
    expect((await slotsOf(an)).count).toBe(before + 1); // thêm đúng ô CV
    await an.getByRole("button", { name: "Thử lại" }).click();
    await expect(an.getByRole("alert")).toHaveText("AI trả lời chưa đúng khuôn, bấm Thử lại.");
    await expect(an.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    // Lần đầu và lần thử lại đều hỏng: server vẫn chỉ có ô AI và ô CV, không có ô hồ sơ.
    expect((await slotsOf(an)).count).toBe(before + 1);
  });

  test("AI trả hồ sơ: thấy tóm tắt và hồ sơ gọn, sửa chức danh, lưu", async ({}, testInfo) => {
    fake.broken = false;
    await an.getByRole("button", { name: "Thử lại" }).click();
    await expect(an.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();
    await expect(an.getByLabel("Tóm tắt về bạn")).toHaveValue(ANALYSIS.summary);
    await expect(an.getByLabel("Chức danh muốn tìm")).toHaveValue("Backend Developer, QA Engineer");
    await expect(an.getByLabel("Kỹ năng")).toHaveValue("TypeScript, BIMATKYNANG");
    await expect(an.getByLabel("Nơi muốn làm việc")).toHaveValue("BIMATVUNG");
    await layout(an, testInfo, "profile", "light");
    await an.getByLabel("Chức danh muốn tìm").fill(TITLES);
    const before = (await slotsOf(an)).count;
    await an.getByRole("button", { name: "Lưu và tiếp tục" }).click();
    await expect(an.getByRole("heading", { name: "Hỏi thêm" })).toBeVisible();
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
    await expect(an.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
    await expect(an.getByText(TITLES)).toBeVisible();
    await layout(an, testInfo, "overview", "light");
  });

  test("tải lại trang: hồ sơ, CV và câu trả lời còn nguyên", async () => {
    await an.reload();
    await expect(an.getByRole("heading", { name: "Chào An Tìm Việc" })).toBeVisible();
    await openJobs(an);
    await expect(an.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
    await expect(an.getByText(TITLES)).toBeVisible();
    await expect(an.getByText(ANALYSIS.summary)).toBeVisible();
    // Câu trả lời và CV không hiện trên màn tổng quan; mở "Hỏi thêm" thì app giải mã chúng và đưa vào lời nhắn cho AI.
    fake.calls.length = 0;
    await an.getByRole("button", { name: "Hỏi thêm" }).click();
    await expect(an.getByRole("heading", { name: "Câu hỏi thứ 3: bạn tự hào về điều gì?" })).toBeVisible();
    const sent = fake.calls.at(-1)!.raw;
    for (const text of [CV, ...ANSWERS]) expect(sent).toContain(JSON.stringify(text).slice(1, -1));
    await an.getByRole("button", { name: "Đủ rồi" }).click();
    await expect(an.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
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
    await an.getByRole("button", { name: "Hỏi thêm" }).click();
    await expect(an.getByRole("heading", { name: /^Câu hỏi thứ 3/ })).toBeVisible();
    await layout(an, testInfo, "ask", "dark");
    await an.getByRole("button", { name: "Đủ rồi" }).click();
    await expect(an.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
    await an.emulateMedia({ colorScheme: "light" });
  });

  test("Sửa CV từ màn tổng quan: không đổi gì thì về thẳng; đổi thì AI phân tích lại, xem và sửa trước khi lưu", async () => {
    await an.getByRole("button", { name: "Sửa CV" }).click();
    await expect(an.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
    await expect(cvBox(an)).toHaveValue(CV);
    fake.calls.length = 0;
    await an.getByRole("button", { name: "Lưu CV" }).click();
    await expect(an.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
    expect(fake.calls).toHaveLength(0); // CV y như cũ: không gửi lại cho AI

    await an.getByRole("button", { name: "Sửa CV" }).click();
    await cvBox(an).fill(`${CV} Thêm BIMATCV Rust.`);
    await an.getByRole("button", { name: "Lưu CV" }).click();
    await expect(an.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();
    expect(fake.calls.at(-1)!.raw).toContain("Thêm BIMATCV Rust.");
    // Phân tích mới đè chức danh đã sửa: người dùng thấy và sửa lại trước khi lưu, không bị lưu ngầm.
    await expect(an.getByLabel("Chức danh muốn tìm")).toHaveValue("Backend Developer, QA Engineer");
    await an.getByLabel("Chức danh muốn tìm").fill(TITLES);
    await an.getByRole("button", { name: "Lưu và tiếp tục" }).click();
    await expect(an.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
    await expect(an.getByText(TITLES)).toBeVisible();

    // Đổi CV rồi quay lại giữa chừng: hồ sơ cũ còn nguyên.
    await an.getByRole("button", { name: "Sửa CV" }).click();
    await cvBox(an).fill(CV);
    await an.getByRole("button", { name: "Lưu CV" }).click();
    await expect(an.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();
    await an.getByRole("button", { name: "Quay lại" }).click();
    await expect(an.getByText(TITLES)).toBeVisible();
  });

  test("đổi máy: máy 2 vào bằng mã khôi phục, thấy đủ dữ liệu, token chỉ hiện 4 ký tự cuối", async ({ browser }) => {
    const second = await secondDevice(browser, anCode, "An Tìm Việc");
    await openJobs(second.page);
    await expect(second.page.getByText("Đã trả lời 2/8 câu hỏi thêm.")).toBeVisible();
    await expect(second.page.getByText(TITLES)).toBeVisible();
    await expect(second.page.getByText(ANALYSIS.summary)).toBeVisible();
    await second.page.getByRole("button", { name: "Đổi AI" }).click();
    await expect(second.page.getByLabel("Địa chỉ AI")).toHaveValue(AI_URL);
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
    await expect(second.page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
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
    await connectAi(one);
    await cvBox(one).fill("CV ban đầu của Lan");
    await one.getByRole("button", { name: "Lưu CV" }).click();
    await expect(one.getByRole("alert")).toHaveText("AI trả lời chưa đúng khuôn, bấm Thử lại.");
    await one.getByRole("button", { name: "Sửa CV" }).click();
    await expect(one.getByRole("heading", { name: "CV của bạn" })).toBeVisible();

    // 20.000 chữ vẫn trong giới hạn chữ, nhưng chữ có dấu 3 byte nên 60 KB vượt chỗ lưu của ô.
    await cvBox(one).fill("ệ".repeat(20_000));
    await expect(one.getByText("20.000/20.000")).toBeVisible();
    const save = one.getByRole("button", { name: "Lưu CV" });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(one.getByRole("alert")).toContainText("quá lớn");
    await expect(one.getByText("chữ có dấu chiếm nhiều chỗ hơn")).toBeVisible();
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
    await expect(one.getByText("quá lớn")).toHaveCount(0);
  });

  test("máy khác đổi CV: máy 1 thấy bản của máy 2 chứ không ghi đè, rồi lưu tiếp được", async ({ browser }) => {
    // Mỗi tài khoản một phiên: máy 2 vào thì máy 1 mất phiên. Chép cookie phiên sang máy 1 để cả hai cùng đăng nhập,
    // đúng tình huống mà lớp dữ liệu phải chịu được (hai nơi cùng mở một tài khoản).
    two = await secondDevice(browser, lanCode, "Lan Hai Máy");
    await one.context().addCookies(await two.page.context().cookies());
    two.fake.broken = true;
    await openJobs(two.page);
    await expect(two.page.getByRole("alert")).toHaveText("AI trả lời chưa đúng khuôn, bấm Thử lại.");
    await two.page.getByRole("button", { name: "Sửa CV" }).click();
    await expect(cvBox(two.page)).toHaveValue("CV ban đầu của Lan");
    await cvBox(two.page).fill("CV mới từ máy 2");
    await two.page.getByRole("button", { name: "Lưu CV" }).click();
    await expect(two.page.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();

    // Máy 1 vẫn đang mở ô CV với bản cũ.
    await expect(cvBox(one)).toHaveValue("CV ban đầu của Lan");
    await cvBox(one).fill("CV Lan sửa ở máy 1");
    await one.getByRole("button", { name: "Lưu CV" }).click();
    await expect(one.getByRole("alert")).toContainText("Máy khác vừa đổi phần này");
    await expect(cvBox(one)).toHaveValue("CV mới từ máy 2"); // bản của máy 2, không phải chữ vừa gõ ở máy 1
    await expect(one.getByText("Dữ liệu đã đổi ở máy khác")).toHaveCount(0);
    await expect(one.getByRole("heading", { name: "CV của bạn" })).toBeVisible();

    // Sửa trên bản của máy 2 rồi lưu: thành công, lời báo biến mất.
    await cvBox(one).fill("CV mới từ máy 2, thêm ở máy 1");
    await one.getByRole("button", { name: "Lưu CV" }).click();
    await expect(one.getByRole("heading", { name: "Phân tích CV" })).toBeVisible();
    await expect(one.getByText("Máy khác vừa đổi phần này")).toHaveCount(0);

    // Server giữ bản dựng trên CV của máy 2: máy 2 tải lại trang rồi đọc từ server. (Máy 1 mất passkey khi máy 2 khôi phục
    // bằng mã, nên không tải lại được nếu không nhập mã; việc đó đã có ở flow.spec.ts.)
    await two.page.reload();
    await openJobs(two.page);
    await two.page.getByRole("button", { name: "Sửa CV" }).click();
    await expect(cvBox(two.page)).toHaveValue("CV mới từ máy 2, thêm ở máy 1");
  });

  test("máy khác đổi hồ sơ: máy 1 thấy chức danh của máy 2, lưu tiếp thì giữ cả hai phần", async () => {
    // Máy 1 đang ở màn phân tích (AI vừa hỏng): cho AI chạy được, lưu hồ sơ, rồi mở sửa hồ sơ.
    oneFake.broken = false;
    await one.getByRole("button", { name: "Thử lại" }).click();
    await expect(one.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();
    await one.getByRole("button", { name: "Lưu và tiếp tục" }).click();
    await expect(one.getByText("Đã trả lời 0/8 câu hỏi thêm.")).toBeVisible();

    await one.getByRole("button", { name: "Sửa hồ sơ" }).click();
    await expect(one.getByRole("heading", { name: "Sửa hồ sơ" })).toBeVisible();

    await two.page.reload();
    await openJobs(two.page);
    await two.page.getByRole("button", { name: "Sửa hồ sơ" }).click();
    await two.page.getByLabel("Chức danh muốn tìm").fill("Chức danh máy 2");
    await two.page.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(two.page.getByText("Chức danh máy 2")).toBeVisible();

    await one.getByLabel("Chức danh muốn tìm").fill("Chức danh máy 1");
    await one.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(one.getByRole("alert")).toContainText("Máy khác vừa đổi phần này");
    await expect(one.getByLabel("Chức danh muốn tìm")).toHaveValue("Chức danh máy 2");
    await one.getByLabel("Kỹ năng").fill("Rust");
    await one.getByRole("button", { name: "Lưu hồ sơ" }).click();
    await expect(one.getByText("Chức danh máy 2")).toBeVisible();
    await expect(one.getByText("Rust")).toBeVisible();

    await two.page.reload();
    await openJobs(two.page);
    await expect(two.page.getByText("Chức danh máy 2")).toBeVisible();
    await expect(two.page.getByText("Rust")).toBeVisible();
    await two.page.context().close();
  });
});

// ---------- Một icon Ứng dụng: Học và Tìm việc ở sau nó ----------

/** Bảng "Ứng dụng" đang mở: đúng hai lựa chọn, mỗi lựa chọn là nút cao ≥ 44px và nằm trọn trong màn. */
async function expectAppsSheet(page: Page, width: number) {
  const sheet = page.getByRole("dialog", { name: "Ứng dụng" });
  await expect(sheet).toBeVisible();
  // Chờ bảng trượt lên xong rồi mới đo và chụp, không ngủ theo mili giây.
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const choices = sheet.locator("button:not([aria-label=\"Đóng\"])");
  await expect(choices).toHaveCount(2);
  await expect(choices.nth(0)).toHaveText(/^Học tiếng Đức/);
  await expect(choices.nth(1)).toHaveText(/^Tìm việc/);
  for (const choice of await choices.all()) {
    const box = (await choice.boundingBox())!;
    expect(box.height, `${width}px`).toBeGreaterThanOrEqual(44);
    expect(box.x, `${width}px`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${width}px`).toBeLessThanOrEqual(width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  return sheet;
}

test("đầu màn chat: một nút Ứng dụng, đầu màn đối xứng, bảng chọn Học và Tìm việc", async ({ browser }, testInfo) => {
  const cu = (await phone(browser, false)).page;
  const dung = (await phone(browser, false)).page;
  const name = "Nguyễn Thị Thùy Linh";
  await signUp(cu, "Cụ Bí Danh");
  await signUp(dung, name);
  await cu.getByRole("button", { name: /^Tôi mời/ }).click();
  await cu.getByRole("button", { name: "Tạo mã mời" }).click();
  const code = (await cu.getByTestId("invite-code").textContent())!;
  await dung.getByRole("button", { name: /^Tôi được mời/ }).click();
  await dung.getByLabel("Hoặc dán mã").fill(code);
  await dung.getByRole("button", { name: "Tiếp tục" }).click();
  await cu.getByRole("button", { name: "Giống nhau" }).click();
  await dung.getByRole("button", { name: "Giống nhau" }).click();
  await expect(cu.getByRole("heading", { name })).toBeVisible();

  // Hai nút riêng của Học và Việc không còn ở đầu màn.
  await expect(cu.getByRole("button", { name: /^(Học|Việc)/ })).toHaveCount(0);

  for (const scheme of ["light", "dark"] as const) {
    await cu.emulateMedia({ colorScheme: scheme });
    for (const width of [375, 440]) {
      await cu.setViewportSize({ width, height: 844 });
      await cu.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))));
      const header = cu.locator(".chat__header");
      const apps = cu.getByRole("button", { name: /^Ứng dụng/ });
      const settings = cu.getByRole("button", { name: "Cài đặt" });
      await expect(apps).toHaveCount(1);
      const [appsBox, settingsBox, stageBox] = await Promise.all([apps.boundingBox(), settings.boundingBox(), cu.locator(".stage").boundingBox()]);
      for (const box of [appsBox!, settingsBox!]) {
        expect(box.height, `${width}px`).toBeGreaterThanOrEqual(44);
        expect(box.width, `${width}px`).toBeGreaterThanOrEqual(44);
      }
      expect(await cu.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await header.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

      // Đối xứng: cụm ảnh đại diện nằm giữa màn, hai nút cách hai mép bằng nhau.
      expect(Math.abs(stageBox!.x + stageBox!.width / 2 - width / 2), `tâm cụm ảnh đại diện ở ${width}px`).toBeLessThanOrEqual(2);
      expect(Math.abs(appsBox!.x - (width - settingsBox!.x - settingsBox!.width)), `hai nút cách mép ở ${width}px`).toBeLessThanOrEqual(2);

      // Tên nằm giữa hai nút, không đè lên nút nào, và nếu bị cắt thì cắt bằng dấu "…" chứ không mất hẳn.
      const title = cu.locator(".stage h1");
      const titleBox = (await title.boundingBox())!;
      expect(titleBox.x).toBeGreaterThanOrEqual(appsBox!.x + appsBox!.width);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(settingsBox!.x);
      expect(titleBox.width).toBeGreaterThanOrEqual(100);
      if (!(await title.evaluate((el) => el.scrollWidth <= el.clientWidth))) expect(await title.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");
      if (width === 375) await cu.screenshot({ path: testInfo.outputPath(`chat-header-${scheme}-375.png`), clip: { x: 0, y: 0, width, height: 120 } });

      await apps.click();
      await expectAppsSheet(cu, width);
      if (width === 375) await cu.screenshot({ path: testInfo.outputPath(`apps-sheet-${scheme}-375.png`) });
      await cu.getByRole("dialog", { name: "Ứng dụng" }).getByRole("button", { name: "Đóng" }).click();
      await expect(cu.getByRole("dialog")).toHaveCount(0);
    }
  }
  await cu.emulateMedia({ colorScheme: "light" });
  await cu.setViewportSize({ width: 390, height: 844 });

  // Chọn Tìm việc mở đúng màn rồi quay lại chat; chọn Học cũng vậy.
  await openApp(cu, "Tìm việc");
  await expect(cu.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  await cu.getByRole("button", { name: "Quay lại" }).click();
  await expect(cu.getByRole("heading", { name })).toBeVisible();
  await openApp(cu, "Học tiếng Đức");
  await expect(cu.getByRole("heading", { name: /^Học / })).toBeVisible();
  await cu.getByRole("button", { name: "Quay lại" }).click();
  await expect(cu.getByRole("heading", { name })).toBeVisible();
  await cu.context().close();
  await dung.context().close();
});

test("màn chính: một dòng Học và Tìm việc mở bảng chọn, chọn được cả hai", async ({ browser }, testInfo) => {
  const page = (await phone(browser, false)).page;
  await signUp(page, "Nam Màn Chính");
  await expect(page.getByRole("button", { name: /^(Học tiếng Đức|Tìm việc)/ })).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [375, 440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole("button", { name: "Học và Tìm việc" }).click();
      await expectAppsSheet(page, width);
      if (width === 375) await page.screenshot({ path: testInfo.outputPath(`home-apps-sheet-${scheme}-375.png`) });
      await page.getByRole("dialog", { name: "Ứng dụng" }).getByRole("button", { name: "Đóng" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  }
  await page.emulateMedia({ colorScheme: "light" });

  await openApp(page, "Học tiếng Đức");
  await expect(page.getByRole("heading", { name: /^Học / })).toBeVisible();
  await page.getByRole("button", { name: "Quay lại" }).click();
  await expect(page.getByRole("heading", { name: "Chào Nam Màn Chính" })).toBeVisible();
  await openApp(page, "Tìm việc");
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  await page.context().close();
});

// ---------- Lối ra khi AI hỏng mãi, và khi máy không đọc được dữ liệu ----------

test("AI luôn từ chối token: ở bước phân tích và bước hỏi vẫn có Đổi AI, và Đủ rồi thoát được bước hỏi", async ({ browser }, testInfo) => {
  const { page, fake } = await phone(browser);
  await signUp(page, "Minh AI Hỏng");
  await openJobs(page);
  await connectAi(page);
  const denied = "AI từ chối token này. Kiểm tra token và quyền của nó.";

  // Bước phân tích: Thử lại không bao giờ được, nên phải có Đổi AI.
  fake.denied = true;
  await cvBox(page).fill(CV);
  await page.getByRole("button", { name: "Lưu CV" }).click();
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
  await expect(page.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();

  // Bước hỏi: AI hỏng ngay câu đầu. Không được treo ở "AI đang nghĩ".
  fake.denied = true;
  await page.getByRole("button", { name: "Lưu và tiếp tục" }).click();
  await expect(page.getByRole("heading", { name: "Hỏi thêm" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText(denied);
  await expect(page.getByText("Chưa lấy được câu hỏi.")).toBeVisible();
  await layout(page, testInfo, "ask-denied", "light");
  await layout(page, testInfo, "ask-denied", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: "Đổi AI" }).click();
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  await page.getByRole("button", { name: "Quay lại" }).click();
  // Quay lại đúng bước hỏi; AI vẫn hỏng, nên bấm Đủ rồi để xong mà không cần câu nào.
  await expect(page.getByRole("heading", { name: "Hỏi thêm" })).toBeVisible();
  await expect(page.getByText("Chưa lấy được câu hỏi.")).toBeVisible();
  await page.getByRole("button", { name: "Đủ rồi" }).click();
  await expect(page.getByText("Đã trả lời 0/8 câu hỏi thêm.")).toBeVisible();
  await page.context().close();
});

test("máy không đọc được dữ liệu: không ghi gì, nhưng xóa được sau khi hỏi lại, rồi bắt đầu lại", async ({ browser, baseURL }, testInfo) => {
  const { page } = await phone(browser);
  await signUp(page, "Hà Ô Hỏng");
  await openJobs(page);
  await connectAi(page);
  await cvBox(page).fill(CV);
  await page.getByRole("button", { name: "Lưu CV" }).click();
  await expect(page.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();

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
  await expect(page.getByRole("alert")).toHaveText("Không đọc được dữ liệu Tìm việc trên máy này. Dữ liệu trên server vẫn nguyên.");
  await layout(page, testInfo, "unreadable", "light");

  // Hỏi lại trước khi xóa, và nói rõ là không khôi phục được. Bấm Không thì chưa mất gì.
  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await expect(page.getByRole("heading", { name: "Xóa dữ liệu Tìm việc?" })).toBeVisible();
  await expect(page.getByText("Không khôi phục được.", { exact: false })).toBeVisible();
  await expect(page.getByText("không cho bạn xem lại trước khi xóa", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Không" }).click();
  await expect(page.getByRole("alert")).toHaveText("Không đọc được dữ liệu Tìm việc trên máy này. Dữ liệu trên server vẫn nguyên.");
  expect((await slotsOf(page)).count).toBe(2);

  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  expect((await slotsOf(page)).count).toBe(0);
  // Bắt đầu lại được: ô mới ghi bằng khóa của máy này và đọc lại được sau khi tải lại trang.
  await connectAi(page);
  await page.reload();
  await openJobs(page);
  await expect(page.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
  await page.context().close();
});
