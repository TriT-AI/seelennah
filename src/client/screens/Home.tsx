import { useState } from "react";
import { FaceIdPrompt } from "../FaceId";
import { type Me, api } from "../api";
import { useAction } from "../useAction";
import type { Vault } from "../vault";
import { PairScreen } from "./Pair";
import { SettingsScreen } from "./Settings";
import { Header } from "./Welcome";

type Props = { vault: Vault; me: Me; reload: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void };

/** Chưa có cặp. */
export function HomeScreen({ vault, me, reload, onNewCode }: Props) {
  const [screen, setScreen] = useState<"home" | "invite" | "join" | "settings">("home");
  const { busy, error, run } = useAction();

  if (screen === "invite" || screen === "join") {
    return <PairScreen mode={screen} onDone={reload} onBack={() => { setScreen("home"); void reload(); }} />;
  }
  if (screen === "settings") {
    return <SettingsScreen vault={vault} me={me} reload={reload} onBack={() => setScreen("home")} onNewCode={onNewCode} />;
  }
  return (
    <main className="page">
      <Header title={`Chào ${vault.name}`} />
      <FaceIdPrompt me={me} onOpen={() => setScreen("settings")} />
      <div className="stack">
        {me.room && (
          <div className="card">
            <p>Máy này không có khóa của cặp hiện tại, nên không đọc được tin. Hủy ghép rồi ghép lại nhé.</p>
            <button type="button" className="danger" disabled={busy} onClick={() => run(async () => { await api("POST", "/pair/unpair"); await reload(); })}>Hủy ghép cặp</button>
          </div>
        )}
        {!me.room && (
          <>
            <p>Ghép với người ấy để bắt đầu. Tốt nhất là khi hai bạn ở cạnh nhau hoặc đang gọi điện.</p>
            <button type="button" onClick={() => setScreen("invite")}>Mời người ấy</button>
            <button type="button" className="secondary" onClick={() => setScreen("join")}>Tôi có mã mời</button>
          </>
        )}
        {!me.room && me.frozen.map((pair) => (
          <div className="card" key={pair.id}>
            <h2>Cặp đã hủy</h2>
            <p>Tin nhắn sẽ bị xóa hẳn sau {Math.max(1, Math.ceil((pair.deleteAt - Date.now()) / 86_400_000))} ngày.</p>
            {!vault.rooms[pair.id] ? <p className="hint">Máy này không có khóa của cặp này.</p>
              : pair.iWantRestore && !pair.theyWantRestore ? <p className="hint">Đang chờ người ấy đồng ý.</p>
              : <button type="button" className="secondary" disabled={busy} onClick={() => run(async () => { await api("POST", `/pair/${pair.id}/restore`); await reload(); })}>
                  {pair.theyWantRestore ? "Người ấy muốn quay lại. Đồng ý" : "Khôi phục"}
                </button>}
            {pair.iWantRestore && (
              <>
                <button type="button" className="plain" onClick={() => void reload()}>Kiểm tra lại</button>
                <button type="button" className="plain" disabled={busy} onClick={() => run(async () => { await api("POST", `/pair/${pair.id}/withdraw`); await reload(); })}>Thôi không khôi phục</button>
              </>
            )}
          </div>
        ))}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="plain" onClick={() => setScreen("settings")}>Cài đặt</button>
      </div>
    </main>
  );
}

