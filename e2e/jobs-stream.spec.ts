import { readFileSync } from "node:fs";
import { type Page, expect, test } from "@playwright/test";
import { type FakeAi, back, layout, openMe, phone, toOverview } from "./jobsSetup";

// Màn chờ AI khi chữ đang tới. `page.route` chỉ trả được cả thân một lần, nên ở đây thay `fetch` của riêng /api/ai bằng một
// luồng SSE do test bơm từng mẩu: nhìn được lúc đang viết dở, bấm Hủy giữa chừng, và thấy app có ngắt lời gọi thật không.

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const IP_BASE = 230; // dải địa chỉ mạng giả riêng
const HOSTILE = "<img src=x onerror=window.__pwned=1>";
const DRAFT = "Bản nháp đang viết, chưa kiểm";

type Streamed = { body: { format?: { name: string }; stream?: boolean; run?: { id: string } }; aborted: boolean; send: (text: string) => void; done: () => void };
type Fake = { on: boolean; calls: Streamed[] };

const stubStream = () => {
  const fake: Fake = { on: false, calls: [] };
  (window as unknown as { __ai: Fake }).__ai = fake;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (!fake.on || input !== "/api/ai") return real(input, init);
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (c) => { controller = c; } });
    const push = (event: object) => controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
    const call: Streamed = {
      body: JSON.parse(String(init!.body)), aborted: false,
      send: (t) => push({ t }),
      done: () => push({ done: true }),
    };
    init?.signal?.addEventListener("abort", () => { call.aborted = true; });
    fake.calls.push(call);
    return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });
  };
};

let an: Page, fake: FakeAi;

const streamOn = () => an.evaluate(() => { (window as unknown as { __ai: Fake }).__ai.on = true; });
const count = () => an.evaluate(() => (window as unknown as { __ai: Fake }).__ai.calls.length);
/** Chờ lời gọi thứ `i` (từ 0) rồi trả tên khuôn của nó. */
async function call(i: number) {
  await expect.poll(count).toBeGreaterThan(i);
  return an.evaluate((n) => {
    const { body } = (window as unknown as { __ai: Fake }).__ai.calls[n]!;
    return { format: body.format?.name ?? null, stream: body.stream };
  }, i);
}
const send = (i: number, text: string) => an.evaluate(([n, t]) => (window as unknown as { __ai: Fake }).__ai.calls[n as number]!.send(t as string), [i, text] as const);
const answer = (i: number, text: string) => an.evaluate(([n, t]) => {
  const c = (window as unknown as { __ai: Fake }).__ai.calls[n as number]!;
  c.send(t as string);
  c.done();
}, [i, text] as const);
const aborted = (i: number) => expect.poll(() => an.evaluate((n) => (window as unknown as { __ai: Fake }).__ai.calls[n]!.aborted, i)).toBe(true);

