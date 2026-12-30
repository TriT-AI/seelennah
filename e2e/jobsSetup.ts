// Bước chung của e2e Tìm việc: AI giả, tạo máy và tài khoản, nối AI, dựng hồ sơ, dò server, kiểm bố cục.
// Tách từ jobs.spec.ts để jobs-search.spec.ts dùng lại; không đổi hành vi.
import { type Browser, type Page, type TestInfo, expect } from "@playwright/test";
import { haveAccount, keepCode, newPhone, openApp } from "./phone";

export const IP_BASE = 100; // dải địa chỉ mạng giả riêng, không đụng flow.spec.ts
export const HANOI = { latitude: 21.0285, longitude: 105.8542 };

export const TOKEN = "sk-test-SEELENNAH-FAKE-1234";
export const AI_URL = "https://ai.example.test/v1";
export const CV = "Nguyễn Bí Mật. Lập trình viên backend, TypeScript và SQL. Làm tại CongTyBIMATCV từ 2019 đến 2023, tại Berlin.";
export const TITLES = "Kỹ sư BIMATCHUCDANH, QA Engineer";
export const ANSWERS = ["BIMATTRALOI một: tôi tự hào về hệ thống thanh toán.", "BIMATTRALOI hai: tôi muốn làm việc nhóm nhỏ."];
// Mỗi phần của hồ sơ AI trả về có một dấu riêng (BIMATTOMTAT, BIMATKYNANG, BIMATVUNG): lọt phần nào thì biết ngay phần đó.
export const SECRETS = [
  "sk-test", "SEELENNAH-FAKE", "ai.example.test", "BIMATCV", "BIMATCHUCDANH", "BIMATTRALOI", "Backend Developer", "thanh toán", "Nguyễn Bí Mật",
  "BIMATTOMTAT", "BIMATKYNANG", "BIMATVUNG",
];

// ---------- AI giả ----------

export type Call = { url: string; headers: Record<string, string>; raw: string };
export type FakeAi = {
  broken: boolean; noQuestions: boolean;
  /** Nhà cung cấp từ chối token (401), như khi token bị thu hồi: server báo lại 502 ai_auth. Thử lại bao nhiêu cũng vậy. */
  denied: boolean;
  calls: Call[]; /** Mọi lần gọi từ đầu tới giờ; `calls` thì test được phép xóa. */ all: Call[];
};

export const ANALYSIS = {
  summary: "Lập trình viên backend BIMATTOMTAT ba năm kinh nghiệm, quen TypeScript và SQL.",
  profile: {
    titles: ["Backend Developer", "QA Engineer"], skills: ["TypeScript", "BIMATKYNANG"], regions: ["BIMATVUNG"],
    languages: { de: "B1", en: "C1" }, seniority: "mid", contract: ["vollzeit"], remote: "hybrid", salaryMin: 55000, workAuth: "yes",
  },
};

/** Trả lời đúng khuôn mà src/jobs/prompts.ts đọc được; `broken` thì trả JSON cụt, để thử đường lỗi. */
export async function fakeAi(page: Page): Promise<FakeAi> {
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

export async function phone(browser: Browser, ai = true, ipBase = IP_BASE) {
  const page = await newPhone(browser, HANOI, ipBase);
  await page.setViewportSize({ width: 390, height: 844 });
  return { page, fake: ai ? await fakeAi(page) : null! };
}

export async function signUp(page: Page, name: string): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill(name);
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  const code = await keepCode(page);
  await expect(page.getByRole("heading", { name: `Chào ${name}` })).toBeVisible();
  return code;
}

/** Máy thứ hai của cùng tài khoản, vào bằng mã khôi phục (cách flow.spec.ts làm). */
export async function secondDevice(browser: Browser, code: string, name: string) {
  const second = await phone(browser);
  await second.page.goto("/");
  await haveAccount(second.page, "Mã khôi phục");
  await second.page.getByLabel("Mã khôi phục").fill(code);
  await second.page.getByRole("button", { name: "Khôi phục" }).click();
  await second.page.getByRole("button", { name: "Tạo passkey" }).click();
  await expect(second.page.getByRole("heading", { name: `Chào ${name}` })).toBeVisible();
  return second;
}

