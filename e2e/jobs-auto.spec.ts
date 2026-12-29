import { type Page, type Request, type Route, expect, test } from "@playwright/test";
import { sealInbox } from "../src/crypto/autoBox";
import { deflateText } from "../src/jobs/pack";
import { fromBase64Url, toBase64Url, utf8 } from "../src/crypto/encoding";
import { ANALYSIS, AI_URL, CV, type FakeAi, TOKEN, atSearch, layout, openJobs, openMe, phone, slotsOf, toOverview } from "./jobsSetup";

// Tự động và hộp "Việc mới". Server THẬT chạy với JOBS_AUTO_MAX=5 và một JOBS_KEK giả (npm run preview:test), nên PUT và DELETE /api/jobs/auto
// chạy thật tới D1. Chỉ những chỗ test cần tự quyết server "nói" gì thì giả bằng page.route: GET /api/jobs/auto (tắt công tắc, tạm dừng),
// GET /api/jobs/inbox (hộp do test tự niêm phong bằng đúng khóa công khai mà máy đã gửi trong PUT). Chạy trên Chromium: webkit không có
// passkey ảo nên playwright.config.ts không cho webkit chạy các file jobs*.spec.ts.

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const IP_BASE = 200; // dải địa chỉ mạng giả riêng, không đụng các spec khác
const NAME = "Mai Tự Động";
const BASE = "https://www.arbeitnow.com/jobs/companies/bimatcongty";
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

const AUTO = "**/api/jobs/auto";
const INBOX = "**/api/jobs/inbox";
const DELETE_BOXES = "**/api/jobs/inbox/delete";

type Status = Record<string, unknown>;
const OFF: Status = { available: false, enabled: false };
const PAUSED: Status = { available: true, enabled: true, status: "paused", dailyCap: 12, lastRunAt: Date.now() - 86_400_000, lastCount: 0, lastError: "ai_auth" };

let an: Page, fake: FakeAi, userId: string;
let boxPublicKey = "";
const dialogs: string[] = [];

// ---------- Dò mọi yêu cầu và phản hồi ----------

type Seen = { method: string; url: string; body: string; headers: string };
const requests: Seen[] = [];
const responses: { method: string; url: string; body: string }[] = [];
const pending = new Map<Promise<void>, string>(); // phản hồi đang đọc thân

function watch(page: Page) {
  page.on("request", (request: Request) => {
    requests.push({ method: request.method(), url: request.url(), body: request.postData() ?? "", headers: JSON.stringify(request.headers()) });
  });
  page.on("response", (response) => {
    const read: Promise<void> = response.text().then((body) => { responses.push({ method: response.request().method(), url: response.url(), body }); }, () => undefined).then(() => { pending.delete(read); });
    pending.set(read, `${response.request().method()} ${new URL(response.url()).pathname}`);
  });
}
const settle = async () => {
  await Promise.race([Promise.all(pending.keys()), new Promise((done) => setTimeout(done, 3_000))]);
  // Phản hồi 204 của lời báo "dừng lượt AI" không có thân, và Chromium không bao giờ báo đọc xong. Ngoài nó ra thì phải đọc được hết.
  expect([...pending.values()].filter((what) => !what.startsWith("DELETE /api/ai/runs/"))).toEqual([]);
};
const forget = async () => { await settle(); requests.length = 0; responses.length = 0; };
const isPutAuto = (r: Seen) => r.method === "PUT" && new URL(r.url).pathname === "/api/jobs/auto";

// ---------- Giả server ----------

/** `reply` đổi được giữa chừng; `{...}` là thân JSON của GET /api/jobs/auto. */
async function fakeStatus(page: Page, first: Status) {
  const state = { reply: first, gets: 0 };
  await page.route(AUTO, async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    state.gets++;
    await route.fulfill({ json: state.reply });
  });
  return state;
}

