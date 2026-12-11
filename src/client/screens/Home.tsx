import { useEffect, useState } from "react";
import { type Ask, AskScreen } from "../Ask";
import { FaceIdPrompt } from "../FaceId";
import { type Me, api } from "../api";
import { isActive, subscribe } from "../lock";
import { useAction } from "../useAction";
import type { Vault } from "../vault";
import { PairScreen } from "./Pair";
import { SettingsScreen } from "./Settings";
import { StudyScreen } from "./Study";
import { Header } from "./Welcome";

type Props = { vault: Vault; me: Me; reload: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void };

const CHECK_MS = 10_000;
const daysLeft = (deleteAt: number) => Math.max(1, Math.ceil((deleteAt - Date.now()) / 86_400_000));

/** Chưa có cặp. */
export function HomeScreen({ vault, me, reload, onNewCode }: Props) {
  const [screen, setScreen] = useState<"home" | "invite" | "join" | "settings" | "study">("home");
  const [ask, setAsk] = useState<Ask | null>(null);
  const { busy, error, run } = useAction();

  // Đang có cặp đã hủy: tự hỏi lại server, để biết người kia muốn quay lại hay đã đồng ý.
  const waiting = screen === "home" && me.frozen.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const check = () => { if (isActive()) void reload(); };
    const timer = window.setInterval(check, CHECK_MS);
    const unwatch = subscribe(check); // vừa mở khóa, vừa quay lại app thì hỏi ngay
    return () => {
      clearInterval(timer);
      unwatch();
    };
  }, [waiting, reload]);

  const restorable = me.frozen.filter((pair) => vault.rooms[pair.id]);
  const pairUp = (next: "invite" | "join") => {
    if (restorable.length === 0) return setScreen(next);
    setAsk({
      title: "Ghép cặp mới?",
      text: `Khi đã có cặp mới, bạn không khôi phục được cặp cũ. Tin nhắn cũ bị xóa hẳn sau ${daysLeft(Math.min(...restorable.map((p) => p.deleteAt)))} ngày. Muốn quay lại với người cũ thì bấm Khôi phục.`,
      action: "Vẫn ghép mới",
      run: async () => { setAsk(null); setScreen(next); },
    });
  };

  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;
  if (screen === "invite" || screen === "join") {
    return <PairScreen mode={screen} onDone={reload} onBack={() => { setScreen("home"); void reload(); }} />;
  }
  if (screen === "settings") {
    return <SettingsScreen vault={vault} me={me} reload={reload} onBack={() => setScreen("home")} onNewCode={onNewCode} />;
  }
  if (screen === "study") return <StudyScreen userId={me.userId} onBack={() => setScreen("home")} />;
  return (
    <main className="page">
      <Header title={`Chào ${vault.name}`} />
      <FaceIdPrompt me={me} onOpen={() => setScreen("settings")} />
      <div className="stack">
        {me.room && (
          <div className="card">
            <p>Máy này không có khóa của cặp hiện tại, nên không đọc được tin. Hủy ghép rồi ghép lại nhé.</p>
            <button type="button" className="danger" onClick={() => setAsk({
              title: "Hủy ghép cặp?",
              text: "Cặp bị hủy ngay cho cả hai người. Máy này không có khóa nên bạn không tự khôi phục được.",
              action: "Hủy ghép cặp",
              run: async () => { await api("POST", "/pair/unpair"); await reload(); setAsk(null); },
            })}>Hủy ghép cặp</button>
          </div>
        )}
        {!me.room && me.frozen.map((pair) => (
          <div className="card" key={pair.id}>
            <h2>Cặp đã hủy</h2>
            <p>Một trong hai bạn đã hủy ghép cặp. Tin nhắn sẽ bị xóa hẳn sau {daysLeft(pair.deleteAt)} ngày.</p>
            {!vault.rooms[pair.id] ? <p className="hint">Máy này không có khóa của cặp này.</p>
              : pair.iWantRestore && !pair.theyWantRestore ? <p className="hint" role="status">Đang chờ người ấy đồng ý. Màn hình này tự cập nhật.</p>
              : <button type="button" disabled={busy} onClick={() => run(async () => { await api("POST", `/pair/${pair.id}/restore`); await reload(); })}>
                  {pair.theyWantRestore ? "Người ấy muốn quay lại. Đồng ý" : "Khôi phục"}
                </button>}
            {pair.iWantRestore && (
              <button type="button" className="plain" disabled={busy} onClick={() => run(async () => { await api("POST", `/pair/${pair.id}/withdraw`); await reload(); })}>Thôi không khôi phục</button>
            )}
          </div>
        ))}
        {!me.room && (
          <>
            <p>Ghép với người ấy để bắt đầu. Tốt nhất là khi hai bạn ở cạnh nhau hoặc đang gọi điện.</p>
            <button type="button" className={restorable.length > 0 ? "secondary" : ""} onClick={() => pairUp("invite")}>Mời người ấy</button>
            <button type="button" className="secondary" onClick={() => pairUp("join")}>Tôi có mã mời</button>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="secondary" onClick={() => setScreen("study")}>Học tiếng Đức</button>
        <button type="button" className="plain" onClick={() => setScreen("settings")}>Cài đặt</button>
      </div>
    </main>
  );
}

