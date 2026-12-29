// Lộ trình: chọn nhịp, xem khoảng xong, hỏi lại mỗi tuần, và kiểm tra cuối chủ đề bằng câu chưa từng gặp.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { grade } from "../src/study/schedule";
import type { Check } from "../src/study/types";
import { learnerWithCode, restored, start } from "./drillSetup";
import { layout } from "./layout";
import { openApp, tab } from "./phone";
import { finishLesson, tap, type } from "./study";
import { plant, secret } from "./vault";

test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

let an: Page, code: string;
const IP = 91, DAY = 24 * 3600_000;
const sent: { url: string; method: string; body: string }[] = [];
const topic = deck.lessons[0]!, checks = deck.checks.get(topic.id)!;
const row = (page = an) => page.getByRole("button", { name: /^Lộ trình/ });
const pick = (group: string, value: number) => an.getByRole("group", { name: group }).getByText(String(value), { exact: true }).click();
const both = async (name: string, info: Parameters<typeof layout>[1]) => {
  for (const scheme of ["light", "dark"] as const) await layout(an, info, name, scheme);
  await an.emulateMedia({ colorScheme: "light" });
};
let ahead = 0;
/** Mở lại app sau chừng này ngày. */
const later = async (days: number) => {
  ahead += days;
  await an.clock.setSystemTime(Date.now() + ahead * DAY);
  await an.reload();
  await openApp(an, "Học tiếng Đức");
  await expect(row()).toBeVisible();
};
/** Câu trả lời đầu tuần đã xuống máy. Ghi mất vài phần nghìn giây, mà test thì mở lại app ngay sau cú chạm. */
const kept = async () => {
  const monday = new Date(Date.now() + ahead * DAY - ((new Date(Date.now() + ahead * DAY).getDay() + 6) % 7) * DAY).toLocaleDateString("sv");
  await expect.poll(async () => (await secret(an, "study")).plan.seen).toBe(monday);
};
const goal = (days: number) => an.getByLabel("Ngày muốn xong (không bắt buộc)").fill(new Date(Date.now() + (ahead + days) * DAY).toISOString().slice(0, 10));
/** Trả lời một câu kiểm tra. */
const reply = async (check: Check, right: boolean) => {
  if (check.kind === "write") await type(an, right ? check.text : "Hallo");
  else await tap(an, right ? check.question.right : check.question.wrong[0]!);
  if (right) await an.clock.fastForward(1300); else await tap(an, "Tiếp");
};

test.beforeAll(async ({ browser }) => {
  ({ page: an, code } = await learnerWithCode(browser, IP));
  // Câu kiểm tra dùng giọng của máy, mà máy chạy test có giọng Đức hay không là hên xui: giả một giọng, tắt được bằng "cam".
  await an.addInitScript(() => {
    const voice = { lang: "de-DE", name: "Test", localService: true, default: true, voiceURI: "test" };
    SpeechSynthesis.prototype.getVoices = () => (localStorage.getItem("cam") ? [] : [voice as SpeechSynthesisVoice]);
    SpeechSynthesis.prototype.speak = () => undefined;
    Object.defineProperty(SpeechSynthesisUtterance.prototype, "voice", { set: () => undefined }); // chỉ nhận giọng thật
  });
  an.on("request", (r) => { if (!r.url().startsWith("blob:")) sent.push({ url: r.url(), method: r.method(), body: r.postData() ?? "" }); });
});

test("chưa bật: chỉ một hàng, nút học vẫn như cũ. Xem thử rồi quay lại thì chưa lưu gì", async ({}, info) => {
  await expect(row()).toContainText("Chọn nhịp học");
  await expect(an.getByRole("button", { name: "Học 10 từ hôm nay" })).toBeVisible();
  await expect(an.getByText("buổi")).toHaveCount(0);
  await both("hoc-chua-bat", info);
  await row().click();
  await expect(an.getByRole("heading", { name: /^tháng \d+/ })).toBeVisible();
  await expect(an.getByText("Cần 20 lần gặp lại mới đủ tin. Đã có 0.")).toBeVisible();
  await pick("Số buổi mỗi tuần", 6);
  await both("lo-trinh", info);
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(row()).toContainText("Chọn nhịp học");
  expect((await secret(an, "study"))?.plan ?? null).toBeNull();
});

