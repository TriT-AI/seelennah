// Ngữ pháp: danh sách điểm, bài của một điểm qua ba bậc, và điểm cũ trộn vào bài mỗi ngày.
import { type Page, expect, test } from "@playwright/test";
import { deck } from "../src/study/decks/de";
import { written } from "../src/study/order";
import { learner, shot, start } from "./drillSetup";
import { layout } from "./layout";
import { openApp } from "./phone";
import { answerCard, arrange, doCard, finishLesson, pointOf, questionOf, sentenceOf, tap, type, typedOf } from "./study";

test.describe.configure({ mode: "serial" });
test.setTimeout(60_000);

let an: Page;
const sent: { url: string; body: string }[] = [];
const [first, second, third] = deck.grammar as [typeof deck.grammar[number], typeof deck.grammar[number], typeof deck.grammar[number]];
const kind = () => an.locator("[data-drill]").getAttribute("data-drill");
const row = () => an.getByRole("button", { name: /^Ngữ pháp/ });
const point = (title: string) => an.locator(".grammar__point").filter({ has: an.getByText(title, { exact: true }) });
const both = async (name: string, info: Parameters<typeof layout>[1]) => {
  for (const scheme of ["light", "dark"] as const) await layout(an, info, name, scheme);
  await an.emulateMedia({ colorScheme: "light" });
};
const open = async (title: string) => {
  if (await row().isVisible()) await row().click();
  await point(title).click();
  await expect(an.locator('[data-drill="rule"]')).toBeVisible();
};

test.beforeAll(async ({ browser }) => {
  an = await learner(browser, 74);
  an.on("request", (request) => { if (!request.url().startsWith("blob:")) sent.push({ url: request.url(), body: request.postData() ?? "" }); });
});

test("màn Học chỉ ra điểm kế tiếp; danh sách có đủ các điểm, theo chủ đề", async ({}, info) => {
  await expect(row()).toContainText(`Tiếp: ${first.title}`);
  await expect(row()).toContainText(`0/${deck.grammar.length}`);
  await both("hoc-co-ngu-phap", info);
  await row().click();
  await expect(an.locator(".grammar__point")).toHaveCount(19);
  await expect(an.locator('[aria-current="step"]')).toContainText(`${first.title}Tiếp theo`);
  await both("ngu-phap", info);
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(row()).toBeVisible();
});

test("quy tắc trước, rồi câu hỏi hiểu. Chạm hai lần liền không trả lời nhầm. Đang hỏi thì không có Momo", async ({}, info) => {
  await open(first.title);
  await expect(an.getByText(first.rule.replaceAll(" -", " \u2011"))).toBeVisible();
  await both("quy-tac", info);
  await tap(an, "Luyện thử");
  await expect(an.locator('[data-drill="question"]')).toBeVisible();
  await an.locator(".grammar__options button").first().click(); // đồng hồ chưa chạy: vẫn là cú chạm vừa rồi
  await expect(an.locator(".grammar__options button:disabled")).toHaveCount(0);
  await expect(an.locator(".study .momo")).toHaveCount(0);
  expect((await questionOf(an)).text).toContain("…");
  await expect(an.getByRole("button", { name: "Nghe câu" }), "câu còn trống một từ thì không đọc lên").toHaveCount(0);
  await both("hieu", info);
});

test("trả lời sai: hiện đáp án và đúng lý do, ở lại bậc hiểu", async ({}, info) => {
  const question = await questionOf(an);
  await tap(an, question.wrong[0]!);
  await expect(an.getByText(question.why.replaceAll(" -", " \u2011"))).toBeVisible();
  await expect(an.getByText(question.right, { exact: true })).toBeVisible();
  await both("hieu-sai", info);
  await an.clock.fastForward(5000); // chờ người đọc xong, không tự chạy
  await expect(an.getByText(question.why.replaceAll(" -", " \u2011"))).toBeVisible();
  await tap(an, "Tiếp");
  expect(await kind()).toBe("question");
});

test("đúng hai lần thì sang bậc xếp; hoàn tác thì về lại đúng câu cũ, chưa trả lời", async () => {
  await doCard(an);
  expect(await kind()).toBe("question");
  const question = await questionOf(an);
  await answerCard(an);
  await expect(an.getByText("Lên bậc xếp ✨")).toBeVisible();
  await an.clock.fastForward(7000);
  await expect(an.locator('[data-drill="order"]')).toBeVisible();
  await tap(an, "Hoàn tác");
  await expect(an.locator('[data-drill="question"]')).toBeVisible();
  expect((await questionOf(an)).text).toBe(question.text);
  await expect(an.locator(".grammar__options button:disabled")).toHaveCount(0);
  await doCard(an);
  expect(await kind()).toBe("order");
});

