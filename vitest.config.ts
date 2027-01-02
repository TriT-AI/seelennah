import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Máy CI chậm và chạy nhiều file cùng lúc: mặc định 5 giây từng làm đỏ ba lần dù code đúng. Test chống treo máy tự có ngưỡng riêng (expectFast).
const testTimeout = 30_000;

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest(async () => ({
            wrangler: { configPath: "./wrangler.jsonc" },
            miniflare: {
              bindings: {
                // Mặc định chỉ một nguồn: test của nguồn nào tự bật nguồn đó.
                JOBS_SOURCES: "arbeitnow",
                MIGRATIONS: await readD1Migrations("./migrations"),
              },
            },
          })),
        ],
        test: { name: "worker", include: ["test/worker/**/*.test.ts"], setupFiles: ["test/worker/setup.ts"], testTimeout },
      },
      { test: { name: "unit", include: ["test/unit/**/*.test.ts"], testTimeout } },
    ],
  },
});
