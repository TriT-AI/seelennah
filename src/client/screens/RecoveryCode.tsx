import { useState } from "react";
import { Form } from "./Welcome";

/** Hiện mã khôi phục, rồi bắt nhập lại hai nhóm để chắc chắn đã cất. */
export function RecoveryCodeScreen({ code, onConfirmed }: { code: string; onConfirmed: () => Promise<void> }) {
  const groups = code.split("-");
  const [asked] = useState(() => {
    const first = Math.floor(Math.random() * groups.length);
    return [first, (first + 1 + Math.floor(Math.random() * (groups.length - 1))) % groups.length];
  });
  const [checking, setChecking] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [wrong, setWrong] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!checking) {
    return (
      <Form title="Mã khôi phục" onSubmit={() => setChecking(true)}>
        <p>Mất máy thì chỉ mã này cứu được tin nhắn. Chép ra giấy hoặc cất trong app quản lý mật khẩu.</p>
        <ol className="code" aria-label="Mã khôi phục">
          {groups.map((group, i) => <li key={i}>{group}</li>)}
        </ol>
        <p className="warning">Ai có mã này là đọc được hết. Đừng chụp màn hình hay gửi cho ai.</p>
        <button type="button" className="plain" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}>
          {copied ? "Đã sao chép" : "Sao chép"}
        </button>
        <button type="submit">Tôi đã cất mã</button>
      </Form>
    );
  }

  return (
    <Form title="Kiểm tra lại" onBack={() => setChecking(false)} onSubmit={() => {
      const ok = asked.every((i) => answers[i!]?.trim().toUpperCase() === groups[i!]);
      setWrong(!ok);
      if (ok) void onConfirmed();
    }}>
      {asked.map((i) => (
        <label key={i}>Nhóm thứ {i! + 1}
          <input className="mono" maxLength={6} autoCapitalize="characters" autoCorrect="off" autoComplete="off"
            value={answers[i!] ?? ""} onChange={(e) => setAnswers({ ...answers, [i!]: e.target.value })} />
        </label>
      ))}
      {wrong && <p className="error" role="alert">Chưa đúng. Xem lại mã nhé.</p>}
      <button type="submit">Xác nhận</button>
    </Form>
  );
}
