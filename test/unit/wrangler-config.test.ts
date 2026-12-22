import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// Mối đe dọa: người dùng đóng tab mà lượt gọi AI (tiền của họ) vẫn chạy tiếp. `request.signal` chỉ hủy khi có
// enable_request_signal, mặc định từ compatibility date 2026-11-17.
test("request.signal được bật: ngày tương thích đủ mới và không tắt cờ", () => {
  const config = readFileSync("wrangler.jsonc", "utf8");
  expect(/"compatibility_date":\s*"([\d-]+)"/.exec(config)![1]! >= "2026-11-17").toBe(true);
  expect(config).not.toContain('"disable_request_signal"');
});
