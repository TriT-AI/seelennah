import { expect, type Page, test } from "@playwright/test";
import { ANALYSIS, connectAi, cvBox, layout, phone, signUp, startSetup } from "./jobsSetup";
import { sameRow } from "./layout";
import { openApp } from "./phone";

// Phỏng vấn dạng chat: lịch sử còn nguyên, chuyện thành thẻ, app quyết lúc dừng, và hai đòn tấn công:
// AI bịa con số vào thẻ, AI không chịu tóm chuyện.

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

const ANSWER = "Mình viết lại truy vấn báo cáo, từ 3 giờ còn vài phút.";
const story = (title: string, result = "Còn vài phút") => ({ reply: null, question: null, story: { title, context: "Báo cáo chạy 3 giờ", action: "Viết lại truy vấn", result }, done: null });
const ask = (n: number, reply: string | null = null) => ({ reply, question: `Câu hỏi số ${n}?`, story: null, done: null });

let an: Page;
const queue: object[] = [];
let calls = 0;

test.beforeAll(async ({ browser }) => {
  ({ page: an } = await phone(browser, false, 240));
  await an.route("**/api/ai", async (route) => {
    const { messages } = JSON.parse(route.request().postData() ?? "{}") as { messages: { content: string }[] };
    let text = "ok";
    if (messages[0]!.content.includes("interviewing")) {
      calls++;
      text = JSON.stringify(queue.shift() ?? ask(calls)); // hết kịch bản thì AI cứ hỏi mãi, kể cả khi được dặn tóm
    } else if (messages[0]!.content.includes("short summary")) text = JSON.stringify(ANALYSIS);
    await route.fulfill({ json: { text } });
  });
  await signUp(an, "An Kể Chuyện");
  await openApp(an, "Tìm việc");
  await startSetup(an);
  await connectAi(an);
  await cvBox(an).fill("Lập trình viên backend.");
  await an.getByRole("button", { name: "Lưu và để AI đọc" }).click();
  await an.getByRole("button", { name: "Lưu và tiếp tục" }).click();
  await expect(an.getByRole("heading", { name: "Kể chuyện" })).toBeVisible();
});

const say = async (text: string) => {
  await an.getByLabel("Câu trả lời của bạn").fill(text);
  await an.getByRole("button", { name: "Trả lời" }).click();
};
const card = () => an.getByRole("region", { name: "Thẻ chuyện" });
const talk = () => an.getByRole("list", { name: "Cuộc trò chuyện" });
const progress = (text: string) => expect(an.getByText(text, { exact: true })).toBeVisible();

test("câu trước vẫn còn trên màn, agent phản hồi rồi mới hỏi tiếp", async ({}, testInfo) => {
  await expect(an.getByRole("heading", { name: "Câu hỏi số 1?" })).toBeVisible();
  queue.push(ask(2, "Từ 3 giờ còn vài phút thì đáng kể."));
  await say(ANSWER);
  await expect(an.getByRole("heading", { name: "Câu hỏi số 2?" })).toBeVisible();
  await expect(talk().getByText("Câu hỏi số 1?")).toBeVisible();
  await expect(talk().getByText(ANSWER)).toBeVisible();
  await expect(an.getByText("Từ 3 giờ còn vài phút thì đáng kể.")).toBeVisible();
  await sameRow(an, ...["Trả lời", "Bỏ qua", "Đủ rồi"].map((name) => an.getByRole("button", { name })));
  await layout(an, testInfo, "chat", "light");
});

test("tấn công: AI bịa số vào thẻ chuyện thì không xác nhận được, phải tự sửa", async ({}, testInfo) => {
  queue.push(story("Báo cáo nhanh", "Giảm 80% chi phí cho 500 người"));
  await say("Trưởng nhóm khen.");
  await expect(card().getByRole("alert")).toContainText("Số 80, 500 không có trong CV hay lời bạn kể.");
  await expect(card().getByRole("button", { name: "Đúng" })).toBeDisabled();
  await layout(an, testInfo, "card", "light");
  await card().getByRole("button", { name: "Sửa" }).click();
  await card().getByLabel("Kết quả").fill("Còn vài phút");
  await card().getByRole("button", { name: "Xong sửa" }).click();
  queue.push(ask(3));
  await card().getByRole("button", { name: "Đúng" }).click();
  await expect(talk().getByText("Chuyện: Báo cáo nhanh")).toBeVisible();
  await progress("Chuyện 2 trong 3");
});

test("tấn công: AI cứ hỏi mãi thì sau 3 lượt app tự dựng thẻ từ lời người dùng; bỏ thẻ không bị đòi tóm lại", async () => {
  for (const text of ["ý một", "ý hai"]) await say(text);
  await say("ý ba");
  await expect(card()).toContainText("ý một");
  await expect(card()).toContainText("ý ba");
  await expect(an.getByLabel("Câu trả lời của bạn")).toHaveCount(0);
  await card().getByRole("button", { name: "Bỏ" }).click();
  await expect(an.getByRole("heading", { name: /^Câu hỏi số/ })).toBeVisible();
  await progress("Chuyện 2 trong 3");
});

test("đủ 3 chuyện thì dừng, không gọi AI nữa; muốn kể thêm thì tự bấm", async () => {
  queue.push(story("Chuyện hai"));
  await say("chuyện hai");
  queue.push(story("Chuyện ba"));
  await card().getByRole("button", { name: "Đúng" }).click();
  await expect(card()).toContainText("Chuyện ba");
  await card().getByRole("button", { name: "Đúng" }).click();
  await expect(an.getByText("Đủ 3 chuyện, đủ để viết thư.")).toBeVisible();
  const before = calls;
  await an.waitForTimeout(500);
  expect(calls).toBe(before);
  await an.getByRole("button", { name: "Kể thêm một chuyện" }).click();
  await expect(an.getByRole("heading", { name: /^Câu hỏi số/ })).toBeVisible();
  expect(calls).toBe(before + 1);
  await an.getByRole("button", { name: "Đủ rồi" }).click();
  await expect(an.getByText("Đủ chuyện để viết thư.")).toBeVisible();
});
