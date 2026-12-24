import { AiWaiting, useAiWait } from "../AiWait";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { maskToken } from "../jobsFlow";
import { forgetKept, useKept } from "../kept";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; saved?: AiConfig; onBack?: () => void; onDone: () => void };

// Chỉ những nơi nói cùng kiểu với OpenAI (đường dẫn /chat/completions).
const PROVIDERS = [
  { name: "OpenAI", url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys" },
  { name: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai", keys: "https://aistudio.google.com/apikey" },
  { name: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys" },
];

/** Nối AI của chính bạn. Chỉ lưu khi gọi thử thành công. */
export function JobsAi({ jobs, saved, onBack, onDone }: Props) {
  const [url, setUrl] = useKept("jobs.ai.url", saved?.url ?? "", () => saved?.url ?? "");
  const [token, setToken] = useKept("jobs.ai.token", saved?.url ?? "", () => "");
  const [model, setModel] = useKept("jobs.ai.model", saved?.model ?? "", () => saved?.model ?? "");
  const provider = PROVIDERS.find((p) => p.url === url.trim());

  const wait = useAiWait();

  const test = () => jobs.run(() => wait.run(async ({ ask }) => {
    const address = url.trim();
    // Để trống token chỉ có nghĩa "giữ token cũ" khi địa chỉ không đổi: không gửi token cũ tới nhà cung cấp mới.
    const secret = token.trim() || (saved && saved.url === address ? saved.token : "");
    if (!address || !secret || !model.trim()) throw userError("Điền đủ địa chỉ, token và tên model nhé.");
    const config: AiConfig = { url: address, token: secret, model: model.trim() };
    await ask(config, [{ role: "user", content: 'Reply with the single word "ok".' }]);
    await jobs.save("ai", config);
    setToken("");
    forgetKept("jobs.ai.url", "jobs.ai.token", "jobs.ai.model");
    onDone();
  }));

  return (
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); void test(); }}>
      <Header title="Kết nối AI" onBack={onBack} />
      <div className="stack">
        <p className="warning">
          CV sẽ gửi tới nhà cung cấp AI bạn chọn. Seelennah không đọc, không lưu CV. Token được mã hóa.
        </p>
        <div className="chips" role="group" aria-label="Chọn nhà cung cấp">
          {PROVIDERS.map((p) => (
            <button key={p.name} type="button" className="secondary" aria-pressed={provider === p} onClick={() => setUrl(p.url)}>{p.name}</button>
          ))}
        </div>
        {provider && (
          <p className="hint">Lấy token: mở <a href={provider.keys} target="_blank" rel="noreferrer">trang khóa của {provider.name}</a>, tạo khóa, chép rồi dán vào ô Token.</p>
        )}
        <label>
          Địa chỉ AI
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.openai.com/v1" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
        </label>
        <label>
          Token
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder={saved ? "Để trống nếu giữ token cũ" : "Dán token của bạn"} />
          {saved && <span className="hint">Token đang lưu: <span className="mono">{maskToken(saved.token)}</span></span>}
        </label>
        <label>
          Tên model
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="ví dụ gpt-4o-mini" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
        </label>
        <AiWaiting wait={wait} label="Đang thử kết nối với AI…" />
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy}>{jobs.busy ? "Đang thử…" : "Thử kết nối"}</button>
        <p className="hint">Kết nối được thì app mới lưu.</p>
      </div>
    </form>
  );
}