type Raw = { id: string; ad: Record<string, unknown>; score: number; reasons: string[]; boxId?: string; box?: string };
const rawAd = (id: string, over: Record<string, unknown> = {}) => ({
  id: `arbeitnow:${id}`, source: "arbeitnow", title: `Tin ${id}`, company: "Haus GmbH", location: "Berlin",
  url: `${BASE}/${id}`, posted: YESTERDAY, ...over,
});
const newBoxId = () => toBase64Url(crypto.getRandomValues(new Uint8Array(16)));

async function seal(raw: Raw, forUser = userId): Promise<{ id: string; box: string; createdAt: number }> {
  const id = raw.boxId ?? newBoxId();
  const plain = utf8(JSON.stringify({ v: raw.ad.z ? 2 : 1, ...raw.ad, score: raw.score, reasons: raw.reasons }));
  return { id, box: await sealInbox(fromBase64Url(boxPublicKey), forUser, id, plain), createdAt: Date.now() };
}

const LONG = "Softwareentwicklungsingenieur".repeat(6).slice(0, 150);
const IMG_TITLE = "<img src=x onerror=window.__pwned=1>";
const jobCard = (page: Page, title: string) => page.locator("article", { has: page.getByRole("heading", { name: title }) });
const titles = (page: Page) => page.locator("article h3").allTextContents();

async function reopen(page: Page) {
  await page.reload();
  await expect(page.getByRole("heading", { name: `Chào ${NAME}` })).toBeVisible();
  await openJobs(page);
  await atSearch(page);
}
const autoButton = (page: Page) => page.getByRole("button", { name: /^Tự động/ });
const inboxButton = (page: Page) => page.getByRole("button", { name: /^Việc mới/ });
const openAuto = async (page: Page) => {
  await autoButton(page).click();
  await expect(page.getByRole("heading", { name: "Tự động", level: 1 })).toBeVisible();
};
const back = (page: Page) => page.getByRole("button", { name: "Quay lại" }).click();

