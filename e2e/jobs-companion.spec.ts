import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { CHEERS } from "../src/jobs/share";
import { layout } from "./layout";
import { finishReview, keepCode, newPhone, openApp, readyProfile } from "./phone";

// "Người ấy đồng hành" (Tìm việc, PR 5): gửi bản nháp thư, báo tin vui, động viên. Hai trình duyệt, một cặp, AI và nguồn tin
// đều giả ngay trong trình duyệt (page.route). Các lời hứa được kiểm bằng cách NHÌN KHUNG WebSocket thật đi ra:
//   T2  server không đọc được bản nháp: đoạn thư không có trong khung nào gửi lên.
//   T3  không bấm gửi thì không có khung `msg` nào, và người kia không nhận gì.
//   T4  tin vui chỉ có số: tên công ty không có trong nội dung hộp, và nút chỉ hiện khi hôm nay có đơn đã nộp.
// Chữ đã giải mã (trước khi niêm phong và sau khi mở hộp) được ghi lại ngay trong trang, bằng cách bọc JSON.stringify/parse,
// để test thấy được cả thứ ĐÃ ĐI lẫn thứ ĐÃ NHẬN mà không cần chạm vào mã hóa.

test.describe.configure({ mode: "serial" });
test.setTimeout(150_000);

const IP_BASE = 260; // dải địa chỉ mạng giả riêng, không đụng flow (0), jobs (100), jobs-search (160), drafts (200)
const HANOI = { latitude: 21.0285, longitude: 105.8542 };
const TOKEN = "sk-test-SEELENNAH-FAKE-9012";
const AI_URL = "https://ai.example.test/v1";
const AN = "Linh Gửi";
const BINH = "Minh Nhận";
const SECRET_FIRM = "ZZZ-Firma-Geheim";
const CONTACT = { name: "Trương Thị BIMATTEN", street: "Musterstraße 1", city: "10115 Berlin", email: "an@example.org", phone: "+49 30 1234567" };
const CV = "Nguyễn Bí Mật BIMATCV. Backend-Entwickler bei Nordpay GmbH in Berlin von März 2021 bis heute: Zahlungssystem für 2 Mio. Nutzer betrieben. TypeScript und SQL.";
const ANSWERS = ["BIMATTRALOI một: tôi giữ cho hệ thống thanh toán không sập.", "BIMATTRALOI hai: tôi thích nhóm nhỏ."];
const AD = "Backend-Entwickler (m/w/d) bei Beispiel GmbH. Sie betreuen unsere Zahlungsplattform. Wir arbeiten in einem kleinen Team.";
const LETTER_FIRST_WORDS = "Ihr Team baut eine Zahlungsplattform";
const TODAY = new Date().toLocaleDateString("sv"); // YYYY-MM-DD theo giờ máy, cùng thước với localDay của app
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

// ---------- AI giả (cùng khuôn drafts.spec.ts, chỉ gồm các loại lượt gọi mà hành trình này cần) ----------

const letterParagraphs = readFileSync("test/unit/jobs/fixtures/letter-de.txt", "utf8").trim().split(/\n\s*\n/)
  .map((p) => p.replace(" Ab dem 1. April könnte ich bei Ihnen anfangen.", ""));
const KINDS = ["problem", "evidence", "person", "close"];
const LETTER = JSON.stringify({ contactPerson: null, paragraphs: letterParagraphs.map((text, i) => ({ kind: KINDS[i], text, source: { from: "ai" } })) });
const CV_JSON = JSON.stringify({
  headline: null,
  experience: [{ from: "2021-03", to: "now", title: "Backend-Entwickler", org: "Nordpay GmbH", place: "Berlin", items: [{ text: "Zahlungssystem für 2 Mio. Nutzer betrieben.", source: { from: "ai" } }], source: { from: "ai" } }],
  education: [],
  skills: [{ label: "Sprachen", text: "TypeScript, SQL", source: { from: "ai" } }],
});
const READING = {
  role: "Backend-Entwickler", company: "Beispiel GmbH", lang: "de", must: ["TypeScript"], culture: ["kleines Team"], aiNotice: false,
  hypotheses: ["Họ có thể vừa mất người giữ hệ thống thanh toán (đoán).", "Họ có thể cần tốc độ (đoán).", "Họ có thể đang mở rộng (đoán)."],
};
const ANALYSIS = {
  summary: "Lập trình viên backend, quen TypeScript và SQL.",
  profile: { titles: ["Backend Developer"], skills: ["TypeScript"], regions: ["Berlin"], languages: { de: "B1", en: "C1" }, seniority: "mid", contract: ["vollzeit"], remote: "hybrid", salaryMin: 55000, workAuth: "yes" },
};

