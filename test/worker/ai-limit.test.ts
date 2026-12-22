import { afterEach, expect, test, vi } from "vitest";
import { AI_MAX_CONTENT, AI_MAX_TOTAL } from "../../src/jobs/limits";
import { newUser, request } from "./helpers";

// Mối đe dọa: thân quá lớn làm Worker tốn CPU và bộ nhớ. Ngược lại, trần chung 64 KB chặn nhầm lời nhắn mà chính app dựng
// (60.000 ký tự tiếng Việt là hàng trăm KB khi thành byte, cộng khuôn JSON tới 8.000 ký tự).

const BASE = { url: "https://api.openai.com/v1", token: "sk-proj-BiMat1234567890", model: "gpt-4o-mini" };
const reply = () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }));

afterEach(() => vi.restoreAllMocks());

test.each([
  ["tiếng Việt 3 byte mỗi ký tự", "ệ"],
  ["ký tự điều khiển, 6 byte mỗi ký tự khi thành JSON", "\u0001"],
])("lời nhắn đầy trần cộng khuôn lớn nhất vẫn qua: %s", async (_name, char) => {
  const send = vi.spyOn(globalThis, "fetch").mockImplementation(async () => reply());
  const messages = [AI_MAX_CONTENT, AI_MAX_TOTAL - AI_MAX_CONTENT].map((n) => ({ role: "user", content: char.repeat(n) }));
  const schema = { d: "ệ".repeat(7_900) };
  const res = await request("POST", "/api/ai", { user: await newUser(), body: { ...BASE, messages, stream: false, format: { name: "x", schema } } });
  expect(res.status).toBe(200);
  expect(send).toHaveBeenCalledTimes(1);
});

test("thân vượt 400 KB: 413 too_large, không gọi ra ngoài", async () => {
  const send = vi.spyOn(globalThis, "fetch");
  const res = await request("POST", "/api/ai", { user: await newUser(), body: { ...BASE, messages: [{ role: "user", content: "x" }], junk: "x".repeat(400 * 1024) } });
  expect([res.status, await res.json()]).toEqual([413, { error: "too_large" }]);
  expect(send).not.toHaveBeenCalled();
});

test("chưa đăng nhập gửi thân lớn: 401 trước, không đọc thân", async () => {
  const res = await request("POST", "/api/ai", { body: { junk: "x".repeat(500_000) } });
  expect(res.status).toBe(401);
});

test.each(["/api/ai/", "/api/aix", "/api/jobs/slots/x", "/api/invites"])("đường khác vẫn trần 64 KB: %s", async (path) => {
  const res = await request("POST", path, { user: await newUser(), body: { junk: "x".repeat(70_000) } });
  expect(res.status).toBe(413);
});