test.beforeAll(async ({ browser }) => {
  ({ page: an, fake } = await phone(browser, true, IP_BASE));
  an.on("dialog", (dialog) => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  watch(an);
  await toOverview(an, fake, NAME);
  userId = ((await (await an.request.get("/api/me")).json()) as { userId: string }).userId;
});

test("công tắc server tắt và chưa có hàng: không có mục Tự động, cũng không có Việc mới", async () => {
  const status = await fakeStatus(an, OFF);
  await reopen(an);
  await expect(an.getByRole("button", { name: /^Đang theo dõi/ })).toBeVisible();
  expect(status.gets).toBeGreaterThan(0); // đã hỏi, và câu trả lời là "không có"
  await expect(autoButton(an)).toHaveCount(0);
  await expect(inboxButton(an)).toHaveCount(0);
  await an.unroute(AUTO);
});

// Mối đe dọa (review cuối, M1): trả lời trạng thái lệch khuôn (kẻ ghi được D1 đặt daily_cap = 99, hay mạng chập chờn) từng làm ẩn cả mục Tự động,
// nên người dùng mất đúng lối thoát "tắt là xóa hết". Nay có dòng báo cố định, "Thử lại", và "Tắt Tự động" gọi thẳng DELETE.
test("hỏi trạng thái Tự động lỗi (lệch khuôn hay mất mạng): dòng báo cố định, Thử lại, và vẫn có Tắt Tự động gọi DELETE", async () => {
  const bad = { available: true, enabled: true, status: "on", dailyCap: 99, lastRunAt: null, lastCount: -1, lastError: "BIMATLOI x" };
  const status = await fakeStatus(an, bad);
  await reopen(an);
  const block = an.locator("section", { has: an.getByRole("heading", { name: "Tự động", level: 2 }) }).filter({ hasText: "Không hỏi được trạng thái Tự động." });
  await expect(block).toBeVisible();
  expect(await block.innerText()).not.toContain("BIMATLOI"); // chữ cố định, không lộ thân trả lời lệch khuôn
  await expect(block.getByRole("button", { name: "Thử lại" })).toBeVisible();
  await expect(block.getByRole("button", { name: "Tắt Tự động" })).toBeVisible();
  await expect(autoButton(an)).toHaveCount(0); // chưa biết trạng thái thì không đoán

  // Thử lại: server hết lệch khuôn thì dòng báo biến mất.
  status.reply = OFF;
  await block.getByRole("button", { name: "Thử lại" }).click();
  await expect(block).toHaveCount(0);

  // Mất mạng: cùng dòng báo, và "Tắt Tự động" vẫn gọi DELETE (chạy được cả khi GET hỏng).
  await an.unroute(AUTO);
  await an.route(AUTO, async (route: Route) => (route.request().method() === "GET" ? route.abort("failed") : route.fallback()));
  await reopen(an);
  await expect(block).toBeVisible();
  const deleted = an.waitForRequest((r) => r.method() === "DELETE" && new URL(r.url()).pathname === "/api/jobs/auto");
  await block.getByRole("button", { name: "Tắt Tự động" }).click();
  await deleted;
  await expect(an.getByText("Đã tắt Tự động và xóa token, hộp trên server.")).toBeVisible();
  await an.unroute(AUTO);
});

test("màn Tự động nói rõ server giữ gì, đúng từng chữ hồ sơ gọn, chạy lúc nào, tốn bao nhiêu, tắt thì xóa hết", async () => {
  await reopen(an);
  await expect(inboxButton(an)).toHaveCount(0); // chưa bật thì chưa có hộp
  await openMe(an);
  const overviewLines = await an.locator(".jobs__lines").innerText();
  await back(an);
  await openAuto(an);
  const page = an.locator("main");
  await expect(page.getByText("Mỗi ngày server tìm tin mới, AI của bạn chấm điểm", { exact: false })).toBeVisible();
  await expect(page.getByText("AI Base URL, token, model:", { exact: false })).toBeVisible();
  await expect(page.getByText("Không gửi CV, câu trả lời, tóm tắt.", { exact: false })).toBeVisible();
  await expect(page.getByText("server không đọc lại được", { exact: false })).toBeVisible();
  await expect(page.getByText("3–7 giờ sáng giờ Đức", { exact: false })).toBeVisible();
  await expect(page.getByText("Tối đa 3 lượt gọi AI", { exact: false })).toBeVisible();
  await expect(page.getByText("Tính vào tài khoản AI của bạn", { exact: false })).toBeVisible();
  await expect(page.getByText("Server xóa ngay token, hồ sơ gọn, mọi hộp \"Việc mới\"", { exact: false })).toBeVisible();
  await expect(page.getByText("Người kiểm soát server có thể đọc token lúc đang chạy", { exact: false })).toBeVisible();

  // Hồ sơ gọn đúng từng chữ: cùng các dòng với màn tổng quan, và đúng nội dung của ANALYSIS.profile.
  const lines = await an.locator(".jobs__lines").innerText();
  expect(lines).toBe(overviewLines);
  for (const text of ["Backend Developer, QA Engineer", "TypeScript, BIMATKYNANG", "BIMATVUNG", "B1", "C1", "Mid (vài năm kinh nghiệm)", "Toàn thời gian", "Kết hợp", "55.000 euro/năm (gross)"]) {
    expect(lines, text).toContain(text);
  }
  // Không có tóm tắt, CV, câu trả lời hay tên trên màn này; không có token hay địa chỉ AI.
  const shown = await page.innerText();
  for (const secret of ["BIMATTOMTAT", "BIMATCV", "BIMATTRALOI", "Nguyễn Bí Mật", TOKEN, AI_URL, "ai.example.test"]) expect(shown, secret).not.toContain(secret);

  // Trần mặc định 10, chọn được 1 đến 30.
  const cap = page.getByLabel("Số tin chấm tối đa mỗi ngày");
  await expect(cap).toHaveValue("10");
  expect(await cap.locator("option").allTextContents()).toEqual(Array.from({ length: 30 }, (_, i) => String(i + 1)));
});

test("bật: token chỉ nằm trong thân PUT, hồ sơ gửi đi là hồ sơ gọn, mọi yêu cầu và phản hồi khác không có token", async () => {
  await forget();
  fake.calls.length = 0;
  await an.getByLabel("Số tin chấm tối đa mỗi ngày").selectOption("7");
  await an.getByRole("button", { name: "Bật Tự động" }).click();
  await expect(an.getByText("Đang bật", { exact: true })).toBeVisible();
  await expect(an.getByText("Tối đa 7 tin mỗi ngày.", { exact: false })).toBeVisible();
  await expect(an.getByRole("button", { name: "Tắt Tự động" })).toBeVisible();
  await expect(an.getByRole("button", { name: "Bật Tự động" })).toHaveCount(0);
  await settle();

  const puts = requests.filter(isPutAuto);
  expect(puts).toHaveLength(1);
  const body = JSON.parse(puts[0]!.body) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(["aiToken", "aiUrl", "boxPublicKey", "dailyCap", "model", "profile"]);
  expect(body.aiToken).toBe(TOKEN);
  expect(body.dailyCap).toBe(7);
  expect(body.profile).toEqual(ANALYSIS.profile); // hồ sơ gọn, không thêm gì
  boxPublicKey = body.boxPublicKey as string;
  const sent = puts[0]!.body.replace(boxPublicKey, ""); // khóa là 43 ký tự ngẫu nhiên: khoảng 1% số lần có sẵn chữ "cv"
  for (const secret of ["BIMATTOMTAT", "BIMATCV", "BIMATTRALOI", "Nguyễn Bí Mật", CV.slice(0, 20), "summary", "cv", "answers"]) {
    expect(sent, `PUT chứa ${secret}`).not.toContain(secret);
  }
  expect(fromBase64Url(boxPublicKey)).toHaveLength(32);

  // Token ở đúng một chỗ. Mọi thứ khác (URL, thân, header của yêu cầu; thân của phản hồi) không có token.
  const others = requests.filter((r) => !isPutAuto(r));
  expect(others.length).toBeGreaterThan(0);
  for (const r of others) for (const part of [r.url, r.body, r.headers]) expect(part, `${r.method} ${r.url}`).not.toContain(TOKEN);
  for (const r of responses) expect(r.body, `phản hồi ${r.url}`).not.toContain(TOKEN);
  expect(requests.filter((r) => r.body.includes(TOKEN))).toHaveLength(1);
  expect(fake.calls.filter((c) => c.raw.includes(TOKEN))).toHaveLength(0); // bật Tự động không gọi AI

  // Màn hình và phản hồi của server không bao giờ nhắc lại token hay địa chỉ AI.
  const shown = await an.locator("main").innerText();
  for (const secret of [TOKEN, AI_URL, "ai.example.test", "model-gia"]) expect(shown, secret).not.toContain(secret);
  // GET /api/jobs/auto sau khi bật (máy tự hỏi lại): nói đang bật, không bao giờ nhắc lại token, địa chỉ AI hay hồ sơ.
  // (Dùng phản hồi đã ghi, không gọi thêm: API này có hạn mức 10 lần mỗi phút mỗi người.)
  const status = responses.filter((r) => new URL(r.url).pathname === "/api/jobs/auto" && r.body.includes("available"));
  expect(status.length).toBeGreaterThan(0);
  expect(JSON.parse(status.at(-1)!.body)).toMatchObject({ available: true, enabled: true, status: "on", dailyCap: 7 });
  for (const r of status) for (const secret of [TOKEN, "ai.example.test", "BIMATKYNANG", "model-gia"]) expect(r.body, secret).not.toContain(secret);

  // Mở lại: máy vẫn nhớ đang bật, có nút vào hộp.
  await back(an);
  await expect(an.getByRole("button", { name: "Tự động (đang bật)" })).toBeVisible();
  await expect(inboxButton(an)).toBeVisible();
});

test("hộp Việc mới: xếp theo điểm, gộp tin trùng, chữ trơ, hộp hỏng chỉ đếm, link an toàn", async ({}, testInfo) => {
  const best = rawAd("best", { title: "BIMATTINTOT Entwickler", company: "BIMATCONGTYA" });
  const full = "Deine Aufgaben: Schnittstellen bauen.\n\nDein Profil: TypeScript.";
  const withFull = { ...best, z: await deflateText(full) };
  const boxes = {
    old: await seal({ id: "", ad: best, score: 60, reasons: ["Điểm cũ của cùng tin"] }), // cùng tin, hộp khác, điểm thấp hơn
    best: await seal({ id: "", ad: withFull, score: 90, reasons: ["Khớp kỹ năng TypeScript", "Ở Berlin", "Đúng cấp bậc"] }),
    img: await seal({ id: "", ad: rawAd("img", { title: IMG_TITLE }), score: 72, reasons: ["Chữ lạ vẫn chỉ là chữ"] }),
    mid: await seal({ id: "", ad: rawAd("mid", { title: "BIMATTINBOQUA Tester", company: "BIMATCONGTYB" }), score: 55, reasons: [] }),
    long: await seal({ id: "", ad: rawAd("long", { title: LONG, company: "Donaudampfschifffahrtsgesellschaftskapitän".repeat(2).slice(0, 100), location: "Garmisch-Partenkirchen-am-Sehr-Langen-Ortsnamen".repeat(2).slice(0, 100) }), score: 10, reasons: ["Verantwortungsübernahmebereitschaft-Donaudampfschifffahrtsgesellschaft"] }),
    // Hỏng: link javascript:, và hộp của người khác (AAD khác).
    evil: await seal({ id: "", ad: rawAd("evil", { title: "TIN-LINK-JAVASCRIPT", url: "javascript:window.__pwned=1" }), score: 99, reasons: [] }),
    stranger: await seal({ id: "", ad: rawAd("stranger", { title: "TIN-CUA-NGUOI-KHAC" }), score: 98, reasons: [] }, "người-khác"),
  };
  const server = new Map(Object.values(boxes).map((b) => [b.id, b]));
  let gets = 0;
  await an.route(INBOX, async (route) => {
    gets++;
    await route.fulfill({ json: { boxes: [...server.values()] } });
  });
  const deletes: unknown[] = [];
  await an.route(DELETE_BOXES, async (route) => {
    const sent = JSON.parse(route.request().postData() ?? "null") as { ids: string[] };
    deletes.push(sent);
    for (const id of sent.ids) server.delete(id);
    await route.fulfill({ json: { ok: true } });
  });

  // Không tải ngầm: chưa mở hộp thì chưa gọi GET /api/jobs/inbox.
  expect(gets).toBe(0);
  await inboxButton(an).click();
  await expect(an.getByRole("heading", { name: "Việc mới", level: 1 })).toBeVisible();
  await expect(jobCard(an, "BIMATTINTOT Entwickler")).toBeVisible();
  expect(gets).toBe(1);

  // Điểm giảm dần; tin trùng gộp thành một với điểm cao nhất.
  expect(await titles(an)).toEqual(["BIMATTINTOT Entwickler", IMG_TITLE, "BIMATTINBOQUA Tester", LONG]);
  const top = jobCard(an, "BIMATTINTOT Entwickler");
  await expect(top.getByText("Điểm AI: 90/100")).toBeVisible();
  await expect(an.getByText("Điểm AI: 60/100")).toHaveCount(0);
  expect(await top.locator("li").allTextContents()).toEqual(["Khớp kỹ năng TypeScript", "Ở Berlin", "Đúng cấp bậc"]);
  await expect(top.getByText("BIMATCONGTYA · Berlin")).toBeVisible();
  await expect(top.getByRole("link", { name: "Arbeitnow.com" })).toHaveAttribute("href", "https://www.arbeitnow.com");

  // Link gốc: https, noopener noreferrer.
  const open = top.getByRole("link", { name: "Mở tin gốc" });
  await expect(open).toHaveAttribute("href", `${BASE}/best`);
  await expect(open).toHaveAttribute("target", "_blank");
  expect(await open.getAttribute("rel")).toMatch(/noopener/);
  expect(await open.getAttribute("rel")).toMatch(/noreferrer/);
  await expect(open).toHaveAttribute("referrerpolicy", "no-referrer");

  // Chữ lạ là chữ trơ; tin có link javascript: và hộp của người khác bị bỏ, chỉ đếm.
  await expect(an.getByRole("heading", { name: IMG_TITLE })).toBeVisible();
  expect(await an.locator("main img").count()).toBe(0);
  expect(await an.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned)).toBeUndefined();
  expect(dialogs).toEqual([]);
  await expect(an.getByText("TIN-LINK-JAVASCRIPT")).toHaveCount(0);
  await expect(an.getByText("TIN-CUA-NGUOI-KHAC")).toHaveCount(0);
  expect(await an.locator('a[href^="javascript:"]').count()).toBe(0);
  await expect(an.getByText("2 hộp không mở được hoặc không đúng khuôn nên đã bị bỏ qua.")).toBeVisible();

  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "inbox", scheme);
  await an.emulateMedia({ colorScheme: "light" });

  // Soạn CV và thư: mô tả đầy đủ nằm sẵn trong hộp đã mã hóa, không hỏi server thêm, quay lại hộp còn nguyên.
  await top.getByRole("button", { name: "Soạn CV và thư cho tin này" }).click();
  await expect(an.getByPlaceholder("Dán tin tuyển dụng ở đây")).toHaveValue(`BIMATTINTOT Entwickler\nBIMATCONGTYA · Berlin\n\n${full}`);
  // Đủ mô tả nên AI của người dùng đọc luôn. AI giả của spec này không biết đọc tin: báo lỗi, chữ còn nguyên, và lỗi không theo về hộp.
  await expect(an.getByRole("alert")).toHaveText("AI trả lời lỗi. Bấm Thử lại.");
  await back(an);
  await expect(an.getByRole("alert")).toHaveCount(0);
  await expect(top).toBeVisible();
  expect(gets).toBe(1);

  // Quan tâm: vào bảng theo dõi, xóa cả hai hộp của tin đó trên server.
  await forget();
  await top.getByRole("button", { name: "Quan tâm" }).click();
  await expect(jobCard(an, "BIMATTINTOT Entwickler")).toHaveCount(0);
  expect(deletes).toHaveLength(1);
  expect(new Set((deletes[0] as { ids: string[] }).ids)).toEqual(new Set([boxes.best.id, boxes.old.id]));
  expect((deletes[0] as { ids: string[] }).ids).toHaveLength(2);
  expect(server.has(boxes.best.id) || server.has(boxes.old.id)).toBe(false);

  // Bỏ qua: vào bảng với trạng thái bỏ qua, xóa đúng hộp của nó.
  await jobCard(an, "BIMATTINBOQUA Tester").getByRole("button", { name: "Bỏ qua" }).click();
  await expect(jobCard(an, "BIMATTINBOQUA Tester")).toHaveCount(0);
  expect(deletes).toHaveLength(2);
  expect(deletes[1]).toEqual({ ids: [boxes.mid.id] });
  expect(await titles(an)).toEqual([IMG_TITLE, LONG]);
  await settle();
  for (const r of requests.filter((r) => r.url.includes("/api/jobs/inbox/delete"))) expect(r.body).not.toMatch(/BIMAT|Entwickler/); // chỉ id, không chữ của tin

  // Hộp trong Overview có số tin còn lại; vào Đang theo dõi thấy hai tin.
  await back(an);
  await expect(an.getByRole("button", { name: "Việc mới (2)" })).toBeVisible();
  await an.getByRole("button", { name: /^Đang theo dõi \(2\)$/ }).click();
  await expect(an.getByRole("heading", { name: "Quan tâm (1)" })).toBeVisible();
  await expect(an.getByRole("heading", { name: "Bỏ qua (1)" })).toBeVisible();
  await expect(jobCard(an, "BIMATTINTOT Entwickler")).toBeVisible();
  await back(an);

  // Mở lại hộp: tải lại từ server, chỉ còn hai tin.
  await inboxButton(an).click();
  await expect(an.getByRole("heading", { name: IMG_TITLE })).toBeVisible();
  expect(gets).toBe(2);
  expect(await titles(an)).toEqual([IMG_TITLE, LONG]);
  await back(an);
  await an.unroute(INBOX);
  await an.unroute(DELETE_BOXES);
});