async function fakeAi(page: Page) {
  await page.route("**/api/ai", async (route) => {
    const { messages } = JSON.parse(route.request().postData() ?? "{}") as { messages: { role: string; content: string }[] };
    const system = messages[0]?.role === "system" ? messages[0].content : "";
    const asked = messages.filter((m) => m.role === "assistant").length;
    const text = system.includes("interviewing") ? JSON.stringify({ question: `Câu hỏi thứ ${asked + 1}: bạn tự hào về điều gì?` })
      : system.includes("short summary") ? JSON.stringify(ANALYSIS)
        : system.includes("extract the following") ? JSON.stringify(READING)
          : system.includes("pick the ONE answer") ? JSON.stringify({ answer: 0, reason: "Chuyện này cụ thể nhất." })
            : system.includes("writing the cover letter") ? LETTER
              : system.includes("turning a person's CV") ? CV_JSON
                : "ok";
    await route.fulfill({ json: { text } });
  });
}

// ---------- Nguồn tin giả: một tin của công ty tên lạ ----------

const FIRM_AD = {
  id: "arbeitnow:geheim", source: "arbeitnow", title: "Entwickler Geheimprojekt", company: SECRET_FIRM, location: "Berlin", remote: false,
  url: "https://www.arbeitnow.com/jobs/companies/geheim/1", posted: YESTERDAY, tags: ["IT"], text: "Mô tả ngắn của tin.",
};
async function fakeSearch(page: Page) {
  await page.route("**/api/jobs/search", (route) =>
    route.fulfill({ status: 200, json: { ads: [FIRM_AD], sources: [{ source: "arbeitnow", state: "fresh", fetchedAt: Date.now() }] } }));
}

// ---------- Ghi lại chữ đã giải mã trong trang, và (ở máy người kia) bơm trường hỏng vào tin ĐÃ kiểm ----------

type Spy = { __sent: string[]; __got: string[]; __inject: Record<string, unknown> | null; hacked?: number };
/**
 * Chạy trong trang trước mọi script khác. `__sent`: nội dung tin (JSON) ngay trước khi niêm phong; `__got`: nội dung tin ngay sau khi
 * mở hộp. Nếu `__inject` có giá trị thì tin có `text` bắt đầu bằng "HONG" được gắn thêm các trường đó TRƯỚC khi niêm phong: đây là
 * cách đóng giả "máy người kia bị sửa" mà không cần chạm vào khóa phòng. `sendText` đã kiểm khuôn xong từ lâu, nên thứ gửi đi là
 * hộp niêm phong đúng khóa phòng, chứa trường hỏng, y như máy bị sửa thật.
 */
function spy() {
  const w = window as unknown as Spy;
  w.__sent = [];
  w.__got = [];
  w.__inject = null;
  const stringify = JSON.stringify;
  JSON.stringify = function (value: unknown, ...rest: unknown[]) {
    let v = value as Record<string, unknown> | null;
    if (v && typeof v === "object" && !Array.isArray(v) && typeof v.n === "number" && typeof v.text === "string") {
      if (w.__inject && v.text.startsWith("HONG")) v = { ...v, ...w.__inject };
      const out = (stringify as (...a: unknown[]) => string).call(JSON, v, ...rest);
      w.__sent.push(out);
      return out;
    }
    return (stringify as (...a: unknown[]) => string).call(JSON, v, ...rest);
  } as typeof JSON.stringify;
  const parse = JSON.parse;
  JSON.parse = function (text: string, reviver?: (key: string, value: unknown) => unknown) {
    if (typeof text === "string" && text.includes('"n":') && text.includes('"text":')) w.__got.push(text);
    return parse.call(JSON, text, reviver);
  } as typeof JSON.parse;
}

