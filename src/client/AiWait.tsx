// Chờ AI: một chỗ duy nhất cho đồng hồ, nút Hủy, chữ hiện dần, và việc ngắt lời gọi khi rời màn.
import { useEffect, useRef, useState } from "react";
import type { Message } from "../jobs/prompts";
import type { Format } from "../jobs/schemas";
import { askAi, LEFT } from "./ai";
import { type PreviewKey, previewLines } from "./aiPreview";
import { newRun, newRunId } from "./aiRun";
import type { AiConfig } from "./jobs";

export type AiCall = {
  /** Đã bấm Hủy hay đã rời màn: người gọi kiểm trước khi lưu hay đổi màn. */
  signal: AbortSignal;
  /**
   * `channel`: khi hai lời gọi chạy cùng lúc, mỗi bên một ô xem trước. `runId`: id cố định do người gọi giữ, để rời màn hay tắt app
   * rồi quay lại vẫn nhận được đúng lượt này. Không có thì rời màn là hủy.
   */
  ask: (config: AiConfig, messages: Message[], format?: Format, channel?: string, runId?: string) => Promise<string>;
};

export function useAiWait() {
  const [since, setSince] = useState<number | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [cancelled, setCancelled] = useState(false);
  const [cut, setCut] = useState(false); // mất kết nối, đang nối lại
  const control = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  // Rời màn thì ngắt. Hoãn một nhịp vì StrictMode gỡ rồi gắn lại ngay: lần gỡ giả đó không được hủy lời gọi đầu.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => { if (!mounted.current) control.current?.abort(LEFT); });
    };
  }, []);

  /** Chạy một việc có gọi AI. Người dùng hủy thì không phải lỗi: nuốt, màn hiện "Đã hủy.". */
  const run = async (job: (call: AiCall) => Promise<unknown>) => {
    const controller = new AbortController();
    control.current = controller;
    setTexts({});
    setCancelled(false);
    setCut(false);
    setSince(Date.now());
    const call: AiCall = {
      signal: controller.signal,
      ask: async (config, messages, format, channel = "main", runId) => askAi(config, messages, {
        ...(format && { format }),
        run: (await newRun(runId ?? newRunId(), runId !== undefined)) ?? undefined,
        onLink: (connected) => setCut(!connected),
        signal: controller.signal,
        // askAi đã giãn nhịp (tối đa một lần mỗi 100 ms), nên mẩu dồn dập không làm đơ màn và nút Hủy.
        onText: (text) => setTexts((all) => ({ ...all, [channel]: text })),
      }),
    };
    try {
      await job(call);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      setSince(null);
      setCancelled(controller.signal.aborted);
    }
  };

  return { since, texts, cancelled, cut, run, cancel: () => control.current?.abort() };
}

export type AiWaitState = ReturnType<typeof useAiWait>;
export type PreviewPart = { keys: readonly PreviewKey[]; title?: string; channel?: string };

function Seconds({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return <p className="hint">Đã chờ {Math.max(0, Math.floor((now - since) / 1000))} giây</p>;
}

/**
 * Chỉ câu `label` là vùng được đọc lên (role="status"). Đồng hồ và chữ xem trước đổi liên tục nên KHÔNG nằm trong vùng live:
 * trình đọc màn hình không đọc lại cả bản nháp mỗi lần có thêm chữ.
 * Chữ của AI là dữ liệu của người lạ: chỉ vẽ làm chữ trong JSX.
 */
export function AiWaiting({ wait, label, parts = [] }: { wait: AiWaitState; label: string; parts?: PreviewPart[] }) {
  if (wait.since === null) return wait.cancelled ? <p className="note" role="status">Đã hủy.</p> : null;
  const shown = parts.map((part) => ({ ...part, lines: previewLines(wait.texts[part.channel ?? "main"] ?? "", part.keys) }));
  const any = shown.some((part) => part.lines.length > 0);
  return (
    <div className="card jobs__wait">
      <p role="status">{label}</p>
      <Seconds since={wait.since} />
      {wait.cut && <p className="warning" role="status">Mất kết nối, đang nối lại. AI vẫn viết tiếp trên server.</p>}
      {/* type="button": khung này nằm trong form. */}
      <button type="button" className="secondary" onClick={wait.cancel}>Hủy</button>
      {any && <p className="hint">Bản nháp đang viết, chưa kiểm</p>}
      {shown.map((part, i) => (part.lines.length > 0 || part.channel) && (
        <section key={i} className="jobs__draft" aria-label={part.title}>
          {part.title && <h3>{part.title}</h3>}
          {part.lines.length === 0 && <p className="hint">Chưa có chữ nào.</p>}
          {part.lines.map((line, j) => <p key={j} className="jobs__text">{line}</p>)}
        </section>
      ))}
    </div>
  );
}
