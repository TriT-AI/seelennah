import { Suspense, lazy, useEffect, useState } from "react";
import { AppsSheet } from "../AppsSheet";
import { type Ask, AskScreen } from "../Ask";
import { FaceIdPrompt } from "../FaceId";
import { type Me, api } from "../api";
import { Icon } from "../Icon";
import { Orbs } from "../Orbs";
import { isActive, subscribe } from "../lock";
import { useHour, useStudy } from "../study";
import { useAction } from "../useAction";
import type { Vault } from "../vault";
import { SettingsScreen } from "./Settings";
import { StudyScreen } from "./Study";
import { Header } from "./Welcome";
import { push } from "../nav";

// Ghép cặp chỉ dùng một lần: tách ra để máy không phải tải thư viện QR mỗi lần mở app.
const PairScreen = lazy(() => import("./Pair").then((m) => ({ default: m.PairScreen })));
// Tìm việc có nhiều màn và lời nhắn AI: chỉ tải khi người dùng mở.
const JobsScreen = lazy(() => import("./Jobs").then((m) => ({ default: m.JobsScreen })));

type Props = { vault: Vault; me: Me; reload: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void };

const CHECK_MS = 10_000;
const daysLeft = (deleteAt: number) => Math.max(1, Math.ceil((deleteAt - Date.now()) / 86_400_000));

/** Chưa có cặp. */
export function HomeScreen({ vault, me, reload, onNewCode }: Props) {
  const [screen, setScreen] = useState<"home" | "invite" | "join" | "settings" | "study" | "jobs">("home");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [apps, setApps] = useState(false);
  const { busy, error, run } = useAction();
  const store = useStudy(me.userId);
  useHour();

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
    if (restorable.length === 0) return push(() => setScreen(next));
    push(() => setAsk({
      title: "Ghép cặp mới?",
      text: `Khi đã có cặp mới, bạn không khôi phục được cặp cũ. Tin nhắn cũ bị xóa hẳn sau ${daysLeft(Math.min(...restorable.map((p) => p.deleteAt)))} ngày. Muốn quay lại với người cũ thì bấm Khôi phục.`,
      action: "Vẫn ghép mới",
      run: async () => push(() => { setAsk(null); setScreen(next); }),
    }));
  };

  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;
  if (screen === "invite" || screen === "join") {
    return (
      <Suspense fallback={null}>
        <PairScreen mode={screen} onDone={reload} onBack={() => { setScreen("home"); void reload(); }} />
      </Suspense>
    );
  }
  if (screen === "settings") {
    return <SettingsScreen vault={vault} me={me} reload={reload} onBack={() => setScreen("home")} onNewCode={onNewCode} />;
  }
  if (screen === "study") return <StudyScreen store={store} onBack={() => setScreen("home")} />;
  if (screen === "jobs") {
    return (
      <Suspense fallback={null}>
        <JobsScreen userId={me.userId} onBack={() => setScreen("home")} />
      </Suspense>
    );
  }
  return (
    <main className="page page--home">
      <Header title={`Chào ${vault.name}`}>
        <button type="button" className="icon" aria-label="Cài đặt" onClick={() => push(() => setScreen("settings"))}><Icon name="settings" /></button>
      </Header>
      <FaceIdPrompt me={me} onOpen={() => push(() => setScreen("settings"))} />
      <div className="intro">
        <Orbs big gap={0.2} left={{ tone: "warm", name: vault.name }} right={{ tone: "cool", name: "?", state: "empty" }} />
        {!me.room && <p className="hint">Ghép với người ấy</p>}
      </div>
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
            <p className="note"><Icon name="clock" />Tin nhắn bị xóa hẳn sau {daysLeft(pair.deleteAt)} ngày.</p>
            {!vault.rooms[pair.id] ? <p className="hint">Máy này không có khóa của cặp này.</p>
              : pair.iWantRestore && !pair.theyWantRestore ? <p className="hint" role="status">Đang chờ người ấy đồng ý.</p>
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
            <div className="pair-cards">
              <button type="button" className="pair-card" onClick={() => pairUp("invite")}>
                <span className="pair-card__icon pair-card__icon--warm"><Icon name="heart" /></span>
                <b>Tôi mời</b>
                <span>Tạo mã cho người ấy quét</span>
              </button>
              <button type="button" className="pair-card" onClick={() => pairUp("join")}>
                <span className="pair-card__icon pair-card__icon--cool"><Icon name="scan" /></span>
                <b>Tôi được mời</b>
                <span>Quét mã trên máy người ấy</span>
              </button>
            </div>
            <p className="hint">Nên ghép khi ở cạnh nhau hoặc đang gọi điện.</p>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="link home-study" onClick={() => setApps(true)}>Học và Tìm việc</button>
      </div>
      {apps && <AppsSheet onClose={() => setApps(false)} onPick={(app) => push(() => { setApps(false); setScreen(app); })} />}
    </main>
  );
}