test("bậc xếp dùng câu của điểm này; đúng hai lần thì tới bậc gõ", async ({}, info) => {
  expect((await pointOf(an))!.id).toBe(first.id);
  await both("ngu-phap-xep", info);
  await arrange(an, (await sentenceOf(an)).tiles);
  await expect(an.locator(".study .momo--peek")).toBeVisible();
  await an.clock.fastForward(7000);
  await expect(an.locator(".drill__line--done")).toHaveCount(0);
  await doCard(an);
  await expect(an.locator('[data-drill="type"]')).toBeVisible();
  await both("go", info);
});

test("gõ sai: tô đúng chỗ thiếu, nói lý do, giữ câu đã gõ để so", async ({}, info) => {
  const { text, sentence } = await typedOf(an);
  const typo = written(sentence, sentence.tiles.map((tile, i) => (i === sentence.verb ? "falscheswort" : tile)));
  await type(an, typo);
  await expect(an.locator(".drill__model mark").first()).toBeVisible();
  await expect(an.locator(".drill__model")).toHaveText(text);
  await expect(an.locator(".grammar__typed")).toContainText("falscheswort");
  await expect(an.locator(".drill__why")).not.toBeEmpty();
  await both("go-sai", info);
  await tap(an, "Tiếp");
});

test("xong bài: nói tên điểm và bậc, không nhắc số từ; danh sách ghi lại bậc; từ hôm nay vẫn còn nguyên", async ({}, info) => {
  await finishLesson(an);
  await expect(an.getByRole("heading", { name: `Xong: ${first.title}` })).toBeVisible();
  // Câu gõ sai ở trên có khi chính là câu làm lại, và khi đó không được hỏi thêm lần nữa: thiếu một câu đúng để tới bậc nói.
  const stage = /Gõ|Nói/;
  await expect(an.locator(".hero--end")).toContainText(stage);
  await expect(an.locator(".hero--end")).not.toContainText("từ nữa");
  await both("xong-ngu-phap", info);
  await tap(an, "Xong");
  await expect(point(first.title)).toContainText(stage);
  await expect(an.locator('[aria-current="step"]')).toContainText(second.title);
  await an.getByRole("button", { name: "Quay lại" }).click();
  await expect(row()).toContainText(`1/${deck.grammar.length}`);
  await expect(an.getByRole("button", { name: "Học 10 từ hôm nay" })).toBeVisible();
});

test("thoát giữa bài: câu đã trả lời vẫn được giữ sau khi mở lại app", async () => {
  await open(second.title);
  for (let i = 0; i < 3; i++) await doCard(an); // quy tắc và hai câu đúng
  await tap(an, "Dừng học");
  await expect(point(second.title)).toContainText("Xếp");
  await an.reload();
  await openApp(an, "Học tiếng Đức");
  await row().click();
  await expect(point(second.title)).toContainText("Xếp");
  await an.getByRole("button", { name: "Quay lại" }).click();
});

test("bài mỗi ngày: giữa bài có điểm mới, điểm đã học tự trộn vào mà không đọc lại quy tắc, và đủ 10 từ vẫn giữ được lửa", async () => {
  await start(an);
  const met: string[] = [], rules: string[] = [];
  for (let i = 0; i < 100 && await an.locator(".study__card").isVisible(); i++) {
    if (await an.locator('[data-drill="rule"]').isVisible()) rules.push(await an.locator(".study__card").innerText());
    else if (await an.locator("[data-drill]").isVisible() && await kind() !== "pairs") met.push((await pointOf(an))?.id ?? "từ vựng");
    await doCard(an);
  }
  expect(rules).toHaveLength(1);
  expect(rules[0]).toContain(third.title);
  expect(met).toEqual([third.id, third.id, first.id, second.id]);
  await tap(an, "Xong");
  await expect(an.getByRole("button", { name: "Học thêm" })).toBeVisible();
});

test("ra mạng chỉ có bản sao đã mã hóa: không lượt nào có tên điểm hay câu trả lời", async () => {
  const puts = sent.filter(({ url }) => url.includes("/api/study"));
  expect(puts.some(({ body }) => body.length > 0), "phải thật sự có bản sao đi lên").toBe(true);
  for (const { url, body } of sent) for (const { id, title } of [first, second, third]) {
    expect(url + body).not.toContain(id);
    expect(url + body).not.toContain(title);
    expect(url + body).not.toContain("falscheswort");
  }
  await shot(an, "hoc-sau-cung");
});