test("hộp trống thì nói rõ; lỗi tải hộp là câu cố định, không lộ thân lỗi", async () => {
  await an.route(INBOX, (route) => route.fulfill({ json: { boxes: [] } }));
  await inboxButton(an).click();
  await expect(an.getByText("Chưa có tin mới. Cập nhật mỗi sáng giờ Đức.")).toBeVisible();
  await back(an);
  await an.unroute(INBOX);

  await an.route(INBOX, (route) => route.fulfill({ status: 500, json: { error: "BIMATLOIBIMAT sk-test-SEELENNAH-FAKE-1234" } }));
  await inboxButton(an).click();
  await expect(an.getByRole("alert")).toHaveText("Chưa làm được. Thử lại.");
  await expect(an.getByText("BIMATLOIBIMAT")).toHaveCount(0);
  await back(an);
  await an.unroute(INBOX);
});

test("tạm dừng: nói lý do bằng câu cố định, có nút bật lại và bật lại gửi PUT với AI đang lưu", async ({}, testInfo) => {
  const status = await fakeStatus(an, PAUSED);
  await reopen(an);
  await expect(an.getByRole("button", { name: "Tự động (tạm dừng)" })).toBeVisible();
  await openAuto(an);
  await expect(an.getByText("Tạm dừng", { exact: true })).toBeVisible();
  await expect(an.getByText("AI từ chối token. Kiểm tra rồi bật lại.")).toBeVisible();
  await expect(an.getByLabel("Số tin chấm tối đa mỗi ngày")).toHaveValue("12");
  await expect(an.getByRole("button", { name: "Tắt Tự động" })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "auto-paused", scheme);
  await an.emulateMedia({ colorScheme: "light" });

  await forget();
  await an.route(AUTO, async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    status.reply = { available: true, enabled: true, status: "on", dailyCap: 12, lastRunAt: null, lastCount: 0, lastError: null };
    await route.fallback();
  });
  await an.getByRole("button", { name: "Bật lại" }).click();
  await expect(an.getByText("Đang bật", { exact: true })).toBeVisible();
  await settle();
  const puts = requests.filter(isPutAuto);
  expect(puts).toHaveLength(1);
  const body = JSON.parse(puts[0]!.body) as Record<string, unknown>;
  expect(body).toMatchObject({ aiToken: TOKEN, aiUrl: AI_URL, dailyCap: 12 });
  expect(Object.keys(body).sort()).toEqual(["aiToken", "aiUrl", "boxPublicKey", "dailyCap", "model", "profile"]);
  expect(body.profile).toEqual(ANALYSIS.profile);
  expect(requests.filter((r) => r.body.includes(TOKEN))).toHaveLength(1);
  await an.unroute(AUTO);
});

