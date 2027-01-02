import { type Route, type Page, expect, test } from "@playwright/test";
import { CV, type FakeAi, atSearch, back, connectAi, cvBox, layout, openJobs, openMe, phone, secondDevice, signUp, slotsOf, toOverview } from "./jobsSetup";
import { tab } from "./phone";

// Tìm việc và bảng theo dõi. POST /api/jobs/search bị giả ngay trong trình duyệt (page.route), như PR 1 giả /api/ai:
// test không bao giờ gọi nguồn thật (npm run preview:test đặt JOBS_SOURCES=none), và tự quyết server "trả" gì, kể cả tin độc.

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const IP_BASE = 160; // dải địa chỉ mạng giả riêng, không đụng flow.spec.ts và jobs.spec.ts
const NAME = "Lan Tìm Tin";
const BASE = "https://www.arbeitnow.com/jobs/companies/bimatcongty";
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

type RawAd = Record<string, unknown>;
const ad = (id: string, over: RawAd = {}): RawAd => ({
  id: `arbeitnow:${id}`, source: "arbeitnow", title: `Tin ${id}`, company: "Haus GmbH", location: "Berlin", remote: false,
  url: `${BASE}/${id}`, posted: YESTERDAY, tags: ["IT"], text: "Mô tả ngắn của tin.", ...over,
});

const LIKED = ad("liked", { title: "BIMATTINQUANTAM Entwickler", company: "BIMATCONGTYA", text: "Dòng một.\nDòng hai." });
const SKIPPED = ad("skipped", { title: "BIMATTINBOQUA Tester", company: "BIMATCONGTYB" });
const PLAIN = ad("plain", { title: "Frontend Entwickler (m/w/d)", remote: true });
const MAIN = [LIKED, SKIPPED, PLAIN];

// Tin độc: mỗi tin là một thủ đoạn của người đăng tin. Server (giả) trả nguyên xi; máy phải tự bảo vệ.
const IMG_TITLE = "<img src=x onerror=window.__pwned=1>";
const SCRIPT_TEXT = "<script>window.__pwned=1</script>";
const POISON = [
  ad("img", { title: IMG_TITLE }),
  ad("script", { title: "Tin chứa script", text: SCRIPT_TEXT }),
  ad("js", { title: "TIN-LINK-JAVASCRIPT", url: "javascript:window.__pwned=1" }),
  ad("rlo", { title: "TIN-KY-TU-DAO-CHIEU", company: "Evil‮Firma" }),
  ad("adzuna", { id: "adzuna:az-1", source: "adzuna", title: "Tin từ Adzuna", url: "https://www.adzuna.de/details/az-1" }),
  ad("company", { id: "company:personio.codecentric.77", source: "company", title: "Tin từ công ty", url: "https://codecentric.jobs.personio.de/job/77" }),
  ad("fake", { id: "company:personio.codecentric.78", source: "company", title: "TIN-CONG-TY-GIA", url: "https://jobs.personio.de.evil.test/job/78" }),
];

type Search = { bodies: unknown[]; reply: { status: number; json: unknown } };
const sources = [{ source: "arbeitnow", state: "fresh", fetchedAt: Date.now() }];
const ok = (ads: RawAd[], status: unknown[] = sources) => ({ status: 200, json: { ads, sources: status } });

async function fakeSearch(page: Page): Promise<Search> {
  const search: Search = { bodies: [], reply: ok(MAIN) };
  await page.route("**/api/jobs/search", async (route) => {
    search.bodies.push(JSON.parse(route.request().postData() ?? "null"));
    await route.fulfill(search.reply);
  });
  return search;
}

const card = (page: Page, title: string) => page.locator("article", { has: page.getByRole("heading", { name: title }) });
/** Chạm thẻ để mở chi tiết: từ đây `card` là thẻ ở màn chi tiết (danh sách đang ẩn). */
const openAd = async (page: Page, title: string) => {
  await card(page, title).getByRole("button", { name: title }).click();
  await expect(page.getByRole("heading", { name: "Chi tiết tin" })).toBeVisible();
};
const searchButton = (page: Page) => page.getByRole("button", { name: "Tìm", exact: true });
async function reopenJobs(page: Page) {
  await page.reload();
  await expect(page.getByRole("heading", { name: `Chào ${NAME}` })).toBeVisible();
  await openJobs(page);
  await atSearch(page);
}

