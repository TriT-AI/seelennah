import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Me } from "../api";
import { type Point, ageText, distanceMeters, distanceText } from "../distance";
import { geoErrorText, isSharing, setSharing } from "../location";
import { CUSTOM, MISS, type Miss, cleanPhrase, missText, saveMiss, savedMiss } from "../miss";
import { FaceIdPrompt } from "../FaceId";
import { isActive, subscribe } from "../lock";
import { PushPrompt } from "../PushPrompt";
import { type Message, Room, type SharedLocation, type Snapshot } from "../room";
import { Sheet } from "../Sheet";
import { useAction } from "../useAction";
import { type Vault, updateVault } from "../vault";
import { SettingsScreen } from "./Settings";
import { StudyScreen } from "./Study";
import { Form, Header } from "./Welcome";

type Props = {
  vault: Vault; me: Me; room: { id: string; partnerId: string };
  reload: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void;
};

const LOCATION_MS = 60_000;
const MAX_LENGTH = 2000;
const MISS_PAUSE_MS = 3_000; // chặn bấm liền tay
const HOLD_MS = 500; // nhấn giữ tym bao lâu thì mở bảng đổi lời nhớ
const MISS_TIP = "miss-tip";
const FRESH_MS = 3_600_000; // vị trí cũ hơn thì không kèm khoảng cách

