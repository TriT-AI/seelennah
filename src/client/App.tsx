import { useCallback, useEffect, useState } from "react";
import { newRecoveryCode, saveEverywhere } from "./account";
import { type Me, api } from "./api";
import { ApiError } from "./errors";
import { refreshPush } from "./push";
import { ChatScreen } from "./screens/Chat";
import { HomeScreen } from "./screens/Home";
import { RecoveryCodeScreen } from "./screens/RecoveryCode";
import { UnlockScreen } from "./screens/Unlock";
import { WelcomeScreen } from "./screens/Welcome";
import { type Vault, loadVault, saveVault } from "./vault";
import { useAction } from "./useAction";

type View =
  | { at: "loading" | "offline" | "welcome" }
  | { at: "unlock"; me: Me }
  | { at: "code"; vault: Vault; code: string | null }
  | { at: "main"; vault: Vault; me: Me };

const STALE_KEY_MS = 3_600_000;

/** Bỏ khóa của các phòng không còn tồn tại. Khóa mới lưu thì giữ, vì có thể đang ghép cặp dở. */
function withoutStaleKeys(vault: Vault, me: Me): Vault {
  const alive = new Set([me.room?.id, ...me.frozen.map((f) => f.id)]);
  const keep = ([id, room]: [string, { savedAt: number }]) => alive.has(id) || room.savedAt > Date.now() - STALE_KEY_MS;
  const rooms = Object.fromEntries(Object.entries(vault.rooms).filter(keep));
  if (Object.keys(rooms).length === Object.keys(vault.rooms).length) return vault;
  const seen = Object.fromEntries(Object.entries(vault.seen).filter(([id]) => id in rooms));
  return { ...vault, rooms, seen };
}

export function App() {
  const [view, setView] = useState<View>({ at: "loading" });

  const reload = useCallback(async () => {
    const saved = await loadVault();
    let me: Me;
    try {
      me = await api<Me>("GET", "/me");
    } catch (error) {
      const signedOut = error instanceof ApiError && error.status === 401;
      // Đang chat mà rớt mạng thì cứ ở lại, để không mất tin đang gửi dở.
      return setView((now) => (signedOut ? { at: "welcome" } : now.at === "main" ? now : { at: "offline" }));
    }
    if (saved?.userId !== me.userId) return setView({ at: "unlock", me });
    if (!saved.codeConfirmed) return setView({ at: "code", vault: saved, code: null });
    const vault = withoutStaleKeys(saved, me);
    if (vault !== saved) await saveEverywhere(vault).catch(() => undefined);
    setView({ at: "main", vault, me });
    void refreshPush();
  }, []);

  useEffect(() => void reload(), [reload]);

  switch (view.at) {
    case "loading":
      return <main className="page page--center" aria-busy="true" />;
    case "offline":
      return (
        <main className="page page--center">
          <h1>Chưa có mạng</h1>
          <p>Seelennah cần kết nối để mở tin nhắn.</p>
          <button type="button" onClick={() => void reload()}>Thử lại</button>
        </main>
      );
    case "welcome":
      return <WelcomeScreen onSignedUp={(vault, code) => setView({ at: "code", vault, code })} onSignedIn={reload} />;
    case "unlock":
      return <UnlockScreen onDone={reload} onNewCode={(vault, code) => setView({ at: "code", vault, code })} hasRoom={view.me.room !== null} userId={view.me.userId} />;
    case "code":
      return view.code === null ? (
        <MakeCode vault={view.vault} onDone={(vault, code) => setView({ at: "code", vault, code })} />
      ) : (
        <RecoveryCodeScreen
          code={view.code}
          onConfirmed={async () => {
            await saveVault({ ...view.vault, codeConfirmed: true });
            await reload();
          }}
        />
      );
    case "main":
      return view.me.room && view.vault.rooms[view.me.room.id] ? (
        <ChatScreen key={view.me.room.id} vault={view.vault} me={view.me} room={view.me.room} reload={reload}
          onNewCode={(vault, code) => setView({ at: "code", vault, code })} />
      ) : (
        <HomeScreen vault={view.vault} me={view.me} reload={reload}
          onNewCode={(vault, code) => setView({ at: "code", vault, code })} />
      );
  }
}

/** Lần trước đóng app khi chưa cất mã: phải tạo mã mới, vì app không lưu mã cũ. */
function MakeCode({ vault, onDone }: { vault: Vault; onDone: (vault: Vault, code: string) => void }) {
  const { busy, error, run } = useAction();
  return (
    <main className="page page--center">
      <h1>Còn một bước nữa</h1>
      <p>Bạn chưa cất mã khôi phục. Không có mã, mất máy là mất hết tin nhắn.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={() => run(async () => {
        const result = await newRecoveryCode(vault);
        onDone(result.vault, result.code);
      })}>Tạo mã khôi phục</button>
    </main>
  );
}
