import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Me } from "../api";
import { type Point, ageText, distanceMeters, distanceText } from "../distance";
import { geoErrorText, isSharing, setSharing } from "../location";
import { PushPrompt } from "../PushPrompt";
import { type Message, Room } from "../room";
import { type Vault, updateVault } from "../vault";
import { SettingsScreen } from "./Settings";

type Props = {
  vault: Vault; me: Me; room: { id: string; partnerId: string };
  reload: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void;
};

const LOCATION_MS = 60_000;
const MAX_LENGTH = 2000;

export function ChatScreen({ vault, me, room, reload, onNewCode }: Props) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  const connection = useMemo(() => {
    let timer = 0;
    return new Room({
      roomId: room.id, key: vault.rooms[room.id]!.key, userId: me.userId, partnerId: room.partnerId, name: vault.name,
      seen: vault.seen[room.id] ?? {},
      onSeen: (seen) => {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          void updateVault((v) => (v.rooms[room.id] ? { ...v, seen: { ...v.seen, [room.id]: seen } } : v)).catch(() => undefined);
        }, 500);
      },
      onClosed: () => void reloadRef.current(),
    });
  }, [room.id]);

  useEffect(() => {
    connection.start();
    return () => connection.stop();
  }, [connection]);

  const state = useSyncExternalStore(connection.subscribe, connection.getSnapshot);
  const location = useLocationSharing(connection, room.id);
  const [settings, setSettings] = useState(false);
  const partner = state.partnerName ?? "Người ấy";

  if (settings) {
    return <SettingsScreen vault={vault} reload={reload} onBack={() => setSettings(false)} onNewCode={onNewCode}
      pair={{ partner, location }} />;
  }

  return (
    <main className="chat">
      <header className="chat__header">
        <div className="chat__who">
          <h1>{partner}</h1>
          <p className="hint" role="status">
            {state.status === "replaced" ? "Đã mở ở nơi khác" : state.status !== "online" ? "Đang kết nối…" : state.partnerOnline ? "Đang mở app" : "Không hoạt động"}
          </p>
        </div>
        <Distance mine={location.point} theirs={state.partnerLocation} sharing={location.sharing} onOpen={() => setSettings(true)} />
        <button type="button" className="icon" aria-label="Cài đặt" onClick={() => setSettings(true)}>⋯</button>
      </header>
      {state.tampered && <p className="banner" role="alert">Có thể thiếu tin nhắn hoặc tin bị sửa trên server.</p>}
      {state.status === "replaced" && (
        <p className="banner">Seelennah đang mở ở nơi khác. <button type="button" className="link" onClick={() => window.location.reload()}>Dùng ở đây</button></p>
      )}
      <PushPrompt roomId={room.id} />
      {location.error && <p className="banner" role="alert">{location.error}</p>}
      <MessageList messages={state.messages} me={me.userId} ready={state.ready} hasMore={state.hasMore}
        onOlder={() => connection.loadOlder()} onRetry={() => connection.retry()} />
      <Composer disabled={!state.ready || state.status === "replaced"} onSend={(text) => void connection.sendText(text)} />
    </main>
  );
}

export type LocationSharing = { sharing: boolean; point: Point | null; error: string | null; set: (on: boolean) => void };

/** Chia sẻ vị trí khi app đang mở. Tắt thì báo server xóa, kể cả khi lúc tắt đang mất mạng. */
function useLocationSharing(connection: Room, roomId: string): LocationSharing {
  const [sharing, setState] = useState(() => isSharing(roomId));
  const [point, setPoint] = useState<Point | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");

  const set = useCallback((on: boolean) => {
    setSharing(roomId, on);
    setState(on);
    setError(null);
    if (!on) setPoint(null);
  }, [roomId]);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  // Đang tắt thì mỗi lần có mạng lại nhắc server xóa, để không sót vị trí cũ.
  useEffect(() => (sharing ? undefined : connection.onOpen(() => connection.stopLocation())), [connection, sharing]);

  useEffect(() => {
    if (!sharing || !visible) return;
    if (!navigator.geolocation) return setError(geoErrorText(2));
    let last: { lat: number; lon: number; acc: number; t: number } | null = null;
    let sentAt = 0;
    const send = () => {
      if (!last) return;
      sentAt = Date.now();
      void connection.sendLocation(last);
    };
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        last = { lat: coords.latitude, lon: coords.longitude, acc: Math.round(coords.accuracy), t: timestamp };
        setPoint(last);
        setError(null);
        if (Date.now() - sentAt >= LOCATION_MS) send();
      },
      (e) => {
        setError(geoErrorText(e.code));
        if (e.code === 1) {
          setSharing(roomId, false);
          setState(false);
          setPoint(null);
        }
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
    const timer = window.setInterval(send, LOCATION_MS);
    const off = connection.onOpen(send);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
      off();
    };
  }, [connection, roomId, sharing, visible]);

  return { sharing, point, error, set };
}

