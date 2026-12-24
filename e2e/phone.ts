// Giả một chiếc điện thoại cho e2e: dùng chung giữa flow.spec.ts và jobs.spec.ts.
import { type Browser, type Page, expect } from "@playwright/test";

/** Face ID có nhận ra chủ máy không. Giả trong trang, vì passkey ảo quét sai vài lần là tự khóa hẳn. */
export const faceId = (page: Page, ok: boolean) => page.evaluate((value) => sessionStorage.setItem("face-id", value), ok ? "ok" : "no");

/** Màn chào chỉ có hai nút; người đã có tài khoản chọn cách vào trong một bảng. */
export const haveAccount = (page: Page, way: "Passkey" | "Mã khôi phục") =>
  page.getByRole("button", { name: "Tôi đã có tài khoản" }).click()
    .then(() => page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${way}`) }).click());

/** Học và Tìm việc cùng nằm sau một nút: ở chat là icon "Ứng dụng", ở màn chính là dòng "Học và Tìm việc". Bấm nút rồi chọn trong bảng. */
export const openApp = async (page: Page, app: "Học tiếng Đức" | "Tìm việc") => {
  await page.getByRole("button", { name: /^(Ứng dụng|Học và Tìm việc)/ }).click();
  await page.getByRole("dialog", { name: "Ứng dụng" }).getByRole("button", { name: new RegExp(`^${app}`) }).click();
};

let phones = 0;

/** `ipBase` dời dải địa chỉ mạng giả, để file test khác không dùng chung hạn mức đăng nhập với flow.spec.ts. */
export async function newPhone(browser: Browser, position: { latitude: number; longitude: number }, ipBase = 0) {
  const context = await browser.newContext({
    permissions: ["geolocation", "clipboard-read", "clipboard-write"],
    geolocation: position,
    // Mỗi máy một địa chỉ mạng, để không dùng chung hạn mức đăng nhập. Cloudflare thật luôn ghi đè header này.
    extraHTTPHeaders: { "CF-Connecting-IP": `192.0.2.${ipBase + ++phones}` },
  });
  await context.clock.install(); // đồng hồ vẫn chạy bình thường, nhưng tua nhanh được thay vì ngồi chờ thật
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", ctap2Version: "ctap2_1", hasPrf: true, transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.addInitScript(() => {
    const real = navigator.credentials.get.bind(navigator.credentials);
    navigator.credentials.get = async (options) => {
      const asked = JSON.parse(sessionStorage.getItem("asked") ?? "[]");
      sessionStorage.setItem("asked", JSON.stringify([...asked, options?.mediation ?? "bắt buộc"]));
      if (sessionStorage.getItem("face-id") === "no") throw new DOMException("", "NotAllowedError");
      return real(options);
    };
  });
  return page;
}

export async function keepCode(page: Page): Promise<string> {
  await expect(page.locator(".code li")).toHaveCount(9);
  const groups = await page.locator(".code li").allTextContents();
  await page.getByRole("button", { name: "Đã cất" }).click();
  await page.getByRole("button", { name: "Để sau" }).click();
  return groups.join("-");
}

/**
 * Đưa một tài khoản mới tới màn tổng quan Tìm việc với hồ sơ sẵn: nối AI, dán CV, lưu hồ sơ, trả lời các câu hỏi thêm.
 * Chỉ lái giao diện; AI giả là việc của spec gọi (nó phải trả lời "short summary" và "interviewing" như jobs.spec.ts).
 * Dùng cho các spec cần một người đã có hồ sơ mà không muốn lặp lại cả hành trình của jobs.spec.ts.
 */
export async function readyProfile(page: Page, o: { aiUrl: string; token: string; model: string; cv: string; answers: string[] }) {
  await openApp(page, "Tìm việc");
  await page.getByLabel("Địa chỉ AI").fill(o.aiUrl);
  await page.getByLabel("Token").fill(o.token);
  await page.getByLabel("Tên model").fill(o.model);
  await page.getByRole("button", { name: "Thử kết nối" }).click();
  await expect(page.getByRole("heading", { name: "CV của bạn" })).toBeVisible();
  await page.getByLabel("Nội dung CV").fill(o.cv);
  await page.getByRole("button", { name: "Lưu CV" }).click();
  await expect(page.getByRole("heading", { name: "Hồ sơ của bạn" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu và tiếp tục" }).click();
  for (let i = 0; i < o.answers.length; i++) {
    await expect(page.getByRole("heading", { name: new RegExp(`^Câu hỏi thứ ${i + 1}`) })).toBeVisible();
    await page.getByLabel("Câu trả lời của bạn").fill(o.answers[i]!);
    await page.getByRole("button", { name: "Trả lời" }).click();
  }
  await expect(page.getByRole("heading", { name: new RegExp(`^Câu hỏi thứ ${o.answers.length + 1}`) })).toBeVisible();
  await page.getByRole("button", { name: "Đủ rồi" }).click();
  await expect(page.getByText(`Đã kể 0/3 chuyện, ${o.answers.length}/12 lượt.`)).toBeVisible();
}