test("bố cục: màn Tự động vừa 375, 390, 440 px, không tràn ngang", async ({}, testInfo) => {
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "auto-on", scheme);
  await an.emulateMedia({ colorScheme: "light" });
  await back(an);
  await expect(autoButton(an)).toBeVisible();
  for (const scheme of ["light", "dark"] as const) await layout(an, testInfo, "overview", scheme);
  await an.emulateMedia({ colorScheme: "light" });
});

test("tắt: server xóa hàng và hộp, GET thấy enabled:false, không còn nút vào hộp", async () => {
  await openAuto(an);
  await forget();
  await an.getByRole("button", { name: "Tắt Tự động" }).click();
  await expect(an.getByRole("button", { name: "Bật Tự động" })).toBeVisible();
  await expect(an.getByRole("button", { name: "Tắt Tự động" })).toHaveCount(0);
  await settle();
  const deletes = requests.filter((r) => r.method === "DELETE" && new URL(r.url).pathname === "/api/jobs/auto");
  expect(deletes).toHaveLength(1);
  const after = responses.filter((r) => r.method === "GET" && new URL(r.url).pathname === "/api/jobs/auto");
  expect(JSON.parse(after.at(-1)!.body)).toEqual({ available: true, enabled: false }); // máy tự hỏi lại sau khi tắt: không còn hàng
  const inbox = await an.request.get("/api/jobs/inbox");
  expect(await inbox.json()).toEqual({ boxes: [] });
  await back(an);
  await expect(inboxButton(an)).toHaveCount(0);
  await expect(an.getByRole("button", { name: "Tự động", exact: true })).toBeVisible();
});