const waiting = () => an.locator(".jobs__wait");
const cancel = () => waiting().getByRole("button", { name: "Hủy" }).click();
const heading = (name: string | RegExp) => expect(an.getByRole("heading", { name })).toBeVisible();
const versions = async () => {
  const { slots } = (await (await an.request.get("/api/jobs/slots")).json()) as { slots: { slot: string; version: number }[] };
  return slots.map((s) => `${s.slot}:${s.version}`).sort();
};
/** Chữ đang xem trước: hiện nguyên văn làm chữ, không thành thẻ, không chạy, không lộ ngoặc JSON. */
async function inert(text: string) {
  await expect(waiting().getByText(text, { exact: false })).toBeVisible();
  await expect(waiting().getByText(DRAFT)).toBeVisible();
  await expect(waiting().locator("img, script")).toHaveCount(0);
  expect(await waiting().innerText()).not.toMatch(/[{}]|"text"|"summary"/);
  expect(await an.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
}

test.beforeAll(async ({ browser }) => {
  ({ page: an, fake } = await phone(browser, true, IP_BASE));
  await an.addInitScript(stubStream);
  await toOverview(an, fake, "Vy Chờ Chữ");
  await streamOn();
});

test("thử kết nối: đồng hồ, Hủy thì ngắt và không lưu gì", async ({}, testInfo) => {
  await openMe(an);
  await an.getByRole("button", { name: "Đổi AI" }).click();
  const before = await versions();
  await an.getByRole("button", { name: "Thử kết nối" }).click();
  expect(await call(0)).toEqual({ format: null, stream: true });
  await expect(waiting().getByText(/^Đã chờ [1-9]\d* giây$/)).toBeVisible();
  await layout(an, testInfo, "wait-test", "light");
  await cancel();
  await aborted(0);
  await expect(an.getByText("Đã hủy.")).toBeVisible();
  await expect(waiting()).toHaveCount(0);
  await expect(an.getByRole("alert")).toHaveCount(0);
  expect(await versions()).toEqual(before);
  await an.getByRole("button", { name: "Thử kết nối" }).click();
  await call(1);
  await answer(1, "ok");
  await heading("Hồ sơ của bạn");
});

test("phân tích CV: chữ độc chỉ là chữ; rời màn thì ngắt lời gọi", async ({}, testInfo) => {
  await an.getByRole("button", { name: "Sửa CV" }).click();
  await an.getByLabel("Nội dung CV").fill("CV mới của Vy: TypeScript.");
  await an.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  expect((await call(2)).format).toBe("analysis");
  await send(2, `{"summary": "Tóm tắt dở ${HOSTILE}`);
  await inert(HOSTILE);
  await layout(an, testInfo, "wait-analysis", "light");
  await layout(an, testInfo, "wait-analysis", "dark");
  await an.emulateMedia({ colorScheme: "light" });
  const before = await versions();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await aborted(2);
  await heading("Hồ sơ của bạn");
  await expect(an.getByRole("alert")).toHaveCount(0);
  expect(await versions()).toEqual(before);
});

test("hỏi thêm: thấy câu hỏi đang viết, Hủy rồi Thử lại", async () => {
  await an.getByRole("button", { name: "Kể thêm chuyện" }).click();
  expect((await call(3)).format).toBe("question_turn");
  await send(3, '{"question": "Bạn tự hào');
  await inert("Bạn tự hào");
  await cancel();
  await aborted(3);
  await expect(an.getByText("Chưa lấy được câu hỏi.")).toBeVisible();
  await an.getByRole("button", { name: "Thử lại" }).click();
  await call(4);
  await answer(4, JSON.stringify({ question: "Bạn tự hào về điều gì?", done: null }));
  await heading("Bạn tự hào về điều gì?");
  await an.getByRole("button", { name: "Quay lại" }).click();
});

test("chấm tin: điểm từng tin hiện khi tới, Hủy thì bỏ, chỉ bản đầy đủ được giữ", async ({}, testInfo) => {
  const ad = (id: string) => ({
    id: `arbeitnow:${id}`, source: "arbeitnow", title: `Tin ${id}`, company: "Haus GmbH", location: "Berlin", remote: false,
    url: `https://www.arbeitnow.com/jobs/companies/haus/${id}`, posted: new Date().toISOString().slice(0, 10), tags: [], text: "Mô tả.",
  });
  await an.route("**/api/jobs/search", (route) => route.fulfill({ json: { ads: [ad("mot"), ad("hai")], sources: [{ source: "arbeitnow", state: "fresh", fetchedAt: Date.now() }] } }));
  await back(an);
  await an.getByRole("button", { name: "Tìm", exact: true }).click();
  const first = an.locator("article", { has: an.getByRole("heading", { name: "Tin mot" }) });
  const second = an.locator("article", { has: an.getByRole("heading", { name: "Tin hai" }) });
  await an.getByRole("button", { name: "Xếp theo độ hợp" }).click();
  expect((await call(5)).format).toBe("scores");
  await send(5, `{"scores":[{"ad":"a1","score":81,"reasons":["${HOSTILE}"]},{"ad":"a2","sco`);
  await expect(first.getByText("Điểm AI (chưa kiểm): 81/100")).toBeVisible();
  await expect(second.getByText("Điểm AI")).toHaveCount(0);
  await expect(an.getByText("AI đang chấm: 1/2 tin đã có điểm")).toBeVisible();
  await expect(an.getByText(DRAFT)).toBeVisible();
  await layout(an, testInfo, "wait-scores", "light");
  await cancel();
  await aborted(5);
  await expect(an.getByText("Điểm AI")).toHaveCount(0);
  await an.getByRole("button", { name: "Xếp theo độ hợp" }).click();
  await call(6);
  await answer(6, JSON.stringify({ scores: [{ ad: "a1", score: 70, reasons: [HOSTILE] }, { ad: "a2", score: 40, reasons: [] }] }));
  await expect(first.getByText("Điểm AI: 70/100")).toBeVisible();
  await expect(second.getByText("Điểm AI: 40/100")).toBeVisible();
  await first.getByRole("button", { name: "Tin mot" }).click();
  await expect(an.getByText(HOSTILE)).toBeVisible(); // lý do của AI cũng chỉ là chữ
  await expect(first.locator("img")).toHaveCount(0);
  await back(an);
});

const paragraphs = readFileSync("test/unit/jobs/fixtures/letter-de.txt", "utf8").trim().split(/\n\s*\n/).map((p) => p.replace(" Ab dem 1. April könnte ich bei Ihnen anfangen.", ""));
const LETTER = JSON.stringify({
  contactPerson: null,
  paragraphs: paragraphs.map((text, i) => ({ kind: ["problem", "evidence", "person", "close"][i], text, source: { from: "ai", quote: null } })),
});
const CV_JSON = JSON.stringify({ headline: null, experience: [], education: [], skills: [{ label: "Sprachen", text: "TypeScript, SQL", source: { from: "ai", quote: null } }] });

test("soạn hồ sơ: đọc tin, chọn chuyện, thư và CV hiện cùng lúc; Hủy giữa chừng không ghi phần dở", async ({}, testInfo) => {
  // Cần một câu trả lời để làm "chuyện".
  await openMe(an);
  await an.getByRole("button", { name: "Kể thêm chuyện" }).click();
  await call(7);
  await answer(7, JSON.stringify({ question: "Kể một chuyện?", done: null }));
  await an.getByLabel("Câu trả lời của bạn").fill("Ở Nordpay tôi giữ hệ thống thanh toán cho 2 Mio. người dùng không sập.");
  await an.getByRole("button", { name: "Trả lời" }).click();
  await call(8);
  await answer(8, JSON.stringify({ question: null, done: true }));
  // AI báo đủ thì nói ra và chờ bấm, không tự rời màn.
  await expect(an.getByText("Đủ rồi. AI không cần hỏi thêm.")).toBeVisible();
  await an.getByRole("button", { name: "Xong" }).click();
  await heading("Hồ sơ của bạn");
  await back(an);

  await an.getByRole("button", { name: "Soạn hồ sơ ứng tuyển" }).click();
  await an.getByRole("button", { name: "Soạn cho một tin mới" }).click();
  await an.getByLabel("Tin tuyển dụng").fill("Backend-Entwickler (m/w/d) bei Beispiel GmbH. Sie betreuen unsere Zahlungsplattform im kleinen Team.");
  await an.getByRole("button", { name: "Đọc tin" }).click();
  expect((await call(9)).format).toBe("ad_reading");
  await send(9, '{"role":"Backend-Entwickler","company":"Beispiel GmbH","lang":"de","must":["TypeScript thật');
  await inert("TypeScript thật");
  await layout(an, testInfo, "wait-ad", "light");
  await answer(9, '"],"culture":["kleines Team"],"hypotheses":["Họ cần người giữ hệ thống (đoán).","Họ cần tốc độ (đoán).","Họ đang mở rộng (đoán)."],"aiNotice":false}');
  await heading("Họ cần gì?");
  await an.getByRole("region", { name: "Giả thuyết 1" }).getByRole("button", { name: "Đúng" }).click();
  await an.getByRole("button", { name: "Tiếp" }).click();

  expect((await call(10)).format).toBe("story_pick");
  await send(10, '{"answer":0,"reason":"Chuyện cụ thể');
  await inert("Chuyện cụ thể");
  await answer(10, ' nhất."}');
  await expect(an.getByText("AI đề xuất vì: Chuyện cụ thể nhất.")).toBeVisible();

  const letterPart = waiting().getByRole("region", { name: "Thư", exact: true });
  const cvPart = waiting().getByRole("region", { name: "CV", exact: true });
  // Một chạm: lưu chuyện rồi viết luôn, đúng một lượt mỗi bên.
  await an.getByRole("button", { name: "Viết với chuyện này" }).click();
  await heading("Viết hồ sơ");
  expect([(await call(11)).format, (await call(12)).format]).toEqual(["planned_letter", "planned_cv"]);
  const before = await versions();
  expect(await count()).toBe(13);
  // AI đối chiếu yêu cầu trước khi viết: người dùng thấy bước đó, không phải nhìn màn chờ trống.
  await send(11, '{"plan":{"matches":[{"need":"SQL từ tin","proof":"BIMATPROOF"}],"gaps":[],"angle":"x"},');
  await expect(waiting().getByRole("region", { name: "Yêu cầu bạn đáp ứng" }).getByText("SQL từ tin")).toBeVisible();
  await expect(letterPart.getByText("Chưa có chữ nào.")).toBeVisible();
  await an.waitForTimeout(150); // xem trước vẽ tối đa một lần mỗi 100 ms
  await send(11, '"contactPerson":null,"paragraphs":[{"kind":"problem","text":"Thư đang viết');
  await send(12, '{"headline":{"text":"CV đang viết');
  await expect(letterPart.getByText("Thư đang viết")).toBeVisible();
  await expect(cvPart.getByText("CV đang viết")).toBeVisible();
  await expect(letterPart.getByText("CV đang viết")).toHaveCount(0);
  await layout(an, testInfo, "wait-write", "light");
  await layout(an, testInfo, "wait-write", "dark");
  await an.emulateMedia({ colorScheme: "light" });
  await cancel();
  await aborted(11);
  await aborted(12);
  await expect(an.getByText("Đã hủy.")).toBeVisible();
  await expect(an.getByRole("alert")).toHaveCount(0);
  expect(await versions()).toEqual(before);

  // Thư xong trước thì được lưu; hủy sau đó chỉ bỏ CV.
  await an.getByRole("button", { name: "Viết thư và CV" }).click();
  await call(14);
  await answer(13, LETTER);
  await expect(an.getByText("Thư đã có. Còn CV.")).toBeVisible();
  await cancel();
  await aborted(14);
  await an.getByRole("button", { name: "Viết CV" }).click();
  expect((await call(15)).format).toBe("planned_cv");
  await answer(15, CV_JSON);
  await heading("Xem lại");
});

test("viết lại thư: xem chữ đang tới, Hủy thì thư cũ còn nguyên", async () => {
  const old = await an.getByLabel("Mở đầu").inputValue();
  const before = await versions();
  await an.getByRole("button", { name: "Trang trọng" }).click();
  expect((await call(16)).format).toBe("planned_letter");
  await send(16, `{"contactPerson":null,"paragraphs":[{"kind":"problem","text":"${HOSTILE}`);
  await inert(HOSTILE);
  await cancel();
  await aborted(16);
  await expect(an.getByText("Đã hủy.")).toBeVisible();
  await expect(an.getByText("Bản xem trước (")).toHaveCount(0);
  await expect(an.getByLabel("Mở đầu")).toHaveValue(old);
  expect(await versions()).toEqual(before);
});

test("đang viết CV thì rời màn: lượt AI được để chạy tiếp, quay lại nối đúng lượt đó; bản CV cũ vẫn dùng lại được", async ({}, testInfo) => {
  const ended: string[] = [];
  an.on("request", (r) => { if (r.method() === "DELETE" && r.url().includes("/api/ai/runs/")) ended.push(r.url().split("/").at(-1)!); });
  const runId = (i: number) => an.evaluate((n) => (window as unknown as { __ai: Fake }).__ai.calls[n]!.body.run!.id, i);

  await an.getByRole("button", { name: "Viết lại CV" }).click();
  await an.getByRole("button", { name: "Viết lại CV mới" }).click();
  await heading("Viết hồ sơ");
  await expect(an.getByRole("button", { name: "Dùng lại CV đã viết" })).toBeVisible();
  await layout(an, testInfo, "write-reuse", "light");
  await an.getByRole("button", { name: "Viết CV" }).click();
  await call(17);
  const id = await runId(17);
  await send(17, '{"headline":{"text":"CV dở');
  await expect(waiting().getByText("CV dở")).toBeVisible();
  await an.getByRole("button", { name: "Quay lại" }).click();
  await aborted(17);
  expect(ended).not.toContain(id); // không bảo server dừng

  await an.getByRole("button", { name: "Mở" }).first().click();
  await expect(an.getByText("Lần trước chưa viết xong.")).toBeVisible();
  await layout(an, testInfo, "write-resume", "light");
  await an.getByRole("button", { name: "Viết tiếp" }).click();
  await call(18);
  expect(await runId(18)).toBe(id);
  await cancel();
  await aborted(18);
  await expect.poll(() => ended).toContain(id); // bấm Hủy thì phải bảo server dừng

  const calls = await count();
  await an.getByRole("button", { name: "Dùng lại CV đã viết" }).click();
  await heading("Xem lại");
  expect(await count()).toBe(calls);
});