export const openJobs = (page: Page) => openApp(page, "Tìm việc");

/** Tab Việc mở ở ô tìm; hồ sơ là một lối riêng, và chỉ được hỏi khi cần. */
export const atSearch = (page: Page) => expect(page.getByRole("button", { name: "Tìm", exact: true })).toBeVisible();
export const openMe = async (page: Page) => {
  await page.getByRole("button", { name: "Hồ sơ của bạn" }).click();
  await expect(page.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();
};
export const startSetup = async (page: Page) => {
  await openMe(page);
  await page.getByRole("button", { name: /^(Tạo|Làm tiếp) hồ sơ$/ }).click();
};
export const back = (page: Page) => page.getByRole("button", { name: "Quay lại" }).click();

export async function connectAi(page: Page) {
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toBeVisible();
  await page.getByRole("button", { name: "Nơi khác" }).click();
  await page.getByLabel("AI Base URL").fill(AI_URL);
  await page.getByLabel("Token").fill(TOKEN);
  await page.getByLabel("Tên model").fill("model-gia");
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  await expect(page.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
}

export const cvBox = (page: Page) => page.getByLabel("Nội dung CV");

/** Những gì máy chủ giữ cho người dùng này, gộp thành một chuỗi để dò chữ. */
export async function slotsOf(page: Page): Promise<{ text: string; count: number }> {
  const res = await page.request.get("/api/jobs/slots");
  expect(res.ok()).toBe(true);
  const text = await res.text();
  return { text, count: (JSON.parse(text) as { slots: unknown[] }).slots.length };
}

// ---------- Bố cục ----------

/** Mọi lần mở màn Tìm việc ở ba cỡ iPhone: không tràn ngang, nút đủ 44px, ô nhập đủ 16px. */
export async function layout(page: Page, testInfo: TestInfo, step: string, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  for (const width of [375, 390, 440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))));
    const found = await page.evaluate(() => {
      const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest(".visually-hidden"); };
      const label = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 30);
      const small = [...document.querySelectorAll("button, label.jobs__chip, a.jobs__open, a.jobs__link")].filter(shown)
        .filter((el) => el.getBoundingClientRect().height < 44).map((el) => `${label(el)} (${Math.round(el.getBoundingClientRect().height)}px)`);
      const fields = [...document.querySelectorAll("input:not([type=checkbox]):not([type=file]), textarea, select")].filter(shown)
        .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16).map(label);
      // Thanh tab phải nằm trọn trong màn. Playwright tự cuộn tới nút rồi mới bấm, nên bấm được chưa chứng minh là người dùng thấy nó.
      const bar = document.querySelector(".tabbar")?.getBoundingClientRect();
      const tabs = bar && bar.height > 0 ? Math.round(bar.bottom) - innerHeight : 0;
      return { scrollWidth: document.documentElement.scrollWidth, small, fields, tabs };
    });
    expect(found, `${step} ${scheme} ${width}px`).toEqual({ scrollWidth: width, small: [], fields: [], tabs: 0 });
    await page.screenshot({ path: testInfo.outputPath(`${step}-${scheme}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

/**
 * Từ màn chào tới màn gốc Tìm việc với hồ sơ đã có (AI giả trả ANALYSIS, không hỏi thêm câu nào).
 * Trả mã khôi phục của tài khoản mới.
 */
export async function toOverview(page: Page, fake: FakeAi, name: string): Promise<string> {
  const code = await signUp(page, name);
  await openJobs(page);
  await startSetup(page);
  await connectAi(page);
  await cvBox(page).fill(CV);
  fake.noQuestions = true;
  await page.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  await expect(page.getByRole("heading", { name: "Kiểm tra hồ sơ" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu và tiếp tục" }).click();
  await page.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByText("Kể thêm 3 chuyện để thư hay hơn.")).toBeVisible();
  await back(page);
  await atSearch(page);
  return code;
}