function Distance({ mine, theirs, sharing, onOpen }: { mine: Point | null; theirs: (Point & { t: number }) | null; sharing: boolean; onOpen: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (!sharing) return <button type="button" className="chip" onClick={onOpen}>Bật khoảng cách</button>;
  if (!theirs) return <span className="chip chip--quiet">Người ấy chưa bật</span>;
  if (!mine) return <span className="chip chip--quiet">Đang tìm bạn…</span>;
  return (
    <span className="chip" data-testid="distance">
      <b>{distanceText(distanceMeters(mine, theirs))}</b>
      <small>{ageText(Date.now() - theirs.t)}</small>
    </span>
  );
}

type ListProps = { messages: Message[]; me: string; ready: boolean; hasMore: boolean; onOlder: () => void; onRetry: () => void };

function MessageList({ messages, me, ready, hasMore, onOlder, onRetry }: ListProps) {
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const before = useRef({ first: "", height: 0 });
  const first = messages[0] ? messages[0].from + messages[0].id : "";
  const last = messages.at(-1);
  const lastMine = last?.from === me && last.state === "sending";

  useLayoutEffect(() => {
    const el = box.current!;
    const prepended = before.current.first !== "" && before.current.first !== first && !atBottom.current;
    if (prepended) el.scrollTop += el.scrollHeight - before.current.height; // giữ nguyên chỗ đang đọc
    else if (atBottom.current || lastMine) el.scrollTop = el.scrollHeight;
    before.current = { first, height: el.scrollHeight };
  }, [messages]);

  useEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const day = (at: number) => new Date(at).toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="messages" ref={box} role="log" aria-label="Tin nhắn" tabIndex={0} onScroll={(e) => {
      const el = e.currentTarget;
      atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      if (el.scrollTop < 80 && hasMore) onOlder();
    }}>
      {hasMore && <button type="button" className="plain" onClick={onOlder}>Xem tin cũ hơn</button>}
      {ready && messages.length === 0 && <p className="hint messages__empty">Gửi lời chào đầu tiên nhé.</p>}
      {messages.map((m, i) => {
        const newDay = i === 0 || day(messages[i - 1]!.at) !== day(m.at);
        const mine = m.from === me;
        return (
          <div key={m.from + m.id} className="messages__row">
            {newDay && <p className="messages__day">{day(m.at)}</p>}
            <div className={`bubble ${mine ? "bubble--mine" : ""}`}>
              <p>{m.text ?? "Không giải mã được tin này."}</p>
              <time dateTime={new Date(m.at).toISOString()}>
                {m.state === "sending" ? "Đang gửi…" : new Date(m.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
              </time>
            </div>
            {m.state === "failed" && <button type="button" className="bubble__retry" onClick={onRetry}>Chưa gửi, thử lại</button>}
          </div>
        );
      })}
    </div>
  );
}

function Composer({ disabled, onSend }: { disabled: boolean; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = area.current!;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    onSend(value);
    setText("");
    area.current?.focus();
  };
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <textarea ref={area} value={text} rows={1} maxLength={MAX_LENGTH} placeholder="Nhắn gì đó…" aria-label="Tin nhắn mới" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !("ontouchstart" in window)) { e.preventDefault(); send(); }
        }} />
      {/* Giữ bàn phím không bị đóng khi bấm gửi. */}
      <button type="submit" aria-label="Gửi" disabled={disabled || !text.trim()} onPointerDown={(e) => e.preventDefault()}>↑</button>
    </form>
  );
}
