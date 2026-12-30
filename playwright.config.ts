import { defineConfig, devices } from "@playwright/test";

// Mỗi worktree chạy một cổng riêng để không đè server của nhau.
const port = Number(process.env.E2E_PORT ?? 4173);
const baseURL = `http://localhost:${port}`;
// Mạng chậm (npm run e2e:lap): trình duyệt nói chuyện với scripts/slow-proxy.mjs, nó giữ mỗi gói tối đa từng này mili giây.
const slow = Number(process.env.E2E_SLOW ?? 0);
const appPort = slow ? port + 1000 : port;

// Test tua đồng hồ vài phút mỗi bài học, nên chạy gần nửa đêm là sang ngày mới giữa bài và đỏ oan.
// Chọn múi giờ mà lúc này là giữa trưa, cùng ngày với giờ UTC. Trình duyệt lấy TZ từ đây. Etc/GMT ghi dấu ngược: Etc/GMT+11 là UTC-11.
// Đặt qua E2E_TZ để tiến trình con dùng lại đúng múi đã chọn, và để thử múi khác khi cần.
const behind = new Date().getUTCHours() - 12;
process.env.E2E_TZ ??= `Etc/GMT${behind < 0 ? "" : "+"}${behind}`;
process.env.TZ = process.env.E2E_TZ;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL },
  workers: 1,
  projects: [
    { name: "webkit", use: { ...devices["iPhone 15"] }, testIgnore: /(flow|jobs|drafts)[^/]*\.spec\.ts$/ },
    // Chỉ Chromium có passkey ảo để test tự động. channel: bản đầy đủ, vì bản rút gọn chặn thông báo.
    { name: "chromium", use: { ...devices["Desktop Chrome"], channel: "chromium", viewport: { width: 402, height: 874 } }, testMatch: /(flow|jobs|drafts)[^/]*\.spec\.ts$/ },
  ],
  webServer: [
    {
      command: "npm run build && npm run preview:test",
      url: `http://localhost:${appPort}/api/health`,
      reuseExistingServer: false,
      env: { WRANGLER_SEND_METRICS: "false", E2E_PORT: String(appPort) },
    },
    ...(slow ? [{ command: `node scripts/slow-proxy.mjs ${port} ${appPort} ${slow}`, port, reuseExistingServer: false }] : []),
  ],
});
