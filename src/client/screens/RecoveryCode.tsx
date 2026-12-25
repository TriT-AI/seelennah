import { useState } from "react";
import { Icon } from "../Icon";
import { Steps } from "../Steps";
import { Form } from "./Welcome";

/** Hiện mã khôi phục. Không bắt gõ lại: lỡ quên cất thì vào Cài đặt tạo mã mới. `fresh`: đang tạo tài khoản, hiện thanh bước. */
export function RecoveryCodeScreen({ code, onConfirmed, fresh = false }: { code: string; onConfirmed: () => Promise<void>; fresh?: boolean }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  return (
    <Form title="Cất mã này" top={fresh ? <Steps at={2} /> : undefined} onSubmit={() => void onConfirmed()}>
      <p className="hint">Mất máy, chỉ mã này mở lại được tin nhắn.</p>
      <ol className="code" aria-label="Mã khôi phục">
        {code.split("-").map((group, i) => <li key={i}>{group}</li>)}
      </ol>
      <p className="warning">Ai có mã là đọc được hết. Đừng gửi ai.</p>
      {copied === "failed" && <p className="error" role="alert">Không sao chép được. Hãy chép ra giấy nhé.</p>}
      <button type="button" className={copied === "yes" ? "secondary" : undefined} onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied("yes"), () => setCopied("failed"))}>
        <Icon name={copied === "yes" ? "check" : "copy"} />{copied === "yes" ? "Đã sao chép" : "Sao chép"}
      </button>
      {/* Chưa chép thì "Sao chép" là nút chính. "Đã cất" vẫn bấm được cho người chép ra giấy. */}
      <button type="submit" className={copied === "yes" ? undefined : "secondary"}>Đã cất</button>
    </Form>
  );
}
