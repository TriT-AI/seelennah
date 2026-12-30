// Micro giả của Chromium và cặp hai máy: dùng chung giữa voice-flow và talk-flow.
import { type Page } from "@playwright/test";

export const MIC_ARGS = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];

/** Số micro đang mở thật, đếm từ chính các track trình duyệt đã cấp. */
export const open = (page: Page) => page.evaluate(() => (window as any).mics.filter((t: MediaStreamTrack) => t.readyState === "live").length);
export const asks = (page: Page) => page.evaluate(() => (window as any).mics.length);

/** Cho dùng micro và đếm từng track được cấp. Gọi trước khi mở trang. */
export async function fakeMic(page: Page) {
  await page.context().grantPermissions(["microphone", "geolocation"]);
  await page.addInitScript(() => {
    const mics: MediaStreamTrack[] = ((window as any).mics = []), real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (want) => {
      const stream = await real(want);
      mics.push(...stream.getTracks());
      await new Promise((r) => setTimeout(r, (window as any).slowAsk ?? 0));
      return stream;
    };
    // Chromium trên Linux (GitHub) không ghi được AAC, và khi đó app giấu nút micro. Ở máy như vậy thì ghi MP4 bằng Opus: micro, mã hóa,
    // đường gửi và trình phát vẫn là thật. AAC được kiểm khi chạy trên Mac và trên iPhone giả lập.
    const Real = window.MediaRecorder, AAC = "audio/mp4;codecs=mp4a.40.2", OPUS = "audio/mp4;codecs=opus";
    const swap = (type = "") => (type === AAC ? OPUS : type);
    if (!Real.isTypeSupported(AAC)) window.MediaRecorder = class extends Real {
      static override isTypeSupported(type: string) { return Real.isTypeSupported(swap(type)); }
      constructor(stream: MediaStream, options?: MediaRecorderOptions) { super(stream, { ...options, mimeType: swap(options?.mimeType) }); }
    };
  });
}

/** Hai máy đã có tài khoản: ghép cặp rồi vào chat. */
export async function pair(an: Page, binh: Page) {
  await an.getByRole("button", { name: /^Tôi mời/ }).click();
  const code = (await an.getByTestId("invite-code").textContent())!;
  await binh.getByRole("button", { name: /^Tôi được mời/ }).click();
  await binh.getByLabel("Hoặc dán mã").fill(code);
  await binh.getByRole("button", { name: "Tiếp tục" }).click();
  for (const page of [an, binh]) await page.getByRole("button", { name: "Giống nhau" }).click();
}
