import { defineConfig, devices } from "@playwright/test";

// Mỗi worktree chạy một cổng riêng để không đè server của nhau.
const baseURL = `http://localhost:${process.env.E2E_PORT ?? 4173}`;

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
  webServer: {
    command: "npm run build && npm run preview:test",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
});
