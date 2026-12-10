import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://localhost:4173";

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: { baseURL },
  workers: 1,
  projects: [
    { name: "webkit", use: { ...devices["iPhone 15"] }, testIgnore: /flow/ },
    // Chỉ Chromium có passkey ảo để test tự động.
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 402, height: 874 } }, testMatch: /flow/ },
  ],
  webServer: {
    command: "npm run build && npm run preview:test",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: "false" },
  },
});