export function ChatScreen({ vault, me, room, reload, onNewCode }: Props) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  const connection = useMemo(() => {
    let timer = 0;
    return new Room({
      roomId: room.id, key: vault.rooms[room.id]!.key, userId: me.userId, partnerId: room.partnerId, name: vault.name,
      seen: vault.seen[room.id] ?? {},
      outbox: vault.outbox?.[room.id],
      onOutbox: (list) => void updateVault((v) => (v.rooms[room.id] ? { ...v, outbox: { ...v.outbox, [room.id]: list } } : v)).catch(() => undefined),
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

  useEffect(() => connection.rename(vault.name), [connection, vault.name]);

  const state = useSyncExternalStore(connection.subscribe, connection.getSnapshot);
  const location = useLocationSharing(connection, room.id);
  const [settings, setSettings] = useState(false);
  const [study, setStudy] = useState(false);
  const unread = useUnread(state, room.partnerId, study);
  const [askLocation, setAskLocation] = useState(false);
  const [draft, setDraft] = useState(""); // để ở đây thì mở Cài đặt không mất tin đang soạn
  const [sheet, setSheet] = useState<"none" | "distance" | "miss" | "changeMiss" | "tampered">("none");
  const [phrase, setPhrase] = useState(vault.missPhrase ?? "");
  const [writing, setWriting] = useState<"no" | "save" | "send">("no"); // đang tự viết lời nhớ
  const [missTip, setMissTip] = useState(false);
  const [missPaused, setMissPaused] = useState(false);
  const partner = state.partnerName ?? "Người ấy";
  const theirs = state.partnerLocation;

  const closeTip = () => {
    localStorage.setItem(MISS_TIP, "seen");
    setMissTip(false);
  };
  const changeMiss = () => {
    closeTip();
    setSheet("changeMiss");
  };

  const sendMiss = (miss: Miss, custom = phrase) => {
    if (localStorage.getItem(MISS_TIP) === null) setMissTip(true);
    setMissPaused(true);
    window.setTimeout(() => setMissPaused(false), MISS_PAUSE_MS);
    const fresh = location.point && theirs && Date.now() - theirs.t < FRESH_MS;
    const far = fresh ? distanceText(distanceMeters(location.point!, theirs)) : undefined;
    void connection.sendText(missText(miss, far, custom), { miss, ...(far && { far }) });
  };

  if (settings) {
    return <SettingsScreen vault={vault} me={me} reload={reload} onBack={() => setSettings(false)} onNewCode={onNewCode}
      pair={{ partner, location, changeMiss: () => { setSettings(false); changeMiss(); } }} />;
  }

  if (study) return <StudyScreen userId={me.userId} unread={unread} onBack={() => setStudy(false)} />;

  if (askLocation) {
    return <LocationConsent partner={partner} onYes={() => { location.set(true); setAskLocation(false); }} onNo={() => setAskLocation(false)} />;
  }

  if (writing !== "no") {
    return <MissForm phrase={phrase} action={writing === "send" ? "Lưu và gửi" : "Lưu"} onBack={() => setWriting("no")} onSave={async (text) => {
      await updateVault((v) => ({ ...v, missPhrase: text }));
      saveMiss(CUSTOM);
      setPhrase(text);
      setWriting("no");
      if (writing === "send") sendMiss(CUSTOM, text);
    }} />;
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
        <Distance mine={location.point} theirs={state.partnerLocation} sharing={location.sharing} ready={state.ready} onOpen={() => (location.sharing ? setSheet("distance") : setAskLocation(true))} />
        <button type="button" className="chip" onClick={() => setStudy(true)}>Học</button>
        <button type="button" className="icon" aria-label="Cài đặt" onClick={() => setSettings(true)}>⋯</button>
      </header>
      {state.tampered && <p className="banner" role="alert">Có thể thiếu tin nhắn hoặc tin bị sửa trên server. <button type="button" className="link" onClick={() => setSheet("tampered")}>Nghĩa là gì?</button></p>}
      {state.status === "replaced" && (
        <p className="banner">Seelennah đang mở ở nơi khác. <button type="button" className="link" onClick={() => window.location.reload()}>Dùng ở đây</button></p>
      )}
      <PushPrompt roomId={room.id} otherwise={<FaceIdPrompt me={me} onOpen={() => setSettings(true)} />} />
      {location.error && <p className="banner" role="alert">{location.error}</p>}
      <MessageList partner={partner} messages={state.messages} me={me.userId} ready={state.ready} hasMore={state.hasMore}
        onOlder={() => connection.loadOlder()} onRetry={() => connection.retry()} />
      {missTip && (
        <p className="tip" role="status">Nhấn giữ 💗 để đổi câu. <button type="button" className="link" onClick={closeTip}>Đã hiểu</button></p>
      )}
      <Composer text={draft} setText={setDraft} disabled={!state.ready || state.status === "replaced"} onSend={(text) => void connection.sendText(text)}
        missPaused={missPaused} onMiss={() => { const miss = savedMiss(phrase); if (miss) sendMiss(miss); else setSheet("miss"); }} onHoldMiss={changeMiss} />
      {sheet === "tampered" && (
        <Sheet title="Vì sao có cảnh báo này?" onClose={() => setSheet("none")}>
          <p>Mỗi tin có một số thứ tự được mã hóa. Máy bạn thấy số bị thiếu, bị lặp, hoặc có tin không giải mã được.</p>
          <p>Có thể máy chủ gặp lỗi, hoặc có người cố giấu hay sửa tin. Nội dung các tin khác vẫn an toàn.</p>
          <p>Hãy tắt app rồi mở lại. Nếu vẫn còn cảnh báo, hỏi {partner} xem tin có khớp không, và đừng nhắn chuyện quan trọng cho tới khi rõ.</p>
        </Sheet>
      )}
      {sheet === "distance" && <DistanceSheet partner={partner} location={location} theirs={theirs} onClose={() => setSheet("none")} />}
      {sheet === "miss" && <MissSheet title="Lời nhớ" hint="Chạm để gửi. Lần sau bấm 💗 là gửi luôn câu này." phrase={phrase} onClose={() => setSheet("none")}
        onWrite={() => { setSheet("none"); setWriting("send"); }}
        onPick={(miss) => { saveMiss(miss); setSheet("none"); sendMiss(miss); }} />}
      {sheet === "changeMiss" && <MissSheet title="Đổi lời nhớ" hint={`Câu bạn gửi khi bấm 💗. ${partner} có câu riêng của họ.`} phrase={phrase} onClose={() => setSheet("none")}
        onWrite={() => { setSheet("none"); setWriting("save"); }}
        onPick={(miss) => { saveMiss(miss); setSheet("none"); }} />}
    </main>
  );
}

export function LocationConsent({ partner, onYes, onNo }: { partner: string; onYes: () => void; onNo: () => void }) {
  return (
    <main className="page">
      <Header title="Chia sẻ khoảng cách?" onBack={onNo} />
      <div className="stack">
        <p>Khi bạn mở app, vị trí được mã hóa rồi gửi cho {partner}. Máy chủ không đọc được.</p>
        <p className="warning">App chỉ hiện khoảng cách, nhưng máy {partner} nhận được vị trí chính xác của bạn. Chỉ bật với người bạn tin.</p>
        <button type="button" onClick={onYes}>Bật khoảng cách</button>
        <button type="button" className="plain" onClick={onNo}>Không</button>
      </div>
    </main>
  );
}

export type LocationSharing = {
  sharing: boolean; point: Point | null; error: string | null; sentAt: number | null;
  set: (on: boolean) => void;
  /** Lấy vị trí mới rồi gửi ngay. Trả về câu báo lỗi, hoặc null nếu đã gửi. */
  sendNow: () => Promise<string | null>;
};

type MissSheetProps = { title: string; hint: string; phrase: string; onPick: (miss: Miss) => void; onWrite: () => void; onClose: () => void };

function MissSheet({ title, hint, phrase, onPick, onWrite, onClose }: MissSheetProps) {
  const current = savedMiss(phrase);
  const choices: [Miss, string][] = [...(Object.entries(MISS) as [Miss, string][]), ...(phrase ? [[CUSTOM, phrase] as [Miss, string]] : [])];
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="hint">{hint}</p>
      {choices.map(([miss, text]) => (
        <button key={miss} type="button" className="secondary choice" aria-pressed={miss === current} onClick={() => onPick(miss)}>{text} 💗</button>
      ))}
      <button type="button" className="secondary" onClick={onWrite}>{phrase ? "Sửa câu tự viết" : "Tự viết"}</button>
    </Sheet>
  );
}

function MissForm({ phrase, action, onSave, onBack }: { phrase: string; action: string; onSave: (text: string) => Promise<void>; onBack: () => void }) {
  const [text, setText] = useState(phrase);
  const { busy, error, run } = useAction();
  const clean = cleanPhrase(text);
  return (
    <Form title="Lời nhớ của bạn" onBack={onBack} onSubmit={() => { if (clean) void run(() => onSave(clean)); }}>
      <label>Câu của bạn
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="Nhớ em xỉu" autoComplete="off" />
      </label>
      <p className="hint">Trong chat: <b>{clean || "…"} 💗</b></p>
      <p className="hint">Màn hình khóa chỉ hiện “Đang nhớ bạn 💗”, để người bên cạnh không đọc được câu riêng của hai bạn.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy || !clean}>{action}</button>
    </Form>
  );
}

const whenText = (at: number) => `${ageText(Date.now() - at)} (${new Date(at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })})`;

function DistanceSheet({ partner, location, theirs, onClose }: { partner: string; location: LocationSharing; theirs: (Point & { t: number }) | null; onClose: () => void }) {
  const [sending, setSending] = useState<"no" | "busy" | "done">("no");
  const [error, setError] = useState<string | null>(null);
  useTick();
  return (
    <Sheet title={location.point && theirs ? distanceText(distanceMeters(location.point, theirs)) : "Khoảng cách"} onClose={onClose}>
      <p>{theirs ? `${partner} gửi vị trí: ${whenText(theirs.t)}` : `${partner} chưa bật chia sẻ vị trí.`}</p>
      <p>{location.sentAt ? `Bạn gửi vị trí: ${whenText(location.sentAt)}` : "Bạn chưa gửi vị trí trong lần mở app này."}</p>
      <p className="hint">Khi app đang mở, vị trí tự gửi mỗi phút. Đóng app thì ngừng gửi.</p>
      {(error ?? location.error) && <p className="error" role="alert">{error ?? location.error}</p>}
      <button type="button" disabled={sending === "busy" || !location.sharing} onClick={async () => {
        setSending("busy");
        const problem = await location.sendNow();
        setError(problem);
        setSending(problem ? "no" : "done");
      }}>{sending === "busy" ? "Đang gửi…" : sending === "done" ? "Đã gửi ✓" : "Gửi vị trí của tôi ngay"}</button>
      <button type="button" className="secondary" onClick={() => { location.set(false); onClose(); }}>Tắt chia sẻ khoảng cách</button>
    </Sheet>
  );
}

/** Số tin người kia gửi từ lúc rời màn chat. Đang mở app thì không có thông báo, nên phải báo ở màn đang xem. */
function useUnread({ messages, ready }: Snapshot, partnerId: string, away: boolean): number {
  const last = messages.reduce((max, m) => Math.max(max, m.seq ?? 0), 0);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (!away) setFrom(null);
    else if (ready) setFrom((old) => old ?? last);
  }, [away, ready, last]);
  return from === null ? 0 : messages.filter((m) => m.from === partnerId && (m.seq ?? 0) > from).length;
}

