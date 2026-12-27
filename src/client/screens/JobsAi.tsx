import { isUnusable } from "../ai";
import { aiHost, isAzure, PROVIDERS, tidyAiUrl } from "../aiProviders";
import { AiWaiting, useAiWait } from "../AiWait";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { maskToken } from "../jobsFlow";
import { forgetKept, useKept } from "../kept";
import type { Jobs } from "../useJobs";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

type Props = { jobs: Jobs; saved?: AiConfig; /** Vì sao đang hỏi, khi người dùng vừa bấm một việc cần AI. */ why?: string; onBack?: () => void; onDone: () => void };

const OTHER = "Nơi khác";

/** Nối AI của chính bạn. Chỉ lưu khi gọi thử thành công. */
export function JobsAi({ jobs, saved, why, onBack, onDone }: Props) {
  const from = saved?.url ?? "";
  const savedPlace = saved ? PROVIDERS.find((p) => p.url === saved.url)?.name ?? OTHER : "";
  const [place, setPlace] = useKept("jobs.ai.place", from, () => savedPlace);
  // Rỗng nghĩa là dùng địa chỉ mặc định của nơi đã chọn.
  const [base, setBase] = useKept("jobs.ai.url", from, () => (savedPlace === OTHER ? from : ""));
  const [token, setToken] = useKept("jobs.ai.token", from, () => "");
  const [model, setModel] = useKept("jobs.ai.model", from, () => saved?.model ?? "");
  const provider = PROVIDERS.find((p) => p.name === place);
  const address = tidyAiUrl(base) || (provider?.url ?? "");
  const host = base.trim() === "" ? "" : aiHost(address);
  const pick = (name: string) => {
    if (name === place) return;
    setPlace(name);
    // Địa chỉ gõ cho nơi cũ không được theo sang nơi mới: khóa mới sẽ đi tới máy chủ cũ.
    setBase("");
    // Tên model tự gõ thì giữ; tên app gợi ý thì đổi theo nơi vừa chọn.
    if (model.trim() === "" || PROVIDERS.some((p) => p.model === model.trim())) setModel(PROVIDERS.find((p) => p.name === name)?.model ?? "");
  };

  const wait = useAiWait();

  const test = () => jobs.run(() => wait.run(async ({ ask }) => {
    // Để trống token chỉ có nghĩa "giữ token cũ" khi địa chỉ không đổi: không gửi token cũ tới nhà cung cấp mới.
    const secret = token.trim() || (saved && tidyAiUrl(saved.url) === address ? saved.token : "");
    if (!address || !secret || !model.trim()) throw userError("Điền đủ AI Base URL, khóa và tên model nhé.");
    const config: AiConfig = { url: address, token: secret, model: model.trim() };
    await ask(config, [{ role: "user", content: 'Reply with the single word "ok".' }]).catch((error) => {
      throw isUnusable(error) ? userError("AI không trả lời đúng. Kiểm tra AI Base URL và tên model.") : error;
    });
    await jobs.save("ai", config);
    setToken("");
    forgetKept("jobs.ai.place", "jobs.ai.url", "jobs.ai.token", "jobs.ai.model");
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
            <button key={p.name} type="button" className="secondary" aria-pressed={provider === p} onClick={() => pick(p.name)}>{p.name}</button>
          ))}
          <button type="button" className="secondary" aria-pressed={place === OTHER} onClick={() => pick(OTHER)}>{OTHER}</button>
        </div>
        {provider && !host && (
          <p className="hint">Lấy khóa: mở <a href={provider.keys} target="_blank" rel="noreferrer">trang khóa của {provider.name}</a>, tạo khóa, chép rồi dán vào ô dưới.</p>
        )}
        {place && <label>
          {provider ? "AI Base URL (tùy chọn)" : "AI Base URL"}
          <input value={base} onChange={(e) => setBase(e.target.value)} placeholder={provider?.url ?? "https://ten-ban.openai.azure.com/openai/v1"} inputMode="url" aria-describedby="ai-host" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
        </label>}
        {place && <p id="ai-host" className="hint" role="status">
            {host ? <>Khóa và CV sẽ gửi tới <b className="host">{host}</b></>
              : provider ? "Để trống nếu dùng địa chỉ mặc định." : "Nhận Azure OpenAI và nơi tương thích OpenAI."}
        </p>}
        {place && <>
        <label>
          Khóa API (token)
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder={saved ? "Để trống nếu giữ khóa cũ" : "Dán khóa của bạn"} />
          {saved && <span className="hint">Khóa đang lưu: <span className="mono">{maskToken(saved.token)}</span></span>}
        </label>
        <label>
          Tên model
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="tên nhà cung cấp ghi trong tài liệu" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
          {isAzure(address) && <span className="hint">Với Azure, điền tên deployment.</span>}
        </label>
        </>}
        <AiWaiting wait={wait} label="Đang thử kết nối với AI…" />
        <JobsProblem jobs={jobs} />
        <button type="submit" disabled={jobs.busy || !place}>{jobs.busy ? "Đang thử…" : "Thử kết nối"}</button>
        <p className="hint">Kết nối được thì app mới lưu.</p>
      </div>
    </form>
  );
}