// Mối đe dọa: bỏ bước hồ sơ đi thì app có gửi thừa gì cho server không, và người dùng có biết lúc nào dữ liệu đi tới AI không?
test("người mới: ba chạm là thấy tin, server chỉ nhận ba trường; bấm Soạn mới hỏi AI, xong quay lại đúng tin", async ({ browser }, testInfo) => {
  const { page, fake: ai } = await phone(browser, true, IP_BASE + 20);
  await signUp(page, "Mới Tinh");
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() !== "GET") sent.push(`${new URL(r.url()).pathname} ${r.postData() ?? ""}`); });
  const first = await fakeSearch(page);
  await openJobs(page); // chạm 1
  await atSearch(page);
  await expect(page.getByRole("heading", { name: "Kết nối AI" })).toHaveCount(0);
  await layout(page, testInfo, "search-new", "light");
  await page.getByLabel("Chức danh muốn tìm").locator("visible=true").click(); // chạm 2
  await page.keyboard.type("Backend Developer");
  await searchButton(page).click(); // chạm 3
  await expect(page.getByRole("heading", { name: "3 tin" })).toBeInViewport();
  await expect(card(page, LIKED.title as string).getByRole("heading")).toBeInViewport(); // không phải cuộn mới thấy tin đầu
  expect(first.bodies).toEqual([{ title: "Backend Developer", region: "", remoteOnly: false }]);
  expect(sent.filter((s) => !s.startsWith("/api/backup "))).toEqual([`/api/jobs/search ${JSON.stringify(first.bodies[0])}`]); // không lời gọi nào khác, nhất là /api/ai

  // Lưu tin không cần hồ sơ.
  await card(page, PLAIN.title as string).getByRole("button", { name: "Quan tâm" }).click();
  await expect(page.getByRole("button", { name: "Đang theo dõi (1)" })).toBeVisible();
  // Sang Chat rồi quay lại: danh sách còn nguyên, không phải tìm lại.
  await tab(page, "Chat").click();
  await openJobs(page);
  await expect(page.getByRole("heading", { name: "3 tin" })).toBeVisible();
  expect(first.bodies).toHaveLength(1);

  // Soạn: lúc này mới hỏi AI và CV. Bỏ giữa chừng thì về đúng danh sách.
  await openAd(page, LIKED.title as string);
  await page.getByRole("button", { name: "Soạn CV và thư cho tin này" }).click();
  await expect(page.getByText("Làm một lần, xong quay lại đúng tin này.")).toBeVisible();
  await layout(page, testInfo, "ai-why", "light");
  await back(page);
  await expect(page.getByRole("heading", { name: "Chi tiết tin" })).toBeVisible();
  await page.getByRole("button", { name: "Soạn CV và thư cho tin này" }).click();
  expect(ai.calls).toHaveLength(0);
  await connectAi(page);
  await cvBox(page).fill(CV);
  ai.noQuestions = true;
  await page.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  await page.getByRole("button", { name: "Lưu và tiếp tục" }).click();
  await page.getByRole("button", { name: "Xong" }).click();
  await expect(page.getByRole("heading", { name: "Tin tuyển dụng" })).toBeVisible();
  await expect(page.getByPlaceholder("Dán tin tuyển dụng ở đây")).toHaveValue(/^BIMATTINQUANTAM Entwickler/);
  await back(page);
  await expect(card(page, LIKED.title as string).getByRole("button", { name: "Soạn CV và thư cho tin này" })).toBeVisible(); // đúng tin đã bấm
  await back(page);
  await expect(page.getByRole("heading", { name: "3 tin" })).toBeVisible();
  await page.context().close();
});

