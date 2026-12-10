import { useState } from "react";
import { Form } from "./Welcome";

/** Hiện mã khôi phục. Không bắt gõ lại: lỡ quên cất thì vào Cài đặt tạo mã mới. */
export function RecoveryCodeScreen({ code, onConfirmed }: { code: string; onConfirmed: () => Promise<void> }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  return (
    <Form title="Mã khôi phục" onSubmit={() => void onConfirmed()}>
      <p>Mất máy thì chỉ mã này cứu được tin nhắn. Bấm sao chép rồi dán vào app Mật khẩu, hoặc chép ra giấy.</p>
      <ol className="code" aria-label="Mã khôi phục">
        {code.split("-").map((group, i) => <li key={i}>{group}</li>)}
      </ol>
      <p className="warning">Ai có mã này là đọc được hết. Đừng chụp màn hình hay gửi cho ai.</p>
      {copied === "failed" && <p className="error" role="alert">Không sao chép được. Hãy chép ra giấy nhé.</p>}
      <button type="button" className="secondary" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied("yes"), () => setCopied("failed"))}>
        {copied === "yes" ? "Đã sao chép ✓" : "Sao chép mã"}
      </button>
      <button type="submit">Tôi đã lưu mã</button>
    </Form>
  );
}
