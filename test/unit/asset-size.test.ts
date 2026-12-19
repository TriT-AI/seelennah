import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// Cloudflare Workers (cả gói miễn phí) từ chối deploy nếu một file tĩnh lớn hơn 25 MiB.
// Gói giọng đọc tiếng Đức đã khoảng 20 MB, nên thêm từ là có thể chạm trần mà không ai để ý.
const LIMIT = 25 * 1024 * 1024;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]);
}

test("mọi file được đưa lên Cloudflare đều dưới 25 MiB", () => {
  const big = [...files("public"), ...files("src")].filter((path) => statSync(path).size > LIMIT);
  expect(big).toEqual([]);
});

test("gói giọng đọc còn chỗ: dưới 90% trần, để kịp tách trước khi deploy hỏng", () => {
  expect(statSync("src/study/decks/de.bin").size).toBeLessThan(LIMIT * 0.9);
});