test("người mới bấm Xếp theo độ hợp: làm hồ sơ xong thì xếp luôn, chỉ hồ sơ gọn và tin đi tới AI", async ({ browser }) => {
  const { page, fake: ai } = await phone(browser, true, IP_BASE + 21);
  await signUp(page, "Mới Xếp Tin");
  await fakeSearch(page);
  await openJobs(page);
  await page.getByLabel("Chức danh muốn tìm").locator("visible=true").fill("Backend Developer");
  await searchButton(page).click();
  const prompts: string[] = [];
  await page.route("**/api/ai", async (route) => {
    const raw = route.request().postData() ?? "";
    if (!raw.includes("<ads>")) return route.fallback();
    prompts.push(raw);
    await route.fulfill({ json: { text: JSON.stringify({ scores: [{ ad: "a1", score: 61, reasons: [] }] }) } });
  });
  await page.getByRole("button", { name: "Xếp theo độ hợp" }).click();
  await connectAi(page);
  await cvBox(page).fill(CV);
  await page.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  await page.getByRole("button", { name: "Lưu và tiếp tục" }).click(); // xếp tin không cần kể chuyện
  await expect(page.getByText("Điểm AI: 61/100")).toBeVisible();
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).not.toContain("BIMATCV");
  expect(ai.calls.length).toBeGreaterThan(0);
  await page.context().close();
});

let an: Page, other: Page, fake: FakeAi, code: string, search: Search;
const dialogs: string[] = [];

