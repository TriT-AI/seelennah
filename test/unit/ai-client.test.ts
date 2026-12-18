import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../src/client/errors";

const fake = vi.hoisted(() => ({ calls: [] as unknown[][], reply: null as unknown }));
vi.mock("../../src/client/api", () => ({
  api: async (...args: unknown[]) => {
    fake.calls.push(args);
    if (fake.reply instanceof Error) throw fake.reply;
    return fake.reply;
  },
}));

import { askAi } from "../../src/client/ai";

const TOKEN = "sk-test-abc123";
const URL_ = "https://api.example-provider.com/v1";
const config = { url: URL_, token: TOKEN, model: "gpt-x" };
const messages = [{ role: "user" as const, content: "Xin chào" }];

beforeEach(() => {
  fake.calls.length = 0;
  fake.reply = { text: "ok" };
});

test("gửi đúng body {url, token, model, messages} tới /ai và trả về text", async () => {
  fake.reply = { text: "Trả lời" };
  expect(await askAi(config, messages)).toBe("Trả lời");
  expect(fake.calls).toEqual([["POST", "/ai", { url: URL_, token: TOKEN, model: "gpt-x", messages }]]);
});

const CASES: [number, string, string][] = [
  [502, "ai_auth", "AI từ chối token này. Kiểm tra token và quyền của nó."],
  [502, "ai_busy", "AI đang bận hoặc hết hạn mức. Thử lại sau."],
  [504, "ai_timeout", "AI trả lời quá lâu."],
  [502, "ai_too_big", "AI trả lời không dùng được."],
  [502, "ai_failed", "AI trả lời không dùng được."],
  [400, "invalid_url", "Địa chỉ AI chưa đúng. Cần dạng https://… do nhà cung cấp cho. Chỉ dán địa chỉ gốc, ví dụ https://api.openai.com/v1."],
  [429, "slow_down", "Bạn gọi AI hơi nhanh. Chờ một chút."],
  [413, "too_large", "Nội dung gửi AI quá dài. Rút gọn CV hoặc câu trả lời rồi thử lại."],
  [400, "invalid", "Yêu cầu tới AI không hợp lệ."],
];

test.each(CASES)("%i %s -> câu Việt đúng, là userError, không lộ token/URL", async (status, code, text) => {
  fake.reply = new ApiError(status, code);
  const err = await askAi(config, messages).catch((e) => e);
  expect(err).toMatchObject({ name: "UserError", message: text });
  expect(err.message).not.toContain(TOKEN);
  expect(err.message).not.toContain("example-provider");
  expect(err.message).not.toContain(code);
});

test("mã lạ, lỗi mạng, lỗi có token trong thân: câu chung, không lộ gì", async () => {
  for (const failure of [
    new ApiError(500, `${TOKEN} ${URL_}`),
    new ApiError(502, "provider_said_sk-test-abc123"),
    new TypeError(`Failed to fetch ${URL_} ${TOKEN}`),
    new Error(`Bearer ${TOKEN}`),
  ]) {
    fake.reply = failure;
    const err = await askAi(config, messages).catch((e) => e);
    expect(err).toMatchObject({ name: "UserError" });
    expect(err.message).toMatch(/\S/);
    expect(err.message).not.toContain(TOKEN);
    expect(err.message).not.toContain("example-provider");
    expect(err.message).not.toContain("Failed to fetch");
    expect(err.message).not.toContain("provider_said");
    expect(err.cause).toBeUndefined(); // không đính kèm lỗi gốc: nó có thể mang token
  }
});

test("server trả 200 nhưng không có text dạng chuỗi -> 'AI trả lời không dùng được.'", async () => {
  for (const reply of [{}, { text: 5 }, null, "x"]) {
    fake.reply = reply;
    await expect(askAi(config, messages)).rejects.toThrow("AI trả lời không dùng được.");
  }
});