const sentOf = (page: Page) => page.evaluate(() => (window as unknown as Spy).__sent);
const gotOf = (page: Page) => page.evaluate(() => (window as unknown as Spy).__got);

// ---------- Máy ----------

async function phone(browser: import("@playwright/test").Browser) {
  const page = await newPhone(browser, HANOI, IP_BASE);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(spy);
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: undefined });
  });
  return page;
}

async function signUp(page: Page, name: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.getByLabel("Tên gọi").fill(name);
  await page.getByRole("button", { name: "Tạo bằng passkey" }).click();
  await keepCode(page);
  await expect(page.getByRole("heading", { name: `Chào ${name}` })).toBeVisible();
}

const say = async (page: Page, text: string) => {
  await page.getByLabel("Tin nhắn mới").fill(text);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
};

const heading = (page: Page, name: string) => expect(page.getByRole("heading", { name })).toBeVisible();

/** Khung `msg` mà trang đã gửi lên server (khung `sync`, `got`... không tính). */
const msgFrames = (frames: string[]) => frames.filter((f) => { try { return (JSON.parse(f) as { t?: string }).t === "msg"; } catch { return false; } });

let an: Page, binh: Page;
const frames: string[] = []; // mọi khung An gửi lên server, từ lúc nối phòng
const dialogs: string[] = [];

const watchFrames = async (page: Page) => {
  await page.routeWebSocket(/room\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((data) => { frames.push(String(data)); server.send(data); });
  });
};

async function backToChat(page: Page, partner: string) {
  await page.reload();
  await expect(page.getByRole("heading", { name: partner })).toBeVisible();
}

const openTracker = async (page: Page) => {
  await openApp(page, "Tìm việc");
  await page.getByRole("button", { name: /^Đang theo dõi/ }).click();
  await heading(page, "Đang theo dõi");
};

test.beforeAll(async ({ browser }) => {
  an = await phone(browser);
  binh = await phone(browser);
  an.on("dialog", (dialog) => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  await fakeAi(an);
  await fakeSearch(an);
});

test("ghép cặp, rồi bắt khung WebSocket của An từ lúc này", async () => {
  await signUp(an, AN);
  await signUp(binh, BINH);
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: /^Tôi được mời/ }).click();
  await binh.getByLabel("Hoặc dán mã").fill(code);
  await binh.getByRole("button", { name: "Tiếp tục" }).click();
  await an.getByRole("button", { name: "Giống nhau" }).click();
  await binh.getByRole("button", { name: "Giống nhau" }).click();
  await expect(an.getByRole("heading", { name: BINH })).toBeVisible();
  await expect(binh.getByRole("heading", { name: AN })).toBeVisible();
  // Chỉ khung của kết nối MỚI mới đi qua bộ bắt, nên nối lại sau khi đặt bộ bắt.
  await watchFrames(an);
  await an.reload();
  await expect(an.getByRole("heading", { name: BINH })).toBeVisible();
  await expect(binh.locator(".bubble")).toHaveCount(0);
});

test("T4: tin vui chỉ hiện khi hôm nay có đơn đã nộp (Quan tâm chưa đủ)", async () => {
  await readyProfile(an, { aiUrl: AI_URL, token: TOKEN, model: "model-gia", cv: CV, answers: ANSWERS });
  await an.getByRole("button", { name: "Tìm", exact: true }).click();
  const card = an.locator("article", { has: an.getByRole("heading", { name: FIRM_AD.title }) });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Quan tâm" }).click();
  await an.getByRole("button", { name: /^Đang theo dõi/ }).click();
  await heading(an, "Đang theo dõi");
  await expect(an.getByRole("heading", { name: FIRM_AD.title })).toBeVisible();
  // Có tin theo dõi, chưa nộp đơn nào: không có nút.
  await expect(an.getByRole("button", { name: `Báo tin vui cho ${BINH}` })).toHaveCount(0);
  await an.getByRole("button", { name: "Đánh dấu đã nộp" }).click();
  await expect(an.getByRole("button", { name: `Báo tin vui cho ${BINH}` })).toBeVisible();
  // Đổi lại về Quan tâm thì hết đơn đã nộp hôm nay, và nút biến mất.
  await an.getByText("Thêm", { exact: true }).click();
  await an.getByRole("group", { name: "Đổi trạng thái" }).getByRole("button", { name: "Quan tâm" }).click();
  await expect(an.getByRole("button", { name: `Báo tin vui cho ${BINH}` })).toHaveCount(0);
  await an.getByRole("button", { name: "Đánh dấu đã nộp" }).click();
  await expect(an.getByRole("button", { name: `Báo tin vui cho ${BINH}` })).toBeVisible();
});