test("học thưa hơn thì xong muộn hơn; ngày đích không kịp thì nói thật và chỉ cách sửa", async ({}, info) => {
  await row().click();
  const when = async () => (await an.locator(".plan__when h2").innerText());
  await pick("Số buổi mỗi tuần", 7);
  const fast = await when();
  await pick("Số buổi mỗi tuần", 2);
  expect(await when()).not.toBe(fast);
  const invite = an.getByText("Chọn ngày", { exact: true }); // iPhone vẽ ô ngày trống thành ô trắng trơn
  await expect(invite).toBeVisible();
  await goal(330);
  await expect(invite).toHaveCount(0);
  await expect(an.getByText(/^Nhịp này thì không kịp\. Cần [3-7] buổi mỗi tuần\.$/)).toBeVisible();
  await both("lo-trinh-khong-kip", info);
  await an.getByRole("button", { name: /^Đổi thành/ }).click();
  await expect(an.getByText("Kịp với nhịp này.")).toBeVisible();
  await goal(20);
  await expect(an.getByText("Học mỗi ngày cũng không kịp ngày này.")).toBeVisible();
  await an.getByRole("button", { name: /^Dời đích tới/ }).click();
  await expect(an.getByText("Kịp với nhịp này.")).toBeVisible();
  await an.getByRole("button", { name: "Bỏ ngày đích" }).click();
  await expect(an.getByText("Kịp với nhịp này.")).toHaveCount(0);
  await expect(invite).toBeVisible();
});

test("bật: nút chính là buổi học; học xong một buổi thì tuần này có một buổi, và vẫn giữ lửa", async ({}, info) => {
  await pick("Số buổi mỗi tuần", 4);
  sent.length = 0;
  await tap(an, "Bật lộ trình");
  await expect(row()).toContainText("Tuần này 0/4 buổi");
  await expect(row()).toContainText(/xong \d+(\/\d{4})? – \d+\/\d{4}/);
  await expect(an.getByRole("button", { name: "Học buổi hôm nay · 15 phút" })).toBeVisible();
  await both("hoc-co-lo-trinh", info);
  const size = an.viewportSize()!;
  await an.setViewportSize({ width: 375, height: 812 });
  expect(await row().getByText(/^xong/).evaluate((el) => el.getClientRects().length), "khoảng tháng bị cắt đôi ở cỡ 375").toBe(1);
  await an.setViewportSize(size);
  await start(an);
  const seen = new Set<string>();
  await an.exposeFunction("sawDrill", (kind: string) => { seen.add(kind); });
  await an.evaluate(() => new MutationObserver(() => { const kind = document.querySelector("[data-drill]")?.getAttribute("data-drill"); if (kind) (window as any).sawDrill(kind); }).observe(document.body, { subtree: true, childList: true }));
  await finishLesson(an);
  await expect(an.getByRole("heading", { name: "Xong bài hôm nay" })).toBeVisible();
  expect([...seen].sort()).toEqual(expect.arrayContaining(["hear", "question", "rule", "say"]));
  await tap(an, "Xong");
  await expect(row()).toContainText("Tuần này 1/4 buổi");
  await expect(an.getByRole("button", { name: "Học thêm" })).toBeVisible();
});