test("công tắc server tắt nhưng người này còn dữ liệu: vẫn có nút Tắt Tự động, không có nút Bật", async () => {
  const status = await fakeStatus(an, { available: false, enabled: true });
  let deleted = 0;
  await an.route(AUTO, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    deleted++;
    status.reply = OFF;
    await route.fulfill({ json: { ok: true } });
  });
  await reopen(an);
  await expect(autoButton(an)).toBeVisible();
  await openAuto(an);
  await expect(an.getByText("Server đang tắt Tự động", { exact: false })).toBeVisible();
  await expect(an.getByRole("button", { name: "Bật Tự động" })).toHaveCount(0);
  await expect(an.getByRole("button", { name: "Bật lại" })).toHaveCount(0);
  await an.getByRole("button", { name: "Tắt Tự động" }).click();
  await expect.poll(() => deleted).toBe(1);
  await expect(an.getByRole("button", { name: "Tắt Tự động" })).toHaveCount(0);
  await back(an);
  await expect(autoButton(an)).toHaveCount(0); // không còn gì để tắt, và server tắt: mục ẩn
  await an.unroute(AUTO);
});

test("xóa dữ liệu Tìm việc: server cũng tắt Tự động, không để token ở lại; mục Tự động quay về chưa bật", async ({ browser }) => {
  // Người mới (hạn mức của API Tự động tính theo người, 10 lần mỗi phút): bật Tự động rồi xóa dữ liệu Tìm việc.
  const fresh = await phone(browser, true, IP_BASE + 40);
  const page = fresh.page;
  await toOverview(page, fresh.fake, "Hoa Xóa Sạch");
  await openAuto(page);
  await page.getByRole("button", { name: "Bật Tự động" }).click();
  await expect(page.getByText("Đang bật", { exact: true })).toBeVisible();
  expect(await (await page.request.get("/api/jobs/auto")).json()).toMatchObject({ enabled: true });
  await back(page);
  await openMe(page);
  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await page.getByRole("button", { name: "Xóa dữ liệu Tìm việc" }).click();
  await atSearch(page);
  expect((await slotsOf(page)).count).toBe(0);
  expect(await (await page.request.get("/api/jobs/auto")).json()).toEqual({ available: true, enabled: false });
  await page.context().close();
});