test.beforeAll(async ({ browser }) => {
  ({ page: an, fake } = await phone(browser, true, IP_BASE));
  an.on("dialog", (dialog) => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  code = await toOverview(an, fake, NAME);
});

test("chưa giả gì: bấm Tìm thì thấy chưa có nguồn nào được bật (e2e không ra ngoài)", async () => {
  await expect(an.getByRole("button", { name: /^Đang theo dõi \(0\)$/ })).toBeVisible();
  await searchButton(an).click();
  await expect(an.getByRole("alert")).toHaveText("Chưa có nguồn tin nào được bật.");
});

test("nút chọn đúng chức danh của hồ sơ; thân gửi đi chỉ có chức danh, nơi và từ xa", async () => {
  search = await fakeSearch(an);
  await expect(an.getByRole("radio", { name: "Backend Developer" })).toBeChecked();
  await expect(an.getByRole("radio", { name: "QA Engineer" })).not.toBeChecked();
  // Nơi của hồ sơ được chọn sẵn; "Cả nước Đức" và "Cả EU" luôn có.
  await expect(an.getByRole("radio", { name: "BIMATVUNG" })).toBeChecked();
  await expect(an.getByRole("radio", { name: "Cả nước Đức" })).toBeVisible();
  await an.getByRole("radio", { name: "Cả EU" }).check();
  await expect(an.getByText("Hiện có tin ở Đức, Pháp, Hà Lan.")).toBeVisible();
  await searchButton(an).click();
  await expect.poll(() => (search.bodies.at(-1) as { region?: string } | undefined)?.region).toBe("EU");
  await an.getByRole("radio", { name: "BIMATVUNG" }).check();
  await an.getByRole("radio", { name: "QA Engineer" }).check();
  await expect(an.getByLabel("Chức danh muốn tìm").locator("visible=true")).toHaveValue("QA Engineer");
  await expect(an.getByText("Server chỉ nhận chức danh, nơi, từ xa để lọc, không lưu.")).toBeVisible();
  await searchButton(an).click();
  await expect(card(an, PLAIN.title as string)).toBeVisible();
  const body = search.bodies.at(-1) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(["region", "remoteOnly", "title"]);
  expect(body).toEqual({ title: "QA Engineer", region: "BIMATVUNG", remoteOnly: false });
  // Kỹ năng của hồ sơ (TypeScript, BIMATKYNANG) ở lại máy.
  expect(JSON.stringify(search.bodies)).not.toMatch(/TypeScript|BIMATKYNANG|BIMATTOMTAT|Nguyễn/);
  // Danh sách và từng tin đều nêu nguồn kèm link về Arbeitnow.com (điều khoản mục 11).
  const credit = an.getByRole("link", { name: "Arbeitnow.com" });
  await expect(credit).toHaveAttribute("href", "https://www.arbeitnow.com");
  await openAd(an, PLAIN.title as string);
  await expect(credit).toHaveAttribute("href", "https://www.arbeitnow.com");
  await back(an);
});

test("tin độc: chữ trơ, không gì chạy, tin có link hay ký tự xấu bị bỏ", async () => {
  const imgs = await an.locator("img").count();
  search.reply = ok(POISON);
  await searchButton(an).click();
  // Tiêu đề hiện đúng chữ, không thành thẻ.
  await expect(an.getByRole("heading", { name: IMG_TITLE })).toBeVisible();
  await openAd(an, "Tin chứa script");
  await expect(an.getByText(SCRIPT_TEXT)).toBeVisible();
  await back(an);
  expect(await an.locator("img").count()).toBe(imgs);
  expect(await an.locator("script:not([src])").evaluateAll((els) => els.filter((el) => el.textContent?.includes("__pwned")).length)).toBe(0);
  expect(await an.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();
  expect(dialogs).toEqual([]);
  // Link javascript: và ký tự đảo chiều: tin bị bỏ hẳn ở máy, không vẽ.
  await expect(an.getByText("TIN-LINK-JAVASCRIPT")).toHaveCount(0);
  await expect(an.getByText("TIN-KY-TU-DAO-CHIEU")).toHaveCount(0);
  await expect(an.getByText("TIN-CONG-TY-GIA")).toHaveCount(0);
  expect(await an.locator('a[href^="javascript:"]').count()).toBe(0);
});

test("link: Mở tin gốc an toàn; tin từ Adzuna có chữ ghi công Adzuna dẫn tới adzuna.de, đủ rộng để chạm", async () => {
  await openAd(an, IMG_TITLE);
  const open = card(an, IMG_TITLE).getByRole("link", { name: "Mở tin gốc" });
  await expect(open).toHaveAttribute("href", /^https:\/\/www\.arbeitnow\.com\//);
  await expect(open).toHaveAttribute("target", "_blank");
  expect(await open.getAttribute("rel")).toMatch(/noopener/);
  expect(await open.getAttribute("rel")).toMatch(/noreferrer/);
  await expect(open).toHaveAttribute("referrerpolicy", "no-referrer");

  await back(an);
  const credit = an.getByRole("link", { name: "Adzuna", exact: true });
  await expect(credit).toBeVisible();
  await expect(credit).toHaveAttribute("href", "https://www.adzuna.de");
  const box = (await credit.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(116);
  expect(box.height).toBeGreaterThanOrEqual(23);
  await openAd(an, "Tin từ Adzuna");
  await expect(an.getByRole("link", { name: "Mở tin gốc" })).toHaveAttribute("href", "https://www.adzuna.de/details/az-1");
  await expect(credit).toBeVisible();
  expect(await an.locator('img[src*="adzuna"]').count()).toBe(0); // chữ, không ảnh
  await back(an);

  // Tin thẳng từ công ty: link tới đúng trang của công ty, ghi nguồn bằng chữ.
  await expect(an.getByText("Trang tuyển dụng của công ty").locator("visible=true")).toBeVisible();
  await openAd(an, "Tin từ công ty");
  await expect(an.getByRole("link", { name: "Mở tin gốc" })).toHaveAttribute("href", "https://codecentric.jobs.personio.de/job/77");
  await back(an);
});

// Mối đe dọa: hãng biết người dùng tìm gì dù họ chưa bấm (app gọi trước, tải ảnh hay preload), hoặc link đưa đi chỗ khác.
test("hãng lớn: link mang chức danh đang tìm, và chưa bấm thì không có gì rời app", async () => {
  const outside: string[] = [];
  const watch = (r: { url(): string }) => { if (new URL(r.url()).hostname !== "localhost") outside.push(r.url()); };
  an.on("request", watch);
  await searchButton(an).click();
  const sap = an.getByRole("link", { name: "SAP", exact: true });
  await expect(sap).toBeVisible();
  const title = await an.getByLabel("Chức danh muốn tìm").locator("visible=true").inputValue();
  expect(new URL((await sap.getAttribute("href"))!).searchParams.get("search")).toBe(title.trim());
  await expect(sap).toHaveAttribute("referrerpolicy", "no-referrer");
  expect(await sap.getAttribute("rel")).toMatch(/noopener/);
  expect(outside).toEqual([]);
  an.off("request", watch);
});

test("Quan tâm một tin, Bỏ qua tin khác; tải lại vẫn còn, tin bỏ qua bị ẩn khi tìm lại", async () => {
  search.reply = ok(MAIN);
  await searchButton(an).click();
  await expect(card(an, "BIMATTINBOQUA Tester")).toBeVisible();
  await card(an, "BIMATTINQUANTAM Entwickler").getByRole("button", { name: "Quan tâm" }).click();
  await expect(card(an, "BIMATTINQUANTAM Entwickler").getByRole("button", { name: "Quan tâm" })).toHaveAttribute("aria-pressed", "true");
  await openAd(an, "BIMATTINBOQUA Tester");
  await an.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(an.getByRole("heading", { name: "Chi tiết tin" })).toHaveCount(0); // về danh sách
  await expect(card(an, "BIMATTINBOQUA Tester")).toHaveCount(0);
  // Bấm nhầm thì lấy lại được ngay, và trên server cũng về như cũ.
  await expect(an.getByRole("button", { name: "Hoàn tác" })).toBeInViewport({ ratio: 1 });
  await an.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(card(an, "BIMATTINBOQUA Tester")).toBeVisible();
  await expect(an.getByRole("button", { name: /^Đang theo dõi \(1\)$/ })).toBeVisible();
  await expect(an.getByRole("button", { name: "Hoàn tác" })).toHaveCount(0);
  await openAd(an, "BIMATTINBOQUA Tester");
  await an.getByRole("button", { name: "Bỏ qua" }).click();
  await expect(card(an, "BIMATTINBOQUA Tester")).toHaveCount(0);
  await expect(an.getByText("Đã ẩn 1 tin bạn bỏ qua")).toBeVisible();

  await reopenJobs(an);
  await expect(an.getByRole("button", { name: /^Đang theo dõi \(2\)$/ })).toBeVisible();
  await searchButton(an).click();
  await expect(card(an, "BIMATTINQUANTAM Entwickler")).toBeVisible();
  await expect(card(an, "BIMATTINBOQUA Tester")).toHaveCount(0);
  await expect(an.getByText("Đã ẩn 1 tin bạn bỏ qua")).toBeVisible();

  await an.getByRole("button", { name: /^Đang theo dõi/ }).click();
  await expect(an.getByRole("heading", { name: "Quan tâm (1)" })).toBeVisible();
  await expect(an.getByRole("heading", { name: "Bỏ qua (1)" })).toBeVisible();
  await expect(an.getByText("Chỉ máy bạn đọc được.")).toBeVisible();
  await card(an, "BIMATTINBOQUA Tester").getByText("Thêm").click();
  await expect(card(an, "BIMATTINBOQUA Tester").getByRole("link", { name: "Mở tin gốc" })).toHaveAttribute("href", `${BASE}/skipped`);
  // Mỗi thẻ tối đa hai nút ngoài; xóa nhầm cũng lấy lại được đúng chỗ cũ.
  await card(an, "BIMATTINBOQUA Tester").getByRole("button", { name: "Xóa khỏi danh sách" }).click();
  await expect(card(an, "BIMATTINBOQUA Tester")).toHaveCount(0);
  await an.getByRole("button", { name: "Hoàn tác" }).click();
  await expect(an.getByRole("heading", { name: "Bỏ qua (1)" })).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
});

test("Hoàn tác không được xóa 'Đã nộp' ghi sau đó ở màn khác", async ({ browser }) => {
  const { page } = await phone(browser, true, IP_BASE + 40);
  await signUp(page, "Ha Hoan Tac");
  await fakeSearch(page);
  await openJobs(page);
  await page.getByLabel("Chức danh muốn tìm").fill("Backend");
  await searchButton(page).click();
  await openAd(page, PLAIN.title as string);
  await page.getByRole("button", { name: "Bỏ qua" }).click();
  const undo = page.getByRole("button", { name: "Hoàn tác" }).locator("visible=true");
  await expect(undo).toBeVisible();
  await page.getByRole("button", { name: "Đang theo dõi (1)" }).click();
  await card(page, PLAIN.title as string).getByText("Thêm").click();
  await card(page, PLAIN.title as string).getByRole("button", { name: "Đã nộp" }).click();
  await expect(page.getByRole("heading", { name: "Đã nộp (1)" })).toBeVisible();
  await back(page);
  await expect(page.getByRole("button", { name: "Đang theo dõi (1)" })).toBeVisible();
  await expect(undo).toHaveCount(0);

  // Phiên hết hạn, người khác tạo tài khoản trên cùng máy mà app chưa tải lại: không thấy gì của người trước.
  await page.context().clearCookies();
  await tab(page, "Chat").click();
  await page.getByRole("button", { name: /^Tôi mời/ }).click();
  await page.getByRole("button", { name: "Quay lại" }).click(); // về trang chủ là hỏi lại server, và nhận 401
  // Máy ảo tự chọn passkey cũ ngay khi app gợi ý; người thật thì phải chạm. Tắt gợi ý để đóng vai người không chạm.
  await page.evaluate(() => { PublicKeyCredential.isConditionalMediationAvailable = () => Promise.resolve(false); });
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill("Nguoi Khac");
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  await openJobs(page);
  await expect(page.getByLabel("Chức danh muốn tìm")).toHaveValue("");
  await expect(page.getByText(PLAIN.title as string)).toHaveCount(0);
  await page.context().close();
});

test("dò server: không tiêu đề, công ty hay link nào của tin đã theo dõi", async () => {
  const { text, count } = await slotsOf(an);
  expect(count).toBeGreaterThanOrEqual(5); // ai, cv, hồ sơ, câu trả lời, tracker
  for (const secret of ["BIMATTINQUANTAM", "BIMATTINBOQUA", "BIMATCONGTYA", "BIMATCONGTYB", "bimatcongty", "arbeitnow", "Entwickler"]) {
    expect(text, `slots chứa ${secret}`).not.toContain(secret);
  }
});

test("nguồn lỗi: tin cũ thì nói rõ có thể đã cũ; nguồn sập thì nói nguồn lỗi", async () => {
  search.reply = ok(MAIN, [{ source: "arbeitnow", state: "stale", fetchedAt: new Date(2026, 11, 8, 7, 10).getTime() }]);
  await searchButton(an).click();
  await expect(an.getByText("Tin từ Arbeitnow lấy lúc 07:10 08/12, nguồn đang lỗi nên có thể đã cũ.")).toBeVisible();
  search.reply = { status: 502, json: { error: "source_down" } };
  await searchButton(an).click();
  await expect(an.getByRole("alert")).toHaveText("Nguồn tin đang lỗi. Thử lại sau.");
  search.reply = ok([], []);
  await searchButton(an).click();
  await expect(an.getByText("Chưa có tin hợp. Thử chức danh ngắn hơn hoặc bỏ nơi.")).toBeVisible();
});

test("chấm bằng AI: chỉ hồ sơ gọn và tin đi, điểm là chữ trơ, lỗi thì có Thử lại và Đổi AI", async () => {
  search.reply = ok(MAIN);
  await searchButton(an).click();
  await expect(card(an, PLAIN.title as string)).toBeVisible();
  await expect(an.getByText("Hồ sơ gọn và 2 tin này sẽ gửi tới AI của bạn.")).toBeVisible();

  const prompts: string[] = [];
  let reply = "Tôi không biết";
  const scorer = async (route: Route) => {
    const sent = route.request().postData() ?? "";
    if (!sent.includes("<ads>")) return route.fallback();
    prompts.push(sent);
    await route.fulfill({ json: { text: reply } });
  };
  await an.route("**/api/ai", scorer);

  await an.getByRole("button", { name: "Xếp theo độ hợp" }).click();
  await expect(an.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại.");
  await expect(an.getByRole("button", { name: "Đổi AI" })).toBeVisible();

  // Tin theo thứ tự trong danh sách: SKIPPED đã bị ẩn nên a1 là LIKED, a2 là PLAIN.
  reply = `\`\`\`json\n${JSON.stringify({ scores: [
    { ad: "a1", score: 40, reasons: ["Khớp kỹ năng", "<b>đậm</b>"] },
    { ad: "a2", score: 87, reasons: [] },
    { ad: "a9", score: 99, reasons: ["Không có tin này"] },
  ] })}\n\`\`\``;
  await an.getByRole("button", { name: "Thử lại" }).click();
  await expect(card(an, "BIMATTINQUANTAM Entwickler").getByText("Điểm AI: 40/100")).toBeVisible();
  await expect(card(an, PLAIN.title as string).getByText("Điểm AI: 87/100")).toBeVisible();
  // Hợp nhất lên đầu; đổi về mới nhất thì đúng thứ tự nguồn trả về.
  const titles = () => an.getByRole("article").getByRole("heading").allTextContents();
  expect(await titles()).toEqual([PLAIN.title, LIKED.title]);
  await an.getByRole("radio", { name: "Mới nhất" }).check();
  expect(await titles()).toEqual([LIKED.title, PLAIN.title]);
  await an.getByRole("radio", { name: "Hợp nhất" }).check();
  await openAd(an, "BIMATTINQUANTAM Entwickler");
  await expect(an.getByText("<b>đậm</b>")).toBeVisible(); // lý do nằm ở chi tiết, là chữ trơ
  await back(an);
  await expect(an.getByText("99/100")).toHaveCount(0);

  // Chỉ hồ sơ gọn và tin: không CV, không tóm tắt, không câu trả lời, không tên.
  expect(prompts).toHaveLength(2);
  for (const sent of prompts) {
    expect(sent).toContain("BIMATTINQUANTAM");
    for (const secret of ["BIMATCV", "BIMATTOMTAT", "Nguyễn Bí Mật", "BIMATTRALOI"]) expect(sent, `lời nhắn chứa ${secret}`).not.toContain(secret);
  }
  // Điểm không được lưu: tìm lại thì mất.
  await searchButton(an).click();
  await expect(card(an, PLAIN.title as string)).toBeVisible();
  await expect(an.getByText("Điểm AI:")).toHaveCount(0);
  await an.unroute("**/api/ai", scorer); // chỉ gỡ đúng cái này: gỡ hết thì test sau gọi AI thật qua server
});

test("soạn CV và thư từ một tin: màn dán tin điền sẵn mô tả đầy đủ, không hỏi server thêm, quay lại còn nguyên kết quả", async ({}, testInfo) => {
  const full = "Deine Aufgaben: BIMATMOTADAYDU Schnittstellen bauen.\n\nDein Profil: <script>window.__pwned=1</script>";
  search.reply = { status: 200, json: { ads: MAIN, sources, full: { "arbeitnow:plain": full } } };
  await searchButton(an).click();
  await expect(card(an, PLAIN.title as string)).toBeVisible();
  const calls: string[] = [];
  const note = (request: { method(): string; url(): string }) => { if (new URL(request.url()).pathname.startsWith("/api/")) calls.push(request.url()); };
  an.on("request", note);

  const results = an.locator("form.page", { has: an.getByRole("heading", { name: "Tìm việc" }) });
  await card(an, PLAIN.title as string).evaluate((el) => el.scrollIntoView({ block: "end" }));
  const scrolled = await results.evaluate((el) => el.scrollTop);
  expect(scrolled).toBeGreaterThan(0);
  await card(an, PLAIN.title as string).getByRole("button", { name: PLAIN.title as string }).evaluate((el: HTMLElement) => el.click()); // không để Playwright tự cuộn
  await expect(an.getByText("BIMATMOTADAYDU", { exact: false })).toBeVisible(); // đọc hết mô tả ngay trong app
  await expect(an.getByText("Tin này sẽ gửi tới AI của bạn.", { exact: true })).toBeVisible(); // nói trước khi bấm
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "detail", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await an.getByRole("button", { name: "Soạn CV và thư cho tin này" }).click();
  await expect(an.getByRole("heading", { name: "Tin tuyển dụng" })).toBeVisible();
  await expect(an.getByPlaceholder("Dán tin tuyển dụng ở đây")).toHaveValue(`${PLAIN.title}\nHaus GmbH · Berlin\n\n${full}`);
  // Có đủ mô tả thì AI đọc luôn, đúng một lượt; lời gọi duy nhất rời máy là tới AI của người dùng.
  await expect(an.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại."); // AI giả của spec này không biết đọc tin: vẫn còn chữ và nút Đọc tin
  await expect(an.getByText("Đã điền mô tả. Xem lại rồi bấm Đọc tin.")).toBeVisible();
  await expect(an.getByRole("link", { name: "Mở tin gốc" })).toHaveAttribute("href", `${BASE}/plain`);
  await expect(an.getByRole("button", { name: "Đọc tin" })).toBeEnabled();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "compose", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  expect(calls.map((url) => new URL(url).pathname).filter((path) => !path.startsWith("/api/ai/runs/")), "bấm Soạn chỉ được gọi AI của người dùng, một lần").toEqual(["/api/ai"]);
  an.off("request", note);
  expect(await an.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();

  await back(an); // về chi tiết
  await expect(an.getByRole("heading", { name: "Chi tiết tin" })).toBeVisible();
  await back(an); // về danh sách
  await expect(card(an, PLAIN.title as string)).toBeVisible();
  // Quay lại đúng chỗ đang đọc, không nhảy lên đầu danh sách.
  await expect.poll(async () => Math.abs((await an.locator("form.page").evaluate((el) => el.scrollTop)) - scrolled)).toBeLessThan(10); // vài px vì ở giữa test đã đổi bề ngang màn
  // Tin không có mô tả đầy đủ: nói rõ đây chỉ là đoạn trích.
  await openAd(an, "BIMATTINQUANTAM Entwickler");
  await expect(an.getByText("Tin này sẽ gửi tới AI của bạn.", { exact: true })).toHaveCount(0);
  await an.getByRole("button", { name: "Soạn CV và thư cho tin này" }).click();
  await expect(an.getByRole("alert")).toHaveCount(0); // lỗi của màn trước không theo sang
  await expect(an.getByText("Đây là đoạn trích. Dán", { exact: false })).toBeVisible();
  await back(an);
  await back(an);
  // Bảng theo dõi không giữ mô tả: chỉ điền tên việc và công ty, và nói rõ.
  await an.getByRole("button", { name: /^Đang theo dõi/ }).click();
  await card(an, "BIMATTINQUANTAM Entwickler").getByRole("button", { name: "Soạn CV và thư cho tin này" }).click();
  await expect(an.getByPlaceholder("Dán tin tuyển dụng ở đây")).toHaveValue("BIMATTINQUANTAM Entwickler\nBIMATCONGTYA · Berlin");
  await expect(an.getByText("Chưa có mô tả.", { exact: false })).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(an.getByRole("heading", { name: "Đang theo dõi" })).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await searchButton(an).click();
  await expect(card(an, PLAIN.title as string)).toBeVisible();
});

test("bố cục: tiêu đề 150 chữ không khoảng trắng không làm tràn ngang ở 375, 390, 440", async ({}, testInfo) => {
  const long = "Softwareentwicklungsingenieur".repeat(6).slice(0, 150);
  search.reply = ok([ad("long", { title: long, company: "Donaudampfschifffahrtsgesellschaftskapitän".repeat(2).slice(0, 100), location: "Garmisch-Partenkirchen-am-Sehr-Langen-Ortsnamen".repeat(2).slice(0, 100), text: "Verantwortungsübernahmebereitschaft ".repeat(40).slice(0, 1000) }), ...MAIN]);
  await searchButton(an).click();
  await expect(card(an, long)).toBeVisible();
  await card(an, long).getByRole("button", { name: "Quan tâm" }).click();
  await openAd(an, long);
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "detail-long", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await back(an);
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "search", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await an.getByRole("button", { name: /^Đang theo dõi/ }).click();
  await expect(card(an, long)).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "tracker", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await an.getByRole("button", { name: "Quay lại" }).click();
});

// Đăng nhập máy 2 thay phiên của máy 1, nên từ đây chỉ dùng máy 2.
test("đổi máy: máy 2 vào bằng mã khôi phục, bảng theo dõi còn đủ", async ({ browser }) => {
  const second = await secondDevice(browser, code, NAME);
  await openJobs(second.page);
  await expect(second.page.getByRole("button", { name: /^Đang theo dõi \(3\)$/ })).toBeVisible();
  await second.page.getByRole("button", { name: /^Đang theo dõi/ }).click();
  await expect(card(second.page, "BIMATTINQUANTAM Entwickler")).toBeVisible();
  await expect(card(second.page, "BIMATTINBOQUA Tester")).toBeVisible();
  other = second.page;
});

test("xóa dữ liệu Tìm việc: server không còn ô nào, bảng theo dõi cũng mất", async () => {
  await back(other);
  await openMe(other);
  await other.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await expect(other.getByText("bảng theo dõi", { exact: false })).toBeVisible();
  await other.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await atSearch(other);
  await expect(other.getByRole("button", { name: "Đang theo dõi (0)" })).toBeVisible();
  expect((await slotsOf(other)).count).toBe(0);
  await other.context().close();
});
