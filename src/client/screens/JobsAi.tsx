import { useState } from "react";
import { AiWaiting, useAiWait } from "../AiWait";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { maskToken } from "../jobsFlow";
import { forgetKept, useKept } from "../kept";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; saved?: AiConfig; /** Vì sao đang hỏi, khi người dùng vừa bấm một việc cần AI. */ why?: string; onBack?: () => void; onDone: () => void };

// Chỉ những nơi nói cùng kiểu với OpenAI (đường dẫn /chat/completions). `model`: gợi ý theo tài liệu của họ (12/2026), sửa được.
const PROVIDERS = [
  { name: "OpenAI", url: "https://api.openai.com/v1", keys: "https://platform.openai.com/api-keys", model: "gpt-6.1-terra" },
  { name: "Google Gemini", url: "https://generativelanguage.googleapis.com/v1beta/openai", keys: "https://aistudio.google.com/apikey", model: "gemini-3.8-flash" },
  { name: "OpenRouter", url: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/keys", model: "openrouter/auto" },
];

/** Nối AI của chính bạn. Chỉ lưu khi gọi thử thành công. */
export function JobsAi({ jobs, saved, why, onBack, onDone }: Props) {
  const [url, setUrl] = useKept("jobs.ai.url", saved?.url ?? "", () => saved?.url ?? "");
  const [token, setToken] = useKept("jobs.ai.token", saved?.url ?? "", () => "");
  const [model, setModel] = useKept("jobs.ai.model", saved?.model ?? "", () => saved?.model ?? "");
  const provider = PROVIDERS.find((p) => p.url === url.trim());
  const [other, setOther] = useState(url.trim() !== "" && !provider);
  const pick = (next: (typeof PROVIDERS)[number] | null) => {
    if (next === null && other) return;
    setOther(next === null);
    setUrl(next?.url ?? "");
    // Tên model tự gõ thì giữ; tên app gợi ý thì đổi theo nơi vừa chọn.
    if (model.trim() === "" || PROVIDERS.some((p) => p.model === model.trim())) setModel(next?.model ?? "");
  };

  const wait = useAiWait();

  const test = () => jobs.run(() => wait.run(async ({ ask }) => {
    const address = url.trim();
    // Để trống token chỉ có nghĩa "giữ token cũ" khi địa chỉ không đổi: không gửi token cũ tới nhà cung cấp mới.
    const secret = token.trim() || (saved && saved.url === address ? saved.token : "");
    if (!address || !secret || !model.trim()) throw userError("Điền đủ địa chỉ, khóa và tên model nhé.");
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
        {why && <p>{why}</p>}
        <p className="warning">
          CV và tin bạn chọn sẽ gửi tới nhà cung cấp AI này. Seelennah chỉ giữ bản mã, không đọc được.
        </p>
        <div className="chips" role="group" aria-label="Chọn nhà cung cấp">
          {PROVIDERS.map((p) => (
            <button key={p.name} type="button" className="secondary" aria-pressed={provider === p} onClick={() => pick(p)}>{p.name}</button>
          ))}
          <button type="button" className="secondary" aria-pressed={other} onClick={() => pick(null)}>Nơi khác</button>
        </div>
        {provider && (
          <p className="hint">Lấy khóa: mở <a href={provider.keys} target="_blank" rel="noreferrer">trang khóa của {provider.name}</a>, tạo khóa, chép rồi dán vào ô dưới.</p>
        )}
        {other && <label>
          Địa chỉ AI
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.openai.com/v1" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
        </label>}
        {(provider || other) && <>
        <label>
          Khóa API (token)
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder={saved ? "Để trống nếu giữ khóa cũ" : "Dán khóa của bạn"} />
          {saved && <span className="hint">Khóa đang lưu: <span className="mono">{maskToken(saved.token)}</span></span>}
        </label>
        <label>
          Tên model
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="tên nhà cung cấp ghi trong tài liệu" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
        </label>
        </>}
        <AiWaiting wait={wait} label="Đang thử kết nối với AI…" />
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || !(provider || other)}>{jobs.busy ? "Đang thử…" : "Thử kết nối"}</button>
        <p className="hint">Kết nối được thì app mới lưu.</p>
      </div>
    </form>
  );
}