test("T3: mở Soạn hồ sơ, Xuất, Theo dõi mà không bấm gửi: không có khung msg nào, người kia không nhận gì", async () => {
  await an.getByRole("button", { name: "Quay lại" }).click();
  await an.getByRole("button", { name: "Soạn hồ sơ ứng tuyển" }).click();
  await heading(an, "Soạn hồ sơ");
  await an.getByRole("button", { name: "Thông tin liên hệ" }).click();
  await an.getByLabel("Họ tên").fill(CONTACT.name);
  await an.getByLabel("Đường và số nhà").fill(CONTACT.street);
  await an.getByLabel("Mã bưu chính và thành phố").fill(CONTACT.city);
  await an.getByLabel("Email").fill(CONTACT.email);
  await an.getByLabel("Điện thoại").fill(CONTACT.phone);
  await an.getByRole("button", { name: "Lưu" }).click();
  await an.getByRole("button", { name: "Soạn cho một tin mới" }).click();
  await an.getByLabel("Tin tuyển dụng").fill(AD);
  await an.getByRole("button", { name: "Đọc tin" }).click();
  await heading(an, "Họ cần gì?");
  await an.getByRole("region", { name: "Giả thuyết 1" }).getByRole("button", { name: "Đúng" }).click();
  await an.getByRole("region", { name: "Giả thuyết 2" }).getByRole("button", { name: "Bỏ" }).click();
  await an.getByRole("region", { name: "Giả thuyết 3" }).getByRole("button", { name: "Bỏ" }).click();
  await an.getByRole("button", { name: "Tiếp" }).click();
  await heading(an, "Chọn chuyện");
  await an.getByRole("button", { name: "Viết với chuyện này" }).click(); // viết luôn, không bấm thêm
  await heading(an, "Xem lại");
  await finishReview(an);
  await heading(an, "Xuất file");
  await an.getByText(`Nhờ ${BINH} đọc`).click();
  // Màn Xuất có nút gửi, nhưng không có gì tự đi: chỉ có nút, và người dùng chưa bấm.
  await expect(an.getByRole("button", { name: `Gửi thư cho ${BINH} đọc` })).toBeVisible();
  await expect(an.getByRole("button", { name: `Gửi CV cho ${BINH} đọc` })).toBeVisible();
  await an.waitForTimeout(1_000);
  expect(msgFrames(frames), "khung msg đã đi ra khi chưa bấm gửi").toEqual([]);
  expect((await sentOf(an)).filter((s) => s.includes('"draft"') || s.includes('"win"')), "nội dung tin có draft/win đã niêm phong").toEqual([]);
  await expect(binh.locator(".bubble")).toHaveCount(0);
  await expect(binh.getByText("Gửi lời chào đầu tiên nhé.")).toBeVisible();
  expect(dialogs).toEqual([]);
});

