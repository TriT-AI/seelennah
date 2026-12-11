import { useState } from "react";
import { Icon } from "../Icon";
import { Form } from "./Welcome";

/** Hiện mã khôi phục. Không bắt gõ lại: lỡ quên cất thì vào Cài đặt tạo mã mới. */
export function RecoveryCodeScreen({ code, onConfirmed }: { code: string; onConfirmed: () => Promise<void> }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  return (
    <Form title="Mã khôi phục" onSubmit={() => void onConfirmed()}>
      <p className="note"><Icon name="key" />Mất máy, chỉ mã này cứu được tin nhắn. Cất vào app Mật khẩu hoặc chép ra giấy.</p>
      <ol className="code" aria-label="Mã khôi phục">
        {code.split("-").map((group, i) => <li key={i}>{group}</li>)}
      </ol>
      <p className="warning">Ai có mã là đọc được hết. Đừng chụp màn hình hay gửi ai.</p>
      {copied === "failed" && <p className="error" role="alert">Không sao chép được. Hãy chép ra giấy nhé.</p>}
      <button type="button" className="secondary" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied("yes"), () => setCopied("failed"))}>
        <Icon name={copied === "yes" ? "check" : "copy"} />{copied === "yes" ? "Đã sao chép" : "Sao chép mã"}
      </button>
      <button type="submit">Tôi đã lưu mã</button>
    </Form>
  );
}
