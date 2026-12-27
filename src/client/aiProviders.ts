/** Chỉ những nơi nói cùng kiểu với OpenAI (đường dẫn /chat/completions). `model`: gợi ý theo tài liệu của họ (12/2026), sửa được. */
export const PROVIDERS = [
  { name: "OpenAI", url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys", model: "gpt-6.1-terra" },
  { name: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai", keys: "https://aistudio.google.com/apikey", model: "gemini-3.8-flash" },
  { name: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys", model: "openrouter/auto" },
];

/** Máy chủ sẽ thật sự nhận khóa và CV. Chuỗi rỗng khi chưa phải một địa chỉ. Lấy từ `URL`, không cắt chuỗi: `https://api.openai.com@la.example` là `la.example`. */
export const aiHost = (url: string): string => (URL.canParse(url.trim()) ? new URL(url.trim()).hostname : "");

export const isAzure = (url: string): boolean => /^[a-z\d-]+\.(openai|services\.ai|cognitiveservices)\.azure\.com$/.test(aiHost(url));

/**
 * Địa chỉ dán vào -> địa chỉ gốc mà server ghép thêm `/chat/completions`. Không bao giờ đổi máy chủ, và không cứu một địa chỉ server sẽ chặn
 * (http, cổng lạ, tên:mật khẩu): bộ kiểm thật vẫn là `isAllowedAiUrl` ở server.
 *
 * Azure đưa nhiều kiểu địa chỉ cho cùng một tài nguyên (gốc trần, `/openai/deployments/...?api-version=...`), nhưng chỉ `/openai/v1` nói đúng kiểu OpenAI.
 */
export function tidyAiUrl(typed: string): string {
  const text = typed.trim();
  if (isAzure(text)) {
    const url = new URL(text);
    return url.origin === `https://${url.hostname}` && !url.username && !url.password ? `${url.origin}/openai/v1` : text;
  }
  return text.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}
