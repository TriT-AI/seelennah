import { expect, test } from "vitest";
import { aiHost, isAzure, PROVIDERS, tidyAiUrl } from "../../src/client/aiProviders";
import { isAllowedAiUrl } from "../../src/worker/ai";

// Mối đe dọa: ai đó đưa cho bạn một "Base URL" nhìn giống OpenAI. Khóa và CV sẽ đi thẳng tới máy của họ.
// App không biết địa chỉ nào là lừa, nên việc của nó là: không tự đổi máy chủ, và nói đúng tên máy chủ sẽ nhận.

const AZURE = "https://ten-toi.openai.azure.com/openai/v1";

test.each([
  ["https://ten-toi.openai.azure.com", AZURE],
  ["https://ten-toi.openai.azure.com/", AZURE],
  ["https://ten-toi.openai.azure.com/openai/v1/", AZURE],
  [" https://ten-toi.openai.azure.com/openai/v1/chat/completions ", AZURE],
  ["https://ten-toi.openai.azure.com/openai/deployments/gpt/chat/completions?api-version=2024-10-21", AZURE],
  ["https://TEN-TOI.OpenAI.Azure.com/openai/", AZURE],
  ["https://ten-toi.services.ai.azure.com/api/projects/x", "https://ten-toi.services.ai.azure.com/openai/v1"],
  ["https://ten-toi.cognitiveservices.azure.com/", "https://ten-toi.cognitiveservices.azure.com/openai/v1"],
  // Nơi khác: chỉ bỏ dấu / cuối và đuôi mà app tự thêm.
  ["https://ai.example.com/v1/", "https://ai.example.com/v1"],
  ["https://ai.example.com/v1/chat/completions", "https://ai.example.com/v1"],
  ["https://ai.example.com/v1", "https://ai.example.com/v1"],
  ["", ""],
])("dọn địa chỉ dán vào: %j", (typed, clean) => {
  expect(tidyAiUrl(typed)).toBe(clean);
  if (clean) expect(isAllowedAiUrl(clean, "app.test")).toBe(true);
  expect(tidyAiUrl(tidyAiUrl(typed))).toBe(clean);
});

// Dọn cho tiện không được biến một địa chỉ server chặn thành địa chỉ server nhận.
test.each([
  "http://ten-toi.openai.azure.com/", "https://u:p@ten-toi.openai.azure.com/", "https://ten-toi.openai.azure.com:8443/",
  "https://127.0.0.1/v1/", "https://ai.example.com/v1?key=1", "https://ai.example.com/v1#x", "https://ai.example.com/%2e%2e/chat/completions",
  "https://localhost/chat/completions", "không phải địa chỉ",
])("địa chỉ xấu vẫn xấu: %j", (typed) => {
  expect(isAllowedAiUrl(tidyAiUrl(typed), "app.test")).toBe(false);
});

test.each([
  "https://openai.azure.com.evil.example/", "https://evil-openai.azure.com.example/openai", "https://xopenai.azure.com/abc", "https://openai.azure.com/abc",
])("chỉ giống Azure thì không coi là Azure: %s", (url) => {
  expect(isAzure(url)).toBe(false);
  expect(tidyAiUrl(url)).toBe(url.replace(/\/$/, ""));
});

test("tên máy chủ hiện ra là tên thật, không phải phần nhìn quen", () => {
  expect(aiHost("https://api.openai.com.evil.example/v1")).toBe("api.openai.com.evil.example");
  expect(aiHost("https://api.openai.com@evil.example/v1")).toBe("evil.example");
  expect(aiHost("https://api.оpenai.com/v1")).toMatch(/^api\.xn--/); // chữ "о" Cyrillic
  expect(aiHost("chưa gõ xong")).toBe("");
});

test("mọi địa chỉ mặc định đều qua được bộ kiểm của server và không bị dọn thành thứ khác", () => {
  for (const { url } of PROVIDERS) {
    expect(isAllowedAiUrl(url, "app.test")).toBe(true);
    expect(tidyAiUrl(url)).toBe(url);
  }
});
