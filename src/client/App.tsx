import { type SetStateAction, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FaceIdScreen } from "./FaceId";
import { newRecoveryCode, saveEverywhere, signInSettled, syncWithBackup } from "./account";
import { type Me, api } from "./api";
import { ApiError } from "./errors";
import { forgetKept } from "./kept";
import { finishLeaving, leavingSettled } from "./leave";
import { setSharing } from "./location";
import { isLocked, setOwners, subscribe } from "./lock";
import { Icon } from "./Icon";
import { Orbs } from "./Orbs";
import { ChatScreen } from "./screens/Chat";
import { HomeScreen } from "./screens/Home";
import { LockScreen } from "./screens/Lock";
import { RecoveryCodeScreen } from "./screens/RecoveryCode";
import { UnlockScreen } from "./screens/Unlock";
import { WelcomeScreen } from "./screens/Welcome";
import { type Vault, loadVault, saveVault, updateVault } from "./vault";
import { useAction } from "./useAction";

type View =
  | { at: "loading" | "offline" }
  | { at: "welcome"; hasVault: boolean }
  | { at: "unlock"; me: Me; saved: Vault | null }
  | { at: "code"; vault: Vault; code: string | null; fresh?: boolean }
  | { at: "faceId"; userId: string; fresh?: boolean }
  | { at: "main"; vault: Vault; me: Me };

const STALE_KEY_MS = 3_600_000;

/** Bỏ khóa của các phòng không còn tồn tại. Khóa mới lưu thì giữ, vì có thể đang ghép cặp dở. */
function withoutStaleKeys(vault: Vault, me: Me): Vault {
  const alive = new Set([me.room?.id, ...me.frozen.map((f) => f.id)]);
  const keep = ([id, room]: [string, { savedAt: number }]) => alive.has(id) || room.savedAt > Date.now() - STALE_KEY_MS;
  const rooms = Object.fromEntries(Object.entries(vault.rooms).filter(keep));
  if (Object.keys(rooms).length === Object.keys(vault.rooms).length) return vault;
  const seen = Object.fromEntries(Object.entries(vault.seen).filter(([id]) => id in rooms));
  const outbox = Object.fromEntries(Object.entries(vault.outbox ?? {}).filter(([id]) => id in rooms));
  const love = Object.fromEntries(Object.entries(vault.love ?? {}).filter(([id]) => id in rooms));
  return { ...vault, rooms, seen, outbox, love };
}

export function App() {
  const [view, setScreen] = useState<View>({ at: "loading" });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    // Nhiều lần tải lại có thể chạy chồng nhau (đăng xuất: phòng chat bị đóng, rồi nút Đăng xuất xóa khóa).
    // Lần bắt đầu sau đọc trạng thái mới hơn, nên chỉ nó được đổi màn hình; lần cũ về muộn thì bỏ.
    const mine = ++latest.current;
    const setView = (next: SetStateAction<View>) => { if (mine === latest.current) setScreen(next); };
    let saved: Vault | null = null;
    let me: Me;
    try {
      await signInSettled();
      await finishLeaving().catch(() => undefined);
      saved = await loadVault();
      me = await api<Me>("GET", "/me");
    } catch (error) {
      const signedOut = error instanceof ApiError && error.status === 401;
      if (signedOut) {
        forgetKept(); // người đăng nhập tiếp theo có thể là người khác
        // Tự bấm Đăng xuất: phòng chat bị đóng và gọi tới đây trước khi khóa kịp xóa. Chờ xong mới biết máy còn khóa không,
        // không thì hiện nhầm "Bạn đã bị đăng xuất".
        await leavingSettled();
        saved = await loadVault().catch(() => null);
      }
      // Đang chat mà rớt mạng thì cứ ở lại, để không mất tin đang gửi dở.
      return setView((now) => (signedOut ? { at: "welcome", hasVault: saved !== null } : now.at === "main" ? now : { at: "offline" }));
    }
    setOwners(me.passkeys.map((p) => p.id));
    // Cặp đã hủy thì tắt luôn vị trí trên máy này, để khôi phục cặp không tự bật lại.
    for (const pair of me.frozen) setSharing(pair.id, false);
    // Đang hiện mã khôi phục thì đừng giật mất màn hình đó.
    const show = (next: View) => setView((now) => (now.at === "code" && now.code !== null ? now : next));

    const synced = saved?.userId === me.userId ? await syncWithBackup(saved, me) : null;
    if (!synced) return show({ at: "unlock", me, saved });
    if (synced !== saved) await saveVault(synced);
    if (!synced.codeConfirmed) return show({ at: "code", vault: synced, code: null });
    let vault = synced;
    if (withoutStaleKeys(synced, me) !== synced) {
      await saveEverywhere((v) => withoutStaleKeys(v, me)).catch(() => undefined);
      vault = (await loadVault()) ?? synced;
    }
    show({ at: "main", vault, me });
  }, []);

  useEffect(() => void reload(), [reload]);

  // Chỉ khóa màn có nội dung riêng. Màn bên dưới bị ẩn chứ không bị gỡ, để không mất tin đang soạn hay lời mời đang gửi.
  const locked = useSyncExternalStore(subscribe, isLocked) && (view.at === "main" || view.at === "code" || view.at === "faceId");
  return (
    <>
      <div className="top-edge" aria-hidden="true" />
      <div className={locked ? "guard guard--locked" : "guard"}><Screen view={view} setView={setScreen} reload={reload} /></div>
      {locked && <LockScreen />}
    </>
  );
}

function Screen({ view, setView, reload }: { view: View; setView: (view: View) => void; reload: () => Promise<void> }) {
  switch (view.at) {
    case "loading":
      return <main className="page page--center" aria-busy="true"><Orbs big /></main>;
    case "offline":
      return (
        <main className="page page--center">
          <Orbs big gap={1} left={{ tone: "warm", state: "off" }} right={{ tone: "cool", state: "off" }} />
          <h1>Chưa có mạng</h1>
          <button type="button" onClick={() => void reload()}><Icon name="undo" />Thử lại</button>
        </main>
      );
    case "welcome":
      return <WelcomeScreen hasVault={view.hasVault} onSignedUp={(vault, code) => setView({ at: "code", vault, code, fresh: true })} onSignedIn={reload} />;
    case "unlock":
      return <UnlockScreen onDone={reload} onNewCode={(vault, code) => setView({ at: "code", vault, code })} me={view.me} saved={view.saved} />;
    case "code":
      return view.code === null ? (
        <MakeCode onDone={(vault, code) => setView({ at: "code", vault, code })} />
      ) : (
        <RecoveryCodeScreen
          code={view.code}
          fresh={view.fresh === true}
          onConfirmed={async () => {
            const vault = await updateVault((v) => ({ ...v, codeConfirmed: true }));
            setView({ at: "faceId", userId: vault.userId, fresh: view.fresh === true });
          }}
        />
      );
    case "faceId":
      return <FaceIdScreen userId={view.userId} fresh={view.fresh === true} onDone={reload} />;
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
function MakeCode({ onDone }: { onDone: (vault: Vault, code: string) => void }) {
  const { busy, error, run } = useAction();
  return (
    <main className="page page--center">
      <h1>Còn một bước nữa</h1>
      <p>Chưa cất mã khôi phục. Mất máy là mất tin nhắn.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={() => run(async () => {
        const result = await newRecoveryCode();
        onDone(result.vault, result.code);
      })}>Tạo mã khôi phục</button>
    </main>
  );
}
