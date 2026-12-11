import { Header } from "./screens/Welcome";
import { useAction } from "./useAction";

export type Ask = { title: string; text: string; action: string; run: () => Promise<unknown> };

/** Hỏi lại trước một việc khó quay đầu. */
export function AskScreen({ ask, onClose }: { ask: Ask; onClose: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <main className="page">
      <Header title={ask.title} onBack={onClose} />
      <div className="stack">
        <p>{ask.text}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="danger" disabled={busy} onClick={() => run(ask.run)}>{ask.action}</button>
        <button type="button" className="plain" onClick={onClose}>Không</button>
      </div>
    </main>
  );
}
