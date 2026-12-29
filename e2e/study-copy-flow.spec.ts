import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type Browser, type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { learnerWithCode, shot, start } from "./drillSetup";
import { layout } from "./layout";
import { haveAccount, newPhone, openApp, tab } from "./phone";
import { doCard, finishLesson, isMeet, tap } from "./study";

// Mất máy không mất bài. Máy thứ hai vào bằng mã khôi phục thì có lại từ đã học; máy hỏng mạng vẫn học được;
// bản sao hỏng thì chỉ bị xóa khi người dùng đồng ý; và server không thấy từ nào.
test.describe.configure({ mode: "serial" });
test.setTimeout(90_000);

let one: Page, two: Page, code: string;
const IP = 45;
const saved = (page: Page) => page.getByText("Đã lưu bản sao");
const path = (page: Page) => page.locator(".path li small").allInnerTexts();
const met = async (page: Page) => (await path(page)).reduce((sum, text) => sum + Number(/(\d+)\/\d+/.exec(text)?.[1] ?? 0), 0);
const owner = async (page: Page) => ({ "X-User": (await (await page.request.get("/api/me")).json()).userId as string });
const slots = async (page: Page): Promise<{ slot: string; box: string; version: number }[]> => (await (await page.request.get("/api/study", { headers: await owner(page) })).json()).slots;
const learn = async (page: Page) => { await start(page); await finishLesson(page); await expect(page.locator(".hero--end")).toBeVisible(); };

/** Máy mới của cùng tài khoản. */
async function another(browser: Browser): Promise<Page> {
  const page = await newPhone(browser, { latitude: 0, longitude: 0 }, IP);
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => { Date.prototype.getHours = () => 15; });
  await page.goto("/");
  await haveAccount(page, "Mã khôi phục");
  await page.getByLabel("Mã khôi phục").fill(code);
  await page.getByRole("button", { name: "Khôi phục" }).click();
  await page.getByRole("button", { name: "Tạo passkey" }).click();
  await expect(page.getByRole("heading", { name: "Chào An" })).toBeVisible();
  return page;
}

/** Đọc két trên máy bằng chính khóa trình duyệt đang giữ. */
const secret = (page: Page, name: "data" | "study"): Promise<any> => page.evaluate(async (name) => {
  const db = await new Promise<IDBDatabase>((resolve) => { const open = indexedDB.open("seelennah", 1); open.onsuccess = () => resolve(open.result); });
  const get = (name: string) => new Promise<any>((resolve) => { const asked = db.transaction("vault").objectStore("vault").get(name); asked.onsuccess = () => resolve(asked.result); });
  const { iv, data } = await get(name);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await get("key"), data);
  db.close();
  return JSON.parse(new TextDecoder().decode(plain));
}, name);
const known = async (page: Page) => Object.keys((await secret(page, "study")).cards).sort();

test.beforeAll(async ({ browser }) => { ({ page: one, code } = await learnerWithCode(browser, IP)); });
test.afterAll(async () => { await one?.context().close(); await two?.context().close(); });

test("học xong một bài: bản sao đã lên server ngay ở màn chúc mừng, chưa cần bấm Xong", async () => {
  await expect(saved(one)).toBeVisible(); // chưa học gì thì không có ô nào
  expect(await slots(one)).toEqual([]);
  await learn(one);
  await expect.poll(async () => (await slots(one)).length).toBe(2); // một chủ đề, và ô ngày
  await tap(one, "Xong");
  await expect(saved(one)).toBeVisible();
  expect(await met(one)).toBe(10);
});

test("đổi máy: có lửa trước cả khi mở Học, rồi đủ 10 từ, và không ghi lại gì", async ({ browser }) => {
  const before = await slots(one);
  two = await another(browser);
  await expect(tab(two, "Học")).toHaveAccessibleName(/1/);
  await openApp(two, "Học tiếng Đức");
  await expect(saved(two)).toBeVisible();
  expect(await path(two)).toEqual(await path(one));
  expect(await slots(two)).toEqual(before);
  await saved(two).scrollIntoViewIfNeeded();
  await shot(two, "ban-sao");
});

test("học ở máy 2, mở lại Học ở máy 1: máy 1 có thêm từ", async () => {
  // Mỗi tài khoản một phiên: chép cookie sang máy 1 để cả hai cùng đăng nhập (như jobs.spec.ts).
  await one.context().addCookies(await two.context().cookies());
  await learn(two);
  await tap(two, "Xong");
  await expect(saved(two)).toBeVisible();
  const now = await met(two);
  expect(now).toBeGreaterThan(10);
  await tab(one, "Chat").click();
  await openApp(one, "Học tiếng Đức");
  await expect.poll(() => met(one)).toBe(now);
});