test("tấn công: chỉ API tiến độ được gọi, và chỉ nhận bản mã", async () => {
  await expect(an.getByText("Đã lưu bản sao")).toBeVisible();
  const calls = sent.filter(({ url }) => url.includes("/api/"));
  expect(calls.filter(({ url }) => !/\/api\/study(\/[\w-]{22})?$/.test(url)).map(({ url }) => url)).toEqual([]);
  const puts = calls.filter(({ method }) => method === "PUT");
  expect(puts.length).toBeGreaterThan(0);
  for (const { body } of puts) {
    expect(Object.keys(JSON.parse(body)).sort()).toEqual(["box", "version"]);
    // Dò cả dấu nháy: "de-" ba ký tự thì bản mã ngẫu nhiên có lúc trùng, còn dấu nháy không bao giờ có trong base64url.
    expect(body).not.toMatch(/"(sessions|minutes|goal|recalls|de-)/);
    expect(JSON.parse(body).box).toMatch(/^[\w-]{40,}$/);
  }
});

test("sang tuần: hỏi một lần, chạm một cái là xong, mở lại không hỏi nữa", async ({}, info) => {
  await later(7);
  await expect(an.getByRole("heading", { name: "Tuần qua bạn học 1 buổi" })).toBeVisible();
  await expect(an.getByRole("button", { name: "Giữ 4 buổi mỗi tuần" })).toBeVisible();
  await both("sang-tuan", info);
  await tap(an, "Giảm còn 2 buổi");
  await expect(an.getByRole("heading", { name: /^Tuần/ })).toHaveCount(0);
  await expect(row()).toContainText("Tuần này 0/2 buổi");
  await kept();
  await later(0);
  await expect(an.getByRole("heading", { name: /^Tuần/ })).toHaveCount(0);
});

test("nghỉ hai tuần rồi mở lại: không thấy nợ, không đếm buổi đã lỡ", async ({}, info) => {
  await later(14);
  await expect(an.getByRole("heading", { name: "Tuần mới, học tiếp từ hôm nay" })).toBeVisible();
  await both("nghi-hai-tuan", info);
  const text = await an.locator("main").innerText();
  expect(text).not.toMatch(/nợ|lỡ|trễ|bù|quá hạn/i);
  expect(text).not.toMatch(/ 0 buổi$/m);
  expect(await an.locator("main .error, main .danger").count()).toBe(0);
  await tap(an, "Giữ 2 buổi mỗi tuần");
  await expect(an.getByRole("heading", { name: /^Tuần/ })).toHaveCount(0);
  await kept();
});

test("gặp hết từ của chủ đề thì có bài kiểm tra; câu nghe giấu chữ, thoát giữa chừng thì không ghi gì", async ({}, info) => {
  await expect(an.getByRole("button", { name: /^Kiểm tra chặng/ })).toHaveCount(0);
  const state = grade(undefined, 3, new Date(Date.now() + (ahead - 2) * DAY));
  // reps cao hơn mọi từ vừa học thật: gộp với bản sao thì từ ôn nhiều lần hơn thắng, không thì bản sao trả lại trạng thái cũ.
  await plant(an, { cards: Object.fromEntries(topic.cards.map(({ id }) => [id, { ...state, state: 2, reps: 9, due: Date.now() + (ahead + 5) * DAY }])) });
  await later(0);
  const row = an.getByRole("button", { name: /^Kiểm tra chặng/ });
  await expect(row).toContainText("12 câu chưa từng gặp");
  await both("hoc-co-kiem-tra", info);
  await row.click();
  const first = checks[0]!;
  if (first.kind === "write") throw new Error("câu đầu phải là câu nghe");
  await expect(an.getByRole("button", { name: "Nghe lại" })).toBeVisible();
  await expect(an.getByText(first.question.text)).toHaveCount(0);
  await expect(an.locator(".study .momo")).toHaveCount(0);
  await both("kiem-tra-nghe", info);
  await tap(an, first.question.wrong[0]!);
  await expect(an.getByText(first.question.text)).toBeVisible(); // trả lời rồi mới thấy chữ
  await expect(an.getByText(first.question.why)).toBeVisible();
  await both("kiem-tra-sai", info);
  await an.getByRole("button", { name: "Dừng kiểm tra" }).click();
  await expect(row).toContainText("12 câu chưa từng gặp");
});

test("máy không đọc được tiếng Đức: câu nghe hiện chữ, không có nút nghe bấm vào im lặng", async () => {
  const first = checks[0]!;
  if (first.kind === "write") throw new Error("câu đầu phải là câu nghe");
  await an.evaluate(() => localStorage.setItem("cam", "1"));
  await later(0);
  await an.getByRole("button", { name: /^Kiểm tra chặng/ }).click();
  await expect(an.getByText(first.question.text)).toBeVisible();
  await expect(an.getByRole("button", { name: "Nghe lại" })).toHaveCount(0);
  await expect(an.getByRole("button", { name: first.question.right, exact: true })).toBeVisible();
  await an.getByRole("button", { name: "Dừng kiểm tra" }).click();
  await an.evaluate(() => localStorage.removeItem("cam"));
  await later(0);
});

test("dưới 60%: mời ôn đúng chủ đề đó, mà vẫn đi tiếp được", async ({}, info) => {
  await an.getByRole("button", { name: /^Kiểm tra chặng/ }).click();
  for (const [i, check] of checks.entries()) {
    await expect(an.getByText(`${i + 1}/12`)).toBeVisible();
    if (i === 4) await both("kiem-tra-doc", info);
    if (i === 8) await both("kiem-tra-viet", info);
    await reply(check, i < 7);
  }
  await expect(an.getByRole("heading", { name: "Đúng 7/12 câu" })).toBeVisible();
  await expect(an.locator(".plan__score")).toContainText("4/4 nghe");
  await expect(an.locator(".plan__score")).toContainText("0/4 viết");
  await expect(an.getByText("Muốn đi tiếp cũng được.")).toBeVisible();
  await both("kiem-tra-chua-qua", info);
  await tap(an, `Ôn ${topic.subtitle}`);
  await expect(an.locator(".study__card")).toBeVisible();
  await tap(an, "Dừng học");
  await expect(an.getByRole("button", { name: /^Kiểm tra chặng/ })).toContainText("7/12 · nên ôn lại");
  await expect(an.locator(".path .lesson:disabled")).toHaveCount(0);
});

test("làm lại: nói rõ các câu đã gặp rồi; đủ điểm thì qua, và lịch ôn đứng yên", async ({}, info) => {
  const before = (await secret(an, "study")).cards;
  await an.getByRole("button", { name: /^Kiểm tra chặng/ }).click();
  for (const check of checks) await reply(check, true);
  await expect(an.getByRole("heading", { name: "Đúng 12/12 câu" })).toBeVisible();
  await expect(an.getByText("Bạn đã gặp các câu này")).toBeVisible();
  await both("kiem-tra-qua", info);
  await tap(an, "Xong");
  await expect(an.getByRole("button", { name: /^Kiểm tra chặng/ })).toContainText("12/12 ✓");
  expect((await secret(an, "study")).cards).toEqual(before);
});

test("đủ 20 lần gặp lại thì có con số; tắt lộ trình thì màn Học như cũ, bật lại còn nhịp", async ({}, info) => {
  await plant(an, { recalls: Object.fromEntries(topic.cards.slice(0, 25).map(({ id }, i) => [`2026-12-01 ${id}`, i < 20 ? 1 : 0])) });
  await later(0);
  await row().click();
  await expect(an.getByText("80%", { exact: true })).toBeVisible();
  await both("lo-trinh-con-nho", info);
  await an.getByText("Muốn học quá A1?").click();
  for (const link of await an.locator(".plan details a").all()) {
    expect(await link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(await link.getAttribute("referrerpolicy")).toBe("no-referrer");
  }
  await both("lo-trinh-sau-a1", info);
  await tap(an, "Tắt lộ trình");
  await expect(row()).toContainText("Chọn nhịp học");
  await expect(an.getByRole("button", { name: /^Kiểm tra chặng/ })).toHaveCount(0);
  await row().click();
  await expect(an.getByRole("radio", { name: "2", exact: true })).toBeChecked();
  await tap(an, "Bật lộ trình");
  await expect(row()).toContainText("Tuần này 0/2 buổi");
});

// Để cuối: vào bằng máy thứ hai là thay passkey, máy một mở lại sẽ bị khóa.
test("máy thứ hai vào bằng mã khôi phục: có lại lộ trình và kết quả kiểm tra", async ({ browser }) => {
  await tab(an, "Chat").click();
  await openApp(an, "Học tiếng Đức");
  await expect(an.getByText("Đã lưu bản sao")).toBeVisible();
  const two = await restored(browser, code, IP);
  await openApp(two, "Học tiếng Đức");
  await expect(row(two)).toContainText("/2 buổi");
  await expect(two.getByRole("button", { name: /^Kiểm tra chặng/ })).toContainText("12/12 ✓");
  await two.context().close();
});
