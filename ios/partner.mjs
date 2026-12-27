// “Người ấy” cho hành trình ghép cặp và chat: một Chromium không màn hình, do test trên iPhone giả lập sai bảo.
// Vì sao không giả ở server: khóa được hai máy thỏa thuận với nhau, nên máy kia phải chạy đúng app thật.
// Chỉ nghe ở máy này (127.0.0.1). Mọi dữ liệu là giả.
import { X509Certificate, createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const APP = "https://localhost:4173/";
// Chỉ bỏ qua lỗi chứng chỉ cho đúng khóa tạm của lượt này (ios/cert.sh). ignoreHTTPSErrors thì Chromium từ chối passkey.
const cert = new X509Certificate(readFileSync(new URL("../test-results/cert/site.pem", import.meta.url)));
const spki = createHash("sha256").update(cert.publicKey.export({ type: "spki", format: "der" })).digest("base64");

let page;
async function open() {
  const profile = mkdtempSync(join(tmpdir(), "seelennah-partner-"));
  process.on("exit", () => rmSync(profile, { recursive: true, force: true }));
  // Playwright mặc định nhận SIGTERM, đóng trình duyệt rồi để node sống tiếp và giữ cổng: tự thoát để run.sh dọn được.
  process.once("SIGTERM", () => process.exit(0));
  const context = await chromium.launchPersistentContext(profile, { channel: "chromium", args: [`--ignore-certificate-errors-spki-list=${spki}`], viewport: { width: 402, height: 874 }, handleSIGTERM: false });
  page = context.pages()[0] ?? (await context.newPage());
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

const button = (name) => page.getByRole("button", { name, exact: true });
const ACTIONS = {
  async join({ code }) {
    await open();
    await page.goto(APP);
    await button("Bắt đầu").click();
    await page.getByLabel("Tên gọi").fill("Bình");
    await button("Tạo bằng passkey").click();
    await button("Đã cất").click();
    await button("Để sau").click();
    await page.getByRole("button", { name: /^Tôi được mời/ }).click();
    await page.getByLabel("Hoặc dán mã").fill(code);
    await button("Tiếp tục").click();
    await button("Giống nhau").click();
  },
  async say({ text }) {
    await page.getByLabel("Tin nhắn mới").fill(text);
    await button("Gửi").click();
  },
  // Đợi tin của iPhone tới được máy kia: chứng minh mã hóa hai chiều, không chỉ là bong bóng hiện ở máy gửi.
  async wait({ text }) {
    const log = page.getByRole("log");
    await log.getByText(text).or(log.getByAltText(text, { exact: true })).first().waitFor(); // sticker là hình, chữ nằm ở alt
  },
  // Trả lời câu hỏi hôm nay rồi để bảng mở: iPhone trả lời xong thì chữ phải tự hiện ở đây.
  async answer({ text }) {
    await button("Thêm").click();
    await button("Câu hỏi mỗi ngày").click();
    await page.getByLabel("Câu trả lời của bạn").fill(text);
    await button("Gửi câu trả lời").click();
    await page.getByText("trả lời để cùng mở").waitFor();
  },
  async love() {
    await page.locator(".stage__love").waitFor(); // ngày yêu đặt ở iPhone tới được máy kia
  },
  async opened({ text }) {
    await page.getByRole("dialog").getByText(text).waitFor();
    await button("Đóng").click();
  },
};

createServer(async (req, res) => {
  // Một trang web bất kỳ mở trên Mac cũng POST được tới 127.0.0.1. Trình duyệt luôn gắn Origin vào POST, test trên iPhone thì không.
  if (req.headers.origin) return res.writeHead(403).end();
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    const body = JSON.parse(raw);
    await ACTIONS[body.do](body);
    res.writeHead(200).end("ok");
  } catch (error) {
    console.error(error);
    res.writeHead(500).end(String(error).split("\n")[0]);
  }
}).listen(4175, "127.0.0.1", () => console.log("partner :4175"));