/** Vẽ lại mỗi 30 giây, để "vừa xong" không đứng yên mãi. */
function useTick() {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(timer);
  }, []);
}

/** Chia sẻ vị trí khi app đang mở. Tắt thì báo server xóa, kể cả khi lúc tắt đang mất mạng. */
function useLocationSharing(connection: Room, roomId: string): LocationSharing {
  const [sharing, setState] = useState(() => isSharing(roomId));
  const [point, setPoint] = useState<Point | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const sharingNow = useRef(sharing);
  const latest = useRef<SharedLocation | null>(null);
  const active = useSyncExternalStore(subscribe, isActive);

  const set = useCallback((on: boolean) => {
    sharingNow.current = on;
    setSharing(roomId, on);
    setState(on);
    setError(null);
    if (!on) {
      latest.current = null;
      setPoint(null);
      setSentAt(null);
    }
  }, [roomId]);

  // Đang tắt thì mỗi lần có mạng lại nhắc server xóa, để không sót vị trí cũ.
  useEffect(() => (sharing ? undefined : connection.onOpen(() => connection.stopLocation())), [connection, sharing]);

  useEffect(() => {
    if (!sharing || !active) return;
    if (!navigator.geolocation) return setError(geoErrorText(2));
    let last: { lat: number; lon: number; acc: number; t: number } | null = null;
    let sentAt = 0;
    const send = () => {
      if (!last) return;
      sentAt = Date.now();
      void connection.sendLocation(last).then((sent) => { if (sent && sharingNow.current) setSentAt(Date.now()); });
    };
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        last = { lat: coords.latitude, lon: coords.longitude, acc: Math.round(coords.accuracy), t: timestamp };
        latest.current = last;
        setPoint(last);
        setError(null);
        if (Date.now() - sentAt >= LOCATION_MS) send();
      },
      (e) => {
        setError(geoErrorText(e.code));
        if (e.code === 1) {
          sharingNow.current = false;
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
  }, [connection, roomId, sharing, active]);

  const sendNow = useCallback(async (): Promise<string | null> => {
    const found = await new Promise<GeolocationPosition | number>((resolve) =>
      navigator.geolocation ? navigator.geolocation.getCurrentPosition(resolve, (e) => resolve(e.code), { enableHighAccuracy: true, timeout: latest.current ? 4_000 : 15_000, maximumAge: 10_000 }) : resolve(2));
    if (!sharingNow.current) return "Bạn đã tắt chia sẻ."; // tắt trong lúc đang tìm
    // Máy đứng yên có khi không chịu báo vị trí mới: gửi vị trí gần nhất, kèm đúng giờ của nó.
    const here = typeof found !== "number"
      ? { lat: found.coords.latitude, lon: found.coords.longitude, acc: Math.round(found.coords.accuracy), t: found.timestamp }
      : found === 1 ? null : latest.current;
    if (!here) return geoErrorText(found as number);
    latest.current = here;
    setPoint(here);
    if (!(await connection.sendLocation(here))) return "Chưa có mạng. Thử lại nhé.";
    setSentAt(Date.now());
    return null;
  }, [connection]);

  return { sharing, point, error, sentAt, set, sendNow };
}

function Distance({ mine, theirs, sharing, ready, onOpen }: { mine: Point | null; theirs: (Point & { t: number }) | null; sharing: boolean; ready: boolean; onOpen: () => void }) {
  useTick();
  if (!sharing) return <button type="button" className="chip" onClick={onOpen}>Bật khoảng cách</button>;
  // Chưa tải xong thì chưa biết, đừng nói là người ấy chưa bật.
  if (!ready) return <button type="button" className="chip chip--quiet" onClick={onOpen}>Đang tải…</button>;
  if (!theirs) return <button type="button" className="chip chip--quiet" onClick={onOpen}><span>Bạn đang chia sẻ</span><small>Người ấy chưa bật</small></button>;
  if (!mine) return <button type="button" className="chip chip--quiet" onClick={onOpen}>Đang tìm vị trí…</button>;
  return (
    <button type="button" className="chip" data-testid="distance" onClick={onOpen}>
      <b>{distanceText(distanceMeters(mine, theirs))}</b>
      <small>{ageText(Date.now() - theirs.t)}</small>
    </button>
  );
}

type ListProps = { partner: string; messages: Message[]; me: string; ready: boolean; hasMore: boolean; onOlder: () => void; onRetry: () => void };

function MessageList({ partner, messages, me, ready, hasMore, onOlder, onRetry }: ListProps) {
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const lastTop = useRef(0);
  const before = useRef({ first: "", height: 0 });
  const first = messages[0] ? messages[0].from + messages[0].id : "";
  const last = messages.at(-1);
  const [unseen, setUnseen] = useState(false);
  const newest = useRef("");
  const lastMine = last?.from === me && last.state === "sending";

  useLayoutEffect(() => {
    const el = box.current!;
    const prepended = before.current.first !== "" && before.current.first !== first && !atBottom.current;
    if (prepended) el.scrollTop += el.scrollHeight - before.current.height; // giữ nguyên chỗ đang đọc
    else if (atBottom.current || lastMine) el.scrollTop = el.scrollHeight;
    before.current = { first, height: el.scrollHeight };
    const id = last ? last.from + last.id : "";
    if (newest.current && newest.current !== id && last!.from !== me && !atBottom.current) setUnseen(true);
    newest.current = id;
  }, [messages]);

  useEffect(() => {
    const el = box.current!;
    const observer = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const day = (at: number) => new Date(at).toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="messages__frame">
    <div className="messages" ref={box} role="log" aria-label="Tin nhắn" tabIndex={0} onScroll={(e) => {
      const el = e.currentTarget;
      // Khung bị thu nhỏ (bàn phím, lời nhắc) cũng làm xa đáy; chỉ tính là rời đáy khi người dùng tự cuộn lên.
      const up = el.scrollTop < lastTop.current;
      lastTop.current = el.scrollTop;
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 60) {
        atBottom.current = true;
        setUnseen(false);
      }
      else if (up) atBottom.current = false;
      if (el.scrollTop < 80 && hasMore) onOlder();
    }}>
      {hasMore && <button type="button" className="plain" onClick={onOlder}>Xem tin cũ hơn</button>}
      {!ready && messages.length === 0 && <p className="hint messages__empty">Đang mở tin nhắn…</p>}
      {ready && messages.length === 0 && <p className="hint messages__empty">Gửi lời chào đầu tiên nhé.</p>}
      {messages.map((m, i) => {
        const newDay = i === 0 || day(messages[i - 1]!.at) !== day(m.at);
        const mine = m.from === me;
        return (
          <div key={m.from + m.id} className="messages__row">
            {newDay && <p className="messages__day">{day(m.at)}</p>}
            <div className={`bubble ${mine ? "bubble--mine" : ""} ${m.miss ? "bubble--miss" : ""}`}>
              <span className="visually-hidden">{mine ? "Bạn" : partner}: </span>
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
    {unseen && <button type="button" className="messages__new" onClick={() => { box.current!.scrollTop = box.current!.scrollHeight; }}>Tin mới ↓</button>}
    </div>
  );
}

function Composer({ text, setText, disabled, onSend, missPaused, onMiss, onHoldMiss }: { text: string; setText: (text: string) => void; disabled: boolean; onSend: (text: string) => void; missPaused: boolean; onMiss: () => void; onHoldMiss: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const holdTimer = useRef(0);
  const held = useRef(false);
  const release = () => clearTimeout(holdTimer.current);
  useEffect(() => release, []);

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
      <button type="button" className="composer__miss" aria-label="Gửi lời nhớ" disabled={disabled} aria-disabled={missPaused}
        onPointerDown={(e) => {
          release();
          held.current = false;
          if (e.button !== 0) return;
          holdTimer.current = window.setTimeout(() => { held.current = true; onHoldMiss(); }, HOLD_MS);
        }}
        onPointerUp={release} onPointerCancel={release} onPointerLeave={release} onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (!held.current && !missPaused) onMiss(); }}>💗</button>
      <textarea ref={area} value={text} rows={1} maxLength={MAX_LENGTH} placeholder="Nhắn gì đó…" aria-label="Tin nhắn mới" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !("ontouchstart" in window)) { e.preventDefault(); send(); }
        }} />
      {/* Giữ bàn phím không bị đóng khi bấm gửi. */}
      <button type="submit" aria-label="Gửi" disabled={disabled || !text.trim()} onPointerDown={(e) => e.preventDefault()}>↑</button>
    </form>
  );
}