test("màn xác nhận hiện nguyên chữ sẽ gửi; bấm Không gửi thì vẫn không có khung nào", async ({}, testInfo) => {
  await an.getByRole("button", { name: `Gửi thư cho ${BINH} đọc` }).click();
  await heading(an, `Gửi thư cho ${BINH}`);
  await expect(an.getByText(`${BINH} đọc và chép được nội dung dưới đây.`)).toBeVisible();
  const preview = an.getByTestId("share-preview");
  await expect(preview).toContainText(LETTER_FIRST_WORDS);
  await expect(an.getByTestId("share-label")).toHaveText("Bản nháp thư · Backend-Entwickler");
  // Thông tin liên hệ nhập ở bước trước không tự lọt vào chữ sẽ gửi.
  const shown = (await preview.textContent())!;
  for (const secret of Object.values(CONTACT)) expect(shown, secret).not.toContain(secret);
  await layout(an, testInfo, "share-letter");
  await an.getByRole("button", { name: "Không gửi" }).click();
  await heading(an, "Xuất file");
  await an.getByText(`Nhờ ${BINH} đọc`).click();
  await an.waitForTimeout(500);
  expect(msgFrames(frames)).toEqual([]);
  await expect(binh.locator(".bubble")).toHaveCount(0);
});

test("gửi bản nháp thư: người kia thấy thẻ đúng vai trò và đoạn thư; server chỉ thấy bản mã (T2); liên hệ không đi kèm (T5)", async () => {
  await an.getByRole("button", { name: `Gửi thư cho ${BINH} đọc` }).click();
  await an.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(an.getByText("Đã gửi ✓")).toBeVisible();

  const card = binh.getByTestId("draft-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Bản nháp thư · Backend-Entwickler");
  await card.getByText("Mở ra đọc").click();
  await expect(binh.getByTestId("draft-body")).toContainText(LETTER_FIRST_WORDS);
  await expect(binh.getByTestId("draft-body")).toContainText("Genau dort entscheidet sich");
  // Bong bóng thường thì nhấn giữ là mở bảng của app; thân bản nháp vẫn bôi đen được từng đoạn để góp ý.
  await expect(binh.getByTestId("draft-body")).toHaveCSS("user-select", "text");
  await binh.getByTestId("draft-body").click({ button: "right" });
  await expect(binh.getByRole("dialog", { name: "Tin nhắn" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Góp ý" })).toBeVisible();
  const cardText = (await card.textContent())!;
  for (const secret of Object.values(CONTACT)) expect(cardText, secret).not.toContain(secret);

  // T2: đúng một khung msg đi ra, và không một khung nào mang đoạn thư ở dạng đọc được.
  const sent = msgFrames(frames);
  expect(sent).toHaveLength(1);
  for (const frame of frames) for (const piece of [LETTER_FIRST_WORDS, "Zahlungsplattform", "Nordpay", "Backend-Entwickler", "Genau dort"]) expect(frame, piece).not.toContain(piece);
  // Đối chứng, để "không thấy" có nghĩa: chữ đó CÓ nằm trong nội dung ngay trước khi niêm phong, và máy người kia CÓ mở ra được.
  const plain = (await sentOf(an)).filter((s) => s.includes('"draft"'));
  expect(plain.length).toBeGreaterThan(0);
  for (const s of plain) {
    expect(s).toContain(LETTER_FIRST_WORDS);
    for (const secret of Object.values(CONTACT)) expect(s, `nội dung gửi đi chứa ${secret}`).not.toContain(secret);
  }
  expect((await gotOf(binh)).some((s) => s.includes('"draft"') && s.includes(LETTER_FIRST_WORDS))).toBe(true);
  // Bên gửi cũng thấy thẻ của mình, nhưng không có nút Góp ý (chỉ dành cho người nhận).
  await backToChat(an, BINH);
  await expect(an.getByTestId("draft-card")).toBeVisible();
  await expect(an.getByTestId("draft-card").getByRole("button", { name: "Góp ý" })).toHaveCount(0);
});

test("Góp ý: nút chỉ đưa chữ vào ô soạn, không tự gửi", async () => {
  const before = (await binh.locator(".bubble").count());
  await binh.getByTestId("draft-card").getByRole("button", { name: "Góp ý" }).click();
  await expect(binh.getByLabel("Tin nhắn mới")).toHaveValue(/^Góp ý về bản nháp thư “Backend-Entwickler”: /);
  await binh.waitForTimeout(500);
  expect(await binh.locator(".bubble").count()).toBe(before);
  await binh.getByLabel("Tin nhắn mới").fill("");
});

test("T4: tin vui là số, không có tên công ty; người kia bấm Động viên, bên gửi thấy", async ({}, testInfo) => {
  await openTracker(an);
  await an.getByRole("button", { name: `Báo tin vui cho ${BINH}` }).click();
  await heading(an, `Báo tin vui cho ${BINH}`);
  const preview = (await an.getByTestId("share-preview").textContent())!;
  expect(preview).toMatch(/^Hôm nay mình đã nộp 1 đơn/);
  expect(preview).not.toContain(SECRET_FIRM);
  await layout(an, testInfo, "share-win");
  const before = msgFrames(frames).length;
  await an.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(an.getByText("Đã gửi ✓")).toBeVisible();
  expect(msgFrames(frames)).toHaveLength(before + 1);

  const line = binh.getByTestId("win-line");
  await expect(line).toBeVisible();
  await expect(line).toContainText("Hôm nay mình đã nộp 1 đơn");
  // Thứ máy người kia mở ra từ hộp, nguyên văn: không có tên công ty hay tên vị trí.
  const got = (await gotOf(binh)).filter((s) => s.includes('"win"'));
  expect(got).toHaveLength(1);
  for (const secret of [SECRET_FIRM, FIRM_AD.title, "arbeitnow"]) expect(got[0], secret).not.toContain(secret);
  expect(JSON.parse(got[0]!).win).toEqual({ day: TODAY, count: 1, streak: 1 });
  expect(await binh.locator("body").innerText()).not.toContain(SECRET_FIRM);
  for (const frame of frames) expect(frame).not.toContain(SECRET_FIRM);

  // Người kia động viên.
  await binh.getByRole("button", { name: "Động viên" }).click();
  await expect(binh.getByRole("dialog", { name: "Động viên" })).toBeVisible();
  await binh.getByRole("dialog", { name: "Động viên" }).getByRole("button", { name: CHEERS.tuhao }).click();
  await expect(binh.getByRole("dialog")).toHaveCount(0);
  await expect(binh.getByText("Bạn đã động viên rồi ✓")).toBeVisible();

  await backToChat(an, BINH);
  await expect(an.getByTestId("cheer-line")).toHaveText(CHEERS.tuhao);
  // Tin vui của chính mình không có nút Động viên.
  await expect(an.getByRole("button", { name: "Động viên" })).toHaveCount(0);
});

test("T1: máy người kia gửi draft hỏng (đã niêm phong bằng khóa phòng): hiện chữ thường, không thẻ, không script", async () => {
  await expect(an.getByTestId("draft-card")).toHaveCount(1); // chỉ có bản nháp thật của An
  const base = { kind: "letter", role: "Vai", body: "Nội dung" };
  const broken: [string, Record<string, unknown>][] = [
    ["khóa lạ", { draft: { ...base, evil: 1 } }],
    ["kiểu lạ", { draft: { ...base, kind: "html" } }],
    ["ký tự đảo chiều", { draft: { ...base, body: "abc\u202Edef" } }],
    ["body quá trần", { draft: { ...base, body: "a".repeat(7_001) } }],
    ["hai trường cùng lúc", { draft: base, win: { day: TODAY, count: 1, streak: 1 } }],
    ["không phải đối tượng", { draft: "<img src=x onerror=window.hacked=1>" }],
  ];
  for (const [i, [why, extra]] of broken.entries()) {
    await binh.evaluate((e) => { (window as unknown as Spy).__inject = e; }, extra);
    await say(binh, `HONG ${i + 1} ${why} <img src=x onerror="window.hacked=1">`);
    // Tin hiện bằng chữ thường, nguyên văn.
    await expect(an.getByText(`HONG ${i + 1} ${why} <img src=x onerror="window.hacked=1">`)).toBeVisible();
  }
  await binh.evaluate(() => { (window as unknown as Spy).__inject = null; });
  // Hộp có thật sự mang trường hỏng đi (không phải tin thường): máy An mở ra được và thấy `draft`.
  const got = (await gotOf(an)).filter((s) => s.includes("HONG"));
  expect(got).toHaveLength(broken.length);
  for (const s of got) expect(s).toMatch(/"draft"/);
  // Nhưng không thẻ nào được dựng, không script nào chạy, không phần tử nào do chữ độc tạo ra.
  await expect(an.getByTestId("draft-card")).toHaveCount(1);
  await expect(an.getByTestId("win-line")).toHaveCount(1); // chỉ tin vui thật ở bước trước
  await expect(an.getByTestId("cheer-line")).toHaveCount(1);
  expect(await an.evaluate(() => "hacked" in window)).toBe(false);
  expect(await an.locator("img[src='x']").count()).toBe(0);
  await expect(an.getByRole("alert")).toHaveCount(0);
});

test("đối chứng của T1: cùng đường bơm với một draft HỢP LỆ thì thẻ hiện, role chứa HTML chỉ là chữ", async () => {
  const role = "<img src=x onerror=window.hacked=1>";
  await binh.evaluate((r) => { (window as unknown as Spy).__inject = { draft: { kind: "cv", role: r, body: "Zeile eins\nZeile zwei <script>window.hacked=1</script>" } }; }, role);
  await say(binh, "HONG hợp lệ");
  await binh.evaluate(() => { (window as unknown as Spy).__inject = null; });
  const card = an.getByTestId("draft-card").last();
  await expect(card).toContainText(`Bản nháp CV · ${role}`);
  await card.getByText("Mở ra đọc").click();
  await expect(card.getByTestId("draft-body")).toContainText("Zeile zwei <script>window.hacked=1</script>");
  expect(await an.evaluate(() => "hacked" in window)).toBe(false);
  expect(await an.locator("img[src='x']").count()).toBe(0);
});

test("bố cục 375 px: thẻ bản nháp (kể cả role 80 ký tự và chữ dài không khoảng trắng) không tràn ngang", async ({}, testInfo) => {
  const role = "W".repeat(80);
  const body = `${"Donaudampfschifffahrtsgesellschaft".repeat(30)}\n${"x".repeat(900)}`;
  await binh.evaluate(([r, b]) => { (window as unknown as Spy).__inject = { draft: { kind: "letter", role: r, body: b } }; }, [role, body]);
  await say(binh, "HONG dài");
  await binh.evaluate(() => { (window as unknown as Spy).__inject = null; });
  const long = an.getByTestId("draft-card").last();
  await expect(long).toContainText(role);
  await long.getByText("Mở ra đọc").click();
  for (const [page, who] of [[an, "An"], [binh, "Bình"]] as const) {
    await page.emulateMedia({ colorScheme: "light" });
    // Bên Bình cũng mở thẻ thật để đo cả phần chữ.
    if (page === binh) await expect(page.getByTestId("draft-card").first()).toBeVisible();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const width of [375, 390, 440]) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(0))));
        const found = await page.evaluate(() => {
          const cards = [...document.querySelectorAll("[data-testid=draft-card]")].map((el) => {
            const r = el.getBoundingClientRect();
            const bubble = el.closest(".bubble")!.getBoundingClientRect();
            const body = el.querySelector("[data-testid=draft-body]");
            return { left: r.left, right: r.right, bubbleRight: bubble.right, bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0 };
          });
          const small = [...document.querySelectorAll("[data-testid=draft-card] button")].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent);
          return { scrollWidth: document.documentElement.scrollWidth, cards, small };
        });
        expect(found.scrollWidth, `${who} ${scheme} ${width}px: cuộn ngang`).toBe(width);
        expect(found.small, `${who} ${scheme} ${width}px: nút thấp hơn 44px`).toEqual([]);
        for (const card of found.cards) {
          expect(card.left, `${who} ${width}px`).toBeGreaterThanOrEqual(0);
          expect(card.right, `${who} ${scheme} ${width}px: thẻ vượt mép phải`).toBeLessThanOrEqual(width);
          expect(card.bodyOverflow, `${who} ${scheme} ${width}px: chữ tràn khỏi khung`).toBeLessThanOrEqual(0);
        }
        if (width === 375) await page.screenshot({ path: testInfo.outputPath(`card-${who}-${scheme}-375.png`) });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "light" });
  }
});
