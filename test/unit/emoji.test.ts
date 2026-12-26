import { expect, test } from "vitest";
import { emojiOnly } from "../../src/client/emoji";

test.each(["😂", "❤️", "😂😍🥳", "😂 😍", " 😂 ", "👩🏽‍❤️‍💋‍👨🏽", "🇻🇳", "✌🏽", "❤️‍🔥", "🏴󠁧󠁢󠁥󠁮󠁧󠁿"])("chỉ có emoji thì hiện to: %s", (text) => expect(emojiOnly(text)).toBe(true));

// Mối đe dọa: tin tới từ máy người kia, nên có thể cố tình làm vỡ màn hình bằng chữ khổng lồ.
test.each([
  ["rỗng", ""], ["toàn khoảng trắng", "   "], ["bốn emoji", "😂😂😂😂"], ["60 emoji", "😂".repeat(60)], ["có chữ", "vui 😂"], ["số", "123"], ["phím số", "1️⃣"],
  ["ký hiệu chữ", "™"], ["xuống dòng", "😂\n😂"], ["chồng 1.000 dấu", `😂${"\u0301".repeat(1_000)}`], ["nối vô tận", `😂${"\u200d😂".repeat(200)}`],
  ["đuôi cờ vô tận", `🏴${"\u{e0067}".repeat(500)}`], ["ký tự ẩn", "😂\u202e"],
])("không hiện to: %s", (_, text) => expect(emojiOnly(text)).toBe(false));

test("tin dài nhất app nhận cũng xét xong ngay", () => {
  const start = performance.now();
  emojiOnly(`${"😂 ".repeat(5_000)}x`);
  emojiOnly(`${" ".repeat(10_000)}x`);
  expect(performance.now() - start).toBeLessThan(50);
});