test("Review Focus 2: phần kéo về tới giữa bài không đổi bài đang học, và Hoàn tác vẫn đúng", async () => {
  await learn(two); // máy 1 chưa biết các từ này
  await tap(two, "Xong");
  await expect(saved(two)).toBeVisible();
  const there = await met(two), here = await met(one);
  expect(there).toBeGreaterThan(here);

  await tab(one, "Chat").click();
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await one.route("**/api/study", async (route) => { await held; await route.continue(); });
  await openApp(one, "Học tiếng Đức");
  await start(one);
  while (await isMeet(one)) await doCard(one);
  const before = await known(one);
  await doCard(one);
  const during = await known(one);
  const answered = one.waitForResponse("**/api/study");
  release();
  await answered;
  await one.unroute("**/api/study");
  await one.waitForTimeout(500); // chờ thật: phần kéo về đã giải mã xong, nếu có gộp nhầm thì đã gộp
  expect(await known(one)).toEqual(during);
  await tap(one, "Hoàn tác");
  await expect.poll(() => known(one)).toEqual(before);
  await tap(one, "Dừng học");
  // Đóng bài thì mới gộp: đủ phần của máy 2.
  await expect.poll(() => met(one)).toBeGreaterThanOrEqual(there);
  await expect(saved(one)).toBeVisible();
});

test("mất mạng: vẫn học được, app nói chưa lưu; có mạng lại thì lưu", async () => {
  await two.context().setOffline(true);
  await learn(two);
  await tap(two, "Xong");
  await expect(two.getByText("Chưa lưu được bản sao. Sẽ thử lại lần sau.")).toBeVisible();
  await two.context().setOffline(false);
  await tab(two, "Chat").click();
  await openApp(two, "Học tiếng Đức");
  await expect(saved(two)).toBeVisible();
});

test("ô bị sửa: không đè, hỏi rồi mới tạo bản sao mới, không mất từ nào trên máy", async ({}, testInfo) => {
  const words = await met(two), rows = await slots(two);
  for (const { slot, version } of rows) {
    const put = await two.request.put(`/api/study/${slot}`, { data: { box: "A".repeat(80), version }, headers: { ...(await owner(two)), Origin: new URL(two.url()).origin } });
    expect(put.status()).toBe(200);
  }
  await tab(two, "Chat").click();
  await openApp(two, "Học tiếng Đức");
  await expect(two.getByText("Không đọc được bản sao.")).toBeVisible();
  await expect(two.getByRole("button", { name: "Tạo bản sao mới" })).toBeInViewport({ ratio: 1 }); // không phải cuộn đi tìm
  expect((await slots(two)).every(({ box }) => box === "A".repeat(80))).toBe(true);
  for (const scheme of ["light", "dark"] as const) await layout(two, testInfo, "ban-sao-hong", scheme);
  await two.emulateMedia({ colorScheme: "light" });
  await shot(two, "ban-sao-hong");

  await two.getByRole("button", { name: "Tạo bản sao mới" }).click();
  await expect(two.getByText("Từ chỉ có trong bản sao cũ sẽ mất.")).toBeVisible();
  await two.getByRole("button", { name: "Không" }).click();
  await expect(two.getByText("Không đọc được bản sao.")).toBeVisible();
  await two.getByRole("button", { name: "Tạo bản sao mới" }).click();
  await two.getByRole("button", { name: "Tạo bản sao mới" }).click();
  await expect(saved(two)).toBeVisible();
  expect(await met(two)).toBe(words);
  expect((await slots(two)).some(({ box }) => box === "A".repeat(80))).toBe(false);
});

test("dò toàn bộ dữ liệu server: không có từ, chủ đề, ngày học hay khóa", async () => {
  const vault = await secret(two, "data"), study = await secret(two, "study");
  const ids = Object.keys(study.cards);
  expect(ids.length).toBeGreaterThan(20);
  expect(study.days).toHaveLength(1);
  const secrets = [vault.studyKey, ...ids, ...deck.lessons.map((lesson) => `lesson:${lesson.id}`), `"${study.days[0]}"`];
  expect(vault.studyKey).toMatch(/^[\w-]{43}$/);
  const files = readdirSync(".wrangler/e2e", { recursive: true, withFileTypes: true }).filter((file) => file.isFile());
  let sawSlots = false;
  for (const file of files) {
    const data = readFileSync(join(file.parentPath, file.name));
    sawSlots ||= data.includes("study_slot");
    for (const secret of secrets) expect(data.includes(secret), `${file.name} chứa ${secret}`).toBe(false);
  }
  expect(sawSlots).toBe(true);
});
