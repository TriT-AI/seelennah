import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import { dayOf, runOf } from "../../study/days";
import type { DraftShare, Win } from "../../jobs/share";
import { type Companion, cheeredDays, feedbackStart, gatedSend } from "../companion";
import type { Me } from "../api";
import { emojiOnly } from "../emoji";
import { type Point, ageText, distanceMeters, distanceText, orbGap } from "../distance";
import { geoErrorText, isSharing, setSharing } from "../location";
import { CUSTOM, MISS, type Miss, cleanPhrase, missLine, missText, saveMiss, savedMiss } from "../miss";
import { type Tab, TabBar, Tabbed } from "../TabBar";
import { FaceIdPrompt } from "../FaceId";
import { Icon } from "../Icon";
import { Orbs, type Tone, other, toneOf } from "../Orbs";
import { isActive, subscribe } from "../lock";
import { loveText } from "../love";
import { PrankPlay, PrankSheet } from "../PrankScene";
import { type Prank, nextPrank, prankText, pranksOn, savePrankSeen, seenPrank } from "../prank";
import { PushPrompt } from "../PushPrompt";
import { type Message, Room, type SharedLocation, type Snapshot } from "../room";
import { Sheet } from "../Sheet";
import { useHour, useStudy } from "../study";
import { useAction } from "../useAction";
import { type Vault, updateVault } from "../vault";
import type { Ref } from "../../chat/marks";
import { PHOTO_TEXT, VOICE_TEXT } from "../../chat/media";
import { MAX_HINTS, stickerOf } from "../../chat/stickers";
import { type Clip, canRecord } from "../recorder";
import { hintsOn, loadStickers } from "../stickerPack";
import { useLinkPreview } from "../useLinkPreview";
import { useSwipeReply } from "../swipeReply";
import { useLongPress } from "../useLongPress";
import { DailySheet, DailyStrip, LoveSheet, useDaily } from "./ChatDaily";
import { LinkCardBody, LinkStrip, type Opened, PhotoBody, PhotoSheet, PhotoViewer } from "./ChatMedia";
import { MessageMenu, Quote, Reactions, ReplyBar, WITHDRAWN, canReplyTo } from "./ChatMessageMenu";
import { MoreSheet } from "./ChatMore";
import { CheerSheet, ShareBody } from "./ChatShare";
import { StickerArt, StickerSheet, StickerStrip } from "./ChatSticker";
import { VoiceBody, VoiceComposer, hush, useRecorder } from "./ChatVoice";
import { SettingsScreen } from "./Settings";
import { StudyScreen, todayFor } from "./Study";
import { Form, Header } from "./Welcome";
import { push } from "../nav";

// Tìm việc có nhiều màn và lời nhắn AI: chỉ tải khi người dùng mở.
const JobsScreen = lazy(() => import("./Jobs").then((m) => ({ default: m.JobsScreen })));

type Props = {
  vault: Vault; me: Me; room: { id: string; partnerId: string };
  reload: () => Promise<void>; onNewCode: (vault: Vault, code: string) => void;
};

const LOCATION_MS = 60_000;
const MAX_LENGTH = 2000;
const GROUP_MS = 5 * 60_000;
const FRESH_MS = 3_600_000; // vị trí cũ hơn thì không kèm khoảng cách

export function ChatScreen({ vault, me, room, reload, onNewCode }: Props) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  const connection = useMemo(() => {
    let timer = 0;
    return new Room({
      roomId: room.id, key: vault.rooms[room.id]!.key, userId: me.userId, partnerId: room.partnerId, name: vault.name,
      since: dayOf(new Date(vault.rooms[room.id]!.savedAt)),
      seen: vault.seen[room.id] ?? {},
      outbox: vault.outbox?.[room.id],
      onOutbox: (list) => void updateVault((v) => (v.rooms[room.id] ? { ...v, outbox: { ...v.outbox, [room.id]: list } } : v)).catch(() => undefined),
      onSeen: (seen) => {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          void updateVault((v) => (v.rooms[room.id] ? { ...v, seen: { ...v.seen, [room.id]: seen } } : v)).catch(() => undefined);
        }, 500);
      },
      love: vault.love?.[room.id],
      onLove: (love) => void updateVault((v) => (v.rooms[room.id] ? { ...v, love: { ...v.love, [room.id]: love } } : v)).catch(() => undefined),
      onClosed: () => void reloadRef.current(),
    });
  }, [room.id]);

  useEffect(() => {
    connection.start();
    return () => connection.stop();
  }, [connection]);

  useEffect(() => connection.rename(vault.name), [connection, vault.name]);
  useEffect(loadStickers, []); // luôn tải, kể cả khi đã tắt gợi ý: không để việc tải nói lên điều gì

  const state = useSyncExternalStore(connection.subscribe, connection.getSnapshot);
  const location = useLocationSharing(connection, room.id);
  const [settings, setSettings] = useState(false);
  const [tab, setTab] = useState<Tab>("chat");
  const unread = useUnread(state, room.partnerId, tab !== "chat");
  const store = useStudy(me.userId);
  useHour();
  const run = store.study && runOf(store.study.days, dayOf(new Date()));
  useEffect(() => connection.setRun(run), [connection, run?.from, run?.to]);
  const [askLocation, setAskLocation] = useState(false);
  const [draft, setDraft] = useState(""); // để ở đây thì mở Cài đặt không mất tin đang soạn
  const [sheet, setSheet] = useState<"none" | "more" | "sticker" | "distance" | "miss" | "changeMiss" | "tampered" | "prank" | "revenge" | "love">("none");
  const [phrase, setPhrase] = useState(vault.missPhrase ?? "");
  const [writing, setWriting] = useState<"no" | "save" | "send">("no"); // đang tự viết lời nhớ
  const [tooBig, setTooBig] = useState(false); // tin vừa soạn quá lớn để gửi (`sendText` ném `too_big`): trả lại ô soạn và báo
  const reading = useRef<Reading | null>(null); // chỗ đang đọc, để mở Học hay Cài đặt rồi quay lại vẫn ở đó
  const partner = state.partnerName ?? "Người ấy";
  const daily = useDaily(room.id, state.daily);
  const theirs = state.partnerLocation;
  const tone = toneOf(me.userId, room.partnerId);
  // Tìm việc chỉ được mở từ đây, nên luôn có người ấy. Mọi tin chia sẻ đi qua `send`, gọi từ nút xác nhận.
  const ready = state.ready, status = state.status;
  const send = useMemo(() => gatedSend({ ready, status }, (text, extra) => connection.sendText(text, extra)), [connection, ready, status]);
  const companion = useMemo<Companion>(() => ({ partnerName: partner, send }), [partner, send]);
  const preview = useLinkPreview(draft, connection);
  const [linking, setLinking] = useState(false); // đã bấm gửi, đang chờ thẻ xem trước
  const skipLink = useRef(() => {});
  const [picked, setPicked] = useState<File | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [cheering, setCheering] = useState<Win | null>(null); // tin vui đang chọn lời động viên
  const [playing, setPlaying] = useState<Prank | null>(null);
  const [menu, setMenu] = useState<Ref | null>(null); // đang mở bảng của tin nào
  const [reply, setReply] = useState<Ref | null>(null); // tin soạn dở đang trả lời tin nào
  const messageAt = (ref: Ref | null) => (ref ? state.messages.find((m) => m.id === ref.id && m.from === ref.from) : undefined);
  const menuFor = messageAt(menu), replyTo = messageAt(reply);
  const openedGone = opened !== null && messageAt({ from: opened.from, id: opened.message })?.withdrawn === true;
  useEffect(() => { if (openedGone) setOpened(null); }, [openedGone]);
  const re = replyTo && reply ? { re: reply } : {};
  const away = tab !== "chat" || settings || askLocation || writing !== "no";
  const [recorder, rec] = useRecorder(away);
  const sendPrank = (prank: Prank) => send(prankText(prank), { prank });
  // Cú quậy tự bày ra khi đang nhìn màn chat và tay đang rảnh: không cắt ngang lúc gõ, đọc bảng, hay lúc app khóa.
  const active = useSyncExternalStore(subscribe, isActive);
  const idle = ready && active && tab === "chat" && !settings && !askLocation && writing === "no" && sheet === "none" && !cheering && !picked && !opened && !playing && !menu && !reply && !draft && !daily.open && rec.at === "idle";
  useEffect(() => {
    if (!ready) return;
    const seen = seenPrank(room.id);
    // Máy mới: mọi cú đã có coi như bày rồi, chỉ bày cú tới từ giờ.
    if (seen === null) return savePrankSeen(room.id, nextPrank(state.messages, room.partnerId, 0, Date.now())?.seq ?? 0);
    const next = idle ? nextPrank(state.messages, room.partnerId, seen, Date.now()) : null;
    if (!next) return;
    savePrankSeen(room.id, next.seq); // ghi trước khi bày: tắt app giữa chừng cũng không bị bày lại
    if (pranksOn()) setPlaying(next.prank);
  }, [ready, idle, state.messages, room.id, room.partnerId]);
  const feedback = (share: Parameters<typeof feedbackStart>[0]) => {
    document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus(); // trong cú chạm này, để iPhone mở bàn phím
    setDraft((old) => `${old.trim() ? `${old.trimEnd()}\n` : ""}${feedbackStart(share)}`.slice(0, MAX_LENGTH));
  };

  const sendDraft = async (text: string) => {
    if (linking) return skipLink.current(); // bấm gửi lần nữa: khỏi chờ, gửi link trơn
    let link;
    if (preview.state === "loading" || preview.state === "ready") {
      setLinking(true); // chữ vẫn nằm trong ô soạn tới khi gửi thật, nên có lỗi gì cũng không mất
      link = await Promise.race([preview.take(text), new Promise<undefined>((resolve) => { skipLink.current = () => resolve(undefined); })]);
      setLinking(false);
    }
    setDraft("");
    setReply(null);
    try {
      // Tin dài cộng thẻ có thể vượt trần hộp: bỏ thẻ, giữ tin.
      await (link ? connection.sendText(text, { link, ...re }).catch(() => connection.sendText(text, re)) : connection.sendText(text, re));
    } catch {
      setDraft(text);
      setReply(reply);
      setTooBig(true);
    }
  };

  // Rời màn chat thì không còn thấy nút Hoàn tác: gửi luôn lời nhớ đang giữ.
  useEffect(() => { if (away) connection.releaseHeld(); }, [away, connection]);

  const area = useRef<HTMLTextAreaElement>(null);
  const [quiet, setQuiet] = useState(""); // chữ lúc vừa gửi sticker: thôi gợi ý tới khi chữ đổi
  const sendSticker = (emoji: string, whole = false) => {
    void send(emoji, re).catch(() => undefined);
    setReply(null);
    if (whole) setDraft("");
    else setQuiet(draft);
  };

  const sendMiss = (miss: Miss, custom = phrase) => {
    const fresh = location.point && theirs && Date.now() - theirs.t < FRESH_MS;
    const far = fresh ? distanceText(distanceMeters(location.point!, theirs)) : undefined;
    connection.hold(missText(miss, far, custom), { miss, ...(far && { far }) });
  };

  if (settings) {
    return <SettingsScreen vault={vault} me={me} reload={reload} onBack={() => setSettings(false)} onNewCode={onNewCode}
      pair={{ partner, location, changeMiss: () => { setSettings(false); setSheet("changeMiss"); } }} />;
  }

  const runs = { myRun: state.myRun, partnerRun: state.partnerRun };
  const fire = store.study && todayFor(store.study, runs);
  const tabs = <TabBar tab={tab} onPick={setTab} unread={unread} streak={fire?.streak} />;

  if (tab === "jobs") {
    return (
      <Suspense fallback={<Tabbed tabs={tabs}><main className="page" aria-busy="true" /></Tabbed>}>
        <JobsScreen userId={me.userId} tabs={tabs} companion={companion} />
      </Suspense>
    );
  }

  const sendVoice = async (clip: Clip, extra: { re?: Ref } = {}) => { await connection.sendText(VOICE_TEXT, { voice: await connection.uploadVoice(clip), ...extra }); };
  if (tab === "study") {
    return <StudyScreen store={store} unread={unread} tabs={tabs} onBack={() => setTab("chat")}
      couple={{ ...runs, me: vault.name, partner, tone, ready: state.ready, onPrank: sendPrank, onShare: (text) => void connection.sendText(text), onVoice: sendVoice }} />;
  }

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

  const chosen = savedMiss(phrase);
  return (
    <Tabbed tabs={tabs}>
      <main className={`chat chat--${tone}`}>
        <header className="chat__header">
          <Stage tone={tone} myName={vault.name} partner={partner} love={loveText(state.love, new Date())} online={state.status === "online" && state.partnerOnline} last={state.messages.at(-1)} me={me.userId}
            mine={location.point} theirs={state.partnerLocation} sharing={location.sharing} ready={state.ready} onOpen={() => (location.sharing ? setSheet("distance") : setAskLocation(true))}>
            {/* Vòng tròn sáng hay mờ đã cho biết người ấy có đang mở app; chữ dành cho trình đọc màn hình. */}
            <p className={state.status === "online" ? "visually-hidden" : "hint"} role="status">
              {state.status === "replaced" ? "Đã mở ở nơi khác" : state.status !== "online" ? "Đang nối…" : state.partnerOnline ? "Đang mở app" : "Không hoạt động"}
            </p>
          </Stage>
          <button type="button" className="icon" aria-label="Cài đặt" onClick={() => push(() => setSettings(true))}><Icon name="settings" /></button>
        </header>
        {state.tampered && <p className="banner" role="alert">⚠️ Có thể thiếu tin nhắn, hoặc tin bị sửa. <button type="button" className="link" onClick={() => setSheet("tampered")}>Nghĩa là gì?</button></p>}
        {state.status === "replaced" && (
          <p className="banner">Seelennah đang mở ở nơi khác. <button type="button" className="link" onClick={() => window.location.reload()}>Dùng ở đây</button></p>
        )}
        <PushPrompt roomId={room.id} otherwise={<FaceIdPrompt me={me} onOpen={() => push(() => setSettings(true))}
          otherwise={daily.nudge && ready && status !== "replaced" && <DailyStrip kind={daily.nudge.kind} partner={partner} onOpen={daily.show} onHide={daily.hide} />} />} />
        {location.error && <p className="banner" role="alert">{location.error}</p>}
        {state.limited && <p className="banner" role="alert">Đã chạm giới hạn gửi trong ngày. Tin chưa gửi vẫn được giữ, thử lại sau {quotaReset()} nhé.</p>}
        {tooBig && <p className="banner" role="alert">Tin quá dài. Rút gọn rồi gửi lại. <button type="button" className="link" onClick={() => setTooBig(false)}>Đã hiểu</button></p>}
        <MessageList room={connection} gone={state.gone} onPhoto={setOpened} reading={reading} partner={partner} messages={state.messages} me={me.userId} ready={state.ready} hasMore={state.hasMore}
          onFeedback={feedback} onCheer={setCheering} onPrank={setPlaying} onOlder={() => connection.loadOlder()} onRetry={() => connection.retry()} onMenu={setMenu}
          onReply={ready && status !== "replaced" ? (to) => { flushSync(() => setReply(to)); area.current?.focus(); } : undefined} />
        {state.held !== null && (
          <div className="held" role="status"><span>Sắp gửi “{state.held}”</span><button type="button" className="plain" onClick={() => connection.undoHeld()}>Hoàn tác</button></div>
        )}
        {replyTo && <ReplyBar to={replyTo} me={me.userId} partner={partner} onCancel={() => {
          setReply(null);
          // Đang gõ thì gõ tiếp: iPhone đóng bàn phím khi chạm nút. Bàn phím đang đóng thì đừng mở nó ra.
          if (document.documentElement.classList.contains("keyboard")) area.current?.focus();
        }} />}
        <LinkStrip preview={preview} sending={linking} />
        {ready && status !== "replaced" && preview.state === "none" && draft !== quiet && hintsOn() && <StickerStrip text={draft} onSend={(emoji, whole) => { sendSticker(emoji, whole); area.current?.focus(); }} />}
        {rec.at === "idle" && rec.error && <p className="banner" role="alert">{rec.error} <button type="button" className="link" onClick={() => recorder.drop()}>Đã hiểu</button></p>}
        {rec.at !== "idle" ? <VoiceComposer recorder={recorder} state={rec} disabled={!ready || status === "replaced"}
          onSend={async (clip) => { await sendVoice(clip, re); setReply(null); }} />
        : <Composer onVoice={canRecord() ? () => { hush(); void recorder.start(); } : undefined} area={area} text={draft} setText={setDraft} disabled={!state.ready || state.status === "replaced"} sending={linking} onSend={(text) => void sendDraft(text)} onMore={() => setSheet("more")} onSticker={() => setSheet("sticker")} />}
        {menuFor && !menuFor.withdrawn && menu && ready && status !== "replaced" && (
          <MessageMenu m={menuFor} me={me.userId} onClose={() => setMenu(null)}
            onReact={(e) => { setMenu(null); void connection.react(menuFor, e).catch(() => undefined); }}
            // Gỡ bảng xong mới focus được, và phải ngay trong cú chạm này thì iPhone mới mở bàn phím.
            onReply={() => { flushSync(() => { setMenu(null); setReply(menu); }); area.current?.focus(); }}
            onUndo={() => { setMenu(null); void connection.undo(menuFor).catch(() => undefined); }}
            onCopy={() => { setMenu(null); void navigator.clipboard.writeText(menuFor.text!).catch(() => undefined); }} />
        )}
        {sheet === "sticker" && <StickerSheet onClose={() => setSheet("none")} onSend={(emoji) => { setSheet("none"); sendSticker(emoji); }} />}
        {sheet === "more" && (
          <MoreSheet partner={partner} line={chosen && missLine(chosen, phrase)} held={state.held !== null} onClose={() => setSheet("none")}
            onPhoto={(file) => { setSheet("none"); setPicked(file); }}
            onMiss={() => { if (chosen) { setSheet("none"); sendMiss(chosen); } else setSheet("miss"); }}
            daily={state.daily !== null} onDaily={() => { setSheet("none"); daily.show(); }}
            love={loveText(state.love, new Date())} onLove={() => setSheet("love")}
            onChangeMiss={() => setSheet("changeMiss")} onPrank={() => setSheet("prank")} />
        )}
        {sheet === "love" && <LoveSheet love={state.love} onClose={() => setSheet("none")} onSave={(day) => { connection.setLove(day); setSheet("none"); }} />}
        {daily.open && daily.today && <DailySheet room={connection} date={daily.open} today={daily.today} day={daily.day} partner={partner} draft={daily.drafts[daily.open] ?? ""} setDraft={daily.draft}
          nudging={daily.on} onToggle={daily.toggle} onClose={daily.close} />}
        {sheet === "tampered" && (
          <Sheet title="Vì sao có cảnh báo này?" onClose={() => setSheet("none")}>
            <p>Máy bạn thấy tin bị thiếu, lặp hoặc không giải mã được.</p>
            <p>Do máy chủ lỗi, hoặc có người giấu, sửa tin. Tin khác vẫn an toàn.</p>
            <p>Hãy tắt app rồi mở lại. Nếu vẫn còn cảnh báo, hỏi {partner} xem tin có khớp không, và đừng nhắn chuyện quan trọng cho tới khi rõ.</p>
          </Sheet>
        )}
        {(sheet === "prank" || sheet === "revenge") && (
          <PrankSheet key={sheet} partner={partner} back={sheet === "revenge"} onClose={() => setSheet("none")}
            onSend={(prank) => { setSheet("none"); void sendPrank(prank).catch(() => undefined); }} />
        )}
        {playing && <PrankPlay prank={playing} partner={partner} onClose={(revenge) => { setPlaying(null); if (revenge) setSheet("revenge"); }} />}
        {sheet === "distance" && <DistanceSheet partner={partner} location={location} theirs={theirs} onClose={() => setSheet("none")} />}
        {sheet === "miss" && <MissSheet title="Lời nhớ" hint="Chạm để gửi. Lần sau bấm Lời nhớ là gửi câu này." phrase={phrase} onClose={() => setSheet("none")}
          onWrite={() => { setSheet("none"); push(() => setWriting("send")); }}
          onPick={(miss) => { saveMiss(miss); setSheet("none"); sendMiss(miss); }} />}
        {picked && <PhotoSheet file={picked} partner={partner} onClose={() => setPicked(null)}
          onSend={async (image) => { const photo = await connection.uploadPhoto(image); await connection.sendText(PHOTO_TEXT, { photo, ...re }); setReply(null); }} />}
        {opened && <PhotoViewer photo={opened} onClose={() => setOpened(null)} onDelete={(id) => connection.deletePhoto(id)} />}
        {cheering && <CheerSheet win={cheering} onClose={() => setCheering(null)}
          onSend={async ({ text, cheer }) => { await send(text, { cheer }); setCheering(null); }} />}
        {sheet === "changeMiss" && <MissSheet title="Đổi lời nhớ" phrase={phrase} onClose={() => setSheet("none")}
          onWrite={() => { setSheet("none"); push(() => setWriting("save")); }}
          onPick={(miss) => { saveMiss(miss); setSheet("none"); }} />}
      </main>
    </Tabbed>
  );
}

/** Hạn mức của phòng tính theo ngày UTC: giờ đặt lại, theo giờ trên máy. */
const quotaReset = () => new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });

export function LocationConsent({ partner, onYes, onNo }: { partner: string; onYes: () => void; onNo: () => void }) {
  return (
    <main className="page">
      <Header title="Chia sẻ khoảng cách?" onBack={onNo} />
      <div className="stack">
        <Orbs gap={0.5} />
        <p className="note"><Icon name="lock" />Mã hóa. Máy chủ không đọc được.</p>
        <p className="note"><Icon name="clock" />Chỉ gửi khi bạn đang mở app.</p>
        <p className="warning">Máy {partner} nhận được vị trí chính xác của bạn. Chỉ bật với người bạn tin.</p>
        <button type="button" onClick={onYes}><Icon name="pin" />Bật khoảng cách</button>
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

type MissSheetProps = { title: string; hint?: string; phrase: string; onPick: (miss: Miss) => void; onWrite: () => void; onClose: () => void };

function MissSheet({ title, hint, phrase, onPick, onWrite, onClose }: MissSheetProps) {
  const current = savedMiss(phrase);
  const choices: [Miss, string][] = [...(Object.entries(MISS) as [Miss, string][]), ...(phrase ? [[CUSTOM, phrase] as [Miss, string]] : [])];
  return (
    <Sheet title={title} onClose={onClose}>
      {hint && <p className="hint">{hint}</p>}
      {choices.map(([miss, text]) => (
        <button key={miss} type="button" className="secondary choice" aria-pressed={miss === current} onClick={() => onPick(miss)}>{text} 💗</button>
      ))}
      <button type="button" className="secondary" onClick={onWrite}><Icon name="pen" />{phrase ? "Sửa câu tự viết" : "Tự viết"}</button>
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
      <div className="bubble bubble--miss preview"><p>{clean || "…"} 💗</p></div>
      <p className="hint note"><Icon name="lock" />Màn hình khóa chỉ hiện “Đang nhớ bạn 💗”.</p>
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
      <p className="seen"><Icon name="pin" /><span><b>{partner}</b> <span className="visually-hidden">gửi vị trí: </span>{theirs ? whenText(theirs.t) : "chưa bật"}</span></p>
      <p className="seen"><Icon name="pin" /><span><b>Bạn</b> <span className="visually-hidden">gửi vị trí: </span>{location.sentAt ? whenText(location.sentAt) : "chưa gửi"}</span></p>
      <p className="hint">Đóng app là ngừng gửi.</p>
      {(error ?? location.error) && <p className="error" role="alert">{error ?? location.error}</p>}
      <button type="button" disabled={sending === "busy" || !location.sharing} onClick={async () => {
        setSending("busy");
        const problem = await location.sendNow();
        setError(problem);
        setSending(problem ? "no" : "done");
      }}>{sending === "busy" ? "Đang gửi…" : sending === "done" ? "Đã gửi ✓" : <><Icon name="send" />Gửi vị trí của tôi ngay</>}</button>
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

type StageProps = {
  tone: Tone; myName: string; partner: string; love: string | null; online: boolean; last: Message | undefined; me: string;
  mine: Point | null; theirs: (Point & { t: number }) | null; sharing: boolean; ready: boolean; onOpen: () => void; children: React.ReactNode;
};

const STALE_MS = 5 * 60_000; // vị trí cũ hơn mức này mới đáng ghi tuổi
const FLY_MS = 10_000;

/** Hai vòng tròn: mỗi người một màu, càng xa càng cách nhau. Chỉ nhãn khoảng cách là bấm được: chạm vào tên không được mở việc chia sẻ vị trí. */
function Stage({ tone, myName, partner, love, online, last, me, mine, theirs, sharing, ready, onOpen, children }: StageProps) {
  useTick();
  const meters = sharing && ready && mine && theirs ? distanceMeters(mine, theirs) : null;
  const age = theirs ? Date.now() - theirs.t : 0;
  const fly = last?.miss && Date.now() - last.at < FLY_MS;
  return (
    <div className="stage">
      <Orbs gap={meters === null ? 0.75 : orbGap(meters)} left={{ tone, name: myName }} right={{ tone: other(tone), name: partner, state: online ? "on" : "off" }}>
        {fly && <span key={last.from + last.id} className={`orbs__heart ${last.from === me ? "" : "orbs__heart--in"}`}>💗</span>}
      </Orbs>
      <div className="stage__text">
      <div className="stage__name">
        <h1>{partner}</h1>
        {love && <span className="stage__love"><span aria-hidden="true">💛 </span><span className="visually-hidden">Bên nhau: </span>{love}</span>}
      </div>
      <div className="stage__row">
      {children}
      <button type="button" className="stage__label" onClick={onOpen} data-testid={meters === null ? undefined : "distance"}
        aria-label={sharing ? undefined : "Bật khoảng cách"}>
        {!sharing ? <><Icon name="pin" />Khoảng cách</> /* chữ ngắn: chung hàng với trạng thái kết nối */
          // Chưa tải xong thì chưa biết, đừng nói là người ấy chưa bật.
          : !ready ? <><span className="stage__dots" aria-hidden="true">•••</span><span className="visually-hidden">Đang tải…</span></>
          : !theirs ? <><Icon name="pin" /><span className="visually-hidden">Bạn đang chia sẻ</span><small>Người ấy chưa bật</small></>
          : meters === null ? <><span className="stage__dots" aria-hidden="true">•••</span><span className="visually-hidden">Đang tìm vị trí…</span></>
          : <><span>{meters < 50 ? "Cạnh nhau" : distanceText(meters)}</span><small className={age < STALE_MS ? "visually-hidden" : ""}>{ageText(age)}</small></>}
      </button>
      </div>
      </div>
    </div>
  );
}

/** Chỗ đang đọc trong danh sách tin, tính từ đáy. Danh sách bị gỡ khi sang màn khác, nên cất ở màn chat. */
type Reading = { fromBottom: number; atBottom: boolean; newest: string };
type ListProps = {
  room: Room; gone: readonly string[]; onPhoto: (photo: Opened) => void;
  reading: React.RefObject<Reading | null>;
  partner: string; messages: Message[]; me: string; ready: boolean; hasMore: boolean; onOlder: () => void; onRetry: () => void;
  onFeedback: (share: DraftShare) => void; onCheer: (win: Win) => void; onPrank: (prank: Prank) => void;
  onMenu: (ref: Ref) => void;
  /** Kéo ngang một tin. Không có thì đang chưa gửi được gì. */
  onReply: ((ref: Ref) => void) | undefined;
};

/** Chữ của tin thường; tin mang thẻ hay lời nhớ thì `null`. */
const plainText = (m: Message) => (m.miss || m.draft || m.win || m.cheer || m.photo || m.voice || m.link || m.prank ? null : m.text);
const stickerIn = (m: Message) => stickerOf(plainText(m) ?? "");
const keyOf = (m: Ref) => m.from + m.id;
const NEAR_PX = 60; // cách đáy ít hơn thế thì coi như đang ở đáy

/*
 * Khung tin là flex column-reverse, bên trong chỉ một lớp bọc tin theo thứ tự thời gian. Nhờ vậy mốc cuộn nằm ở ĐÁY:
 * scrollTop = 0 là đáy, cuộn lên thì âm dần.
 * - Tin cũ chèn lên trên: không xê dịch gì, không phải gán scrollTop. iPhone dừng cú vuốt quán tính mỗi lần trang tự gán
 *   scrollTop, nên cách cũ (chèn rồi bù lại) làm khựng.
 * - Bàn phím hay ô nhập cao lên: đang ở đáy thì vẫn ở đáy, không cần theo dõi khung co giãn.
 * - Tin mới tới khi đang đọc tin cũ: lần này mới phải bù, vì tin mới chèn ở phía mốc. Chuyện này hiếm.
 */
const fromBottom = (el: HTMLElement) => Math.max(0, -el.scrollTop);

function MessageList({ room, gone, onPhoto, reading, partner, messages, me, ready, hasMore, onOlder, onRetry, onFeedback, onCheer, onPrank, onMenu, onReply }: ListProps) {
  const box = useRef<HTMLDivElement>(null);
  const saved = reading.current;
  const atBottom = useRef(saved?.atBottom ?? true);
  const lastFrom = useRef(0); // không lấy từ chỗ đã cất: bố cục lúc đó khác, so với nó là tưởng nhầm người dùng cuộn lên
  const last = messages.at(-1);
  const lastId = last ? keyOf(last) : "";
  const [unseen, setUnseen] = useState(false);
  const newest = useRef(saved?.newest ?? "");
  const lastMine = last?.from === me && last.state === "sending";
  // Tin đã có lúc mở danh sách thì không nảy lên như tin mới tới.
  const cheered = cheeredDays(messages, me);
  // Người kia gửi hàng trăm sticker thì cũng chỉ vài hình mới nhất chuyển động, không làm nóng máy này.
  const moving = new Set(messages.filter(stickerIn).slice(-MAX_HINTS).map(keyOf));
  const old = useRef<Set<string>>(null);
  old.current ??= new Set(messages.map(keyOf));

  const byKey = useMemo(() => new Map(messages.map((m) => [keyOf(m), m])), [messages]);
  const hold = useLongPress((bubble) => {
    const m = byKey.get(bubble.closest<HTMLElement>("[data-key]")?.dataset.key ?? "");
    if (m && !m.withdrawn && m.text !== null) onMenu({ from: m.from, id: m.id });
  });
  const arrow = useRef<HTMLSpanElement>(null);
  useSwipeReply(box, arrow, (key) => { const m = byKey.get(key); if (m) onReply?.({ from: m.from, id: m.id }); },
    (key) => { const m = byKey.get(key); return onReply !== undefined && m !== undefined && canReplyTo(m); });
  const [goal, setGoal] = useState(""); // tin gốc vừa được chạm tới từ khung trích
  const jump = async (ref: Ref) => { if (await room.find(ref)) setGoal(ref.from + ref.id); };
  useLayoutEffect(() => {
    if (!goal) return;
    box.current!.querySelector(`[data-key="${CSS.escape(goal)}"]`)?.scrollIntoView({ block: "center" });
    const timer = window.setTimeout(() => setGoal(""), 1_200);
    return () => clearTimeout(timer);
  }, [goal]);

  // Quay lại từ màn khác: về đúng chỗ đang đọc.
  useLayoutEffect(() => {
    if (saved && !saved.atBottom) box.current!.scrollTop = -saved.fromBottom;
  }, []);

  useLayoutEffect(() => {
    const el = box.current!;
    const before = newest.current;
    if (lastMine) el.scrollTop = 0; // mình vừa gửi: về đáy để thấy tin của mình
    else if (before && before !== lastId && !atBottom.current) {
      // Tin mới chèn ở đáy đẩy chỗ đang đọc lên: kéo xuống đúng bằng phần mới, đo từ tin cuối cũ tới đáy danh sách.
      const was = el.querySelector(`[data-key="${CSS.escape(before)}"]`);
      const list = el.firstElementChild!;
      if (was) el.scrollTop -= list.getBoundingClientRect().bottom - was.getBoundingClientRect().bottom;
    }
    if (before && before !== lastId && last!.from !== me && !atBottom.current) setUnseen(true);
    newest.current = lastId;
    reading.current = { fromBottom: fromBottom(el), atBottom: atBottom.current, newest: lastId };
  }, [messages]);

  const day = (at: number) => new Date(at).toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="messages__frame">
    <div className="messages" ref={box} role="log" aria-label="Tin nhắn" tabIndex={0} onScroll={(e) => {
      const el = e.currentTarget;
      const from = fromBottom(el);
      // Khung bị thu nhỏ (bàn phím, lời nhắc) cũng làm xa đáy; chỉ tính là rời đáy khi người dùng tự cuộn lên.
      const away = from > lastFrom.current;
      lastFrom.current = from;
      if (from < NEAR_PX) {
        atBottom.current = true;
        setUnseen(false);
      }
      else if (away) atBottom.current = false;
      reading.current = { fromBottom: from, atBottom: atBottom.current, newest: newest.current };
      // Còn một màn hình nữa là tới tin cũ nhất thì tải thêm, để cuộn tới nơi là đã có sẵn.
      if (el.scrollHeight - el.clientHeight - from < el.clientHeight && hasMore) onOlder();
    }}>
      <div className="messages__list" {...hold}>
        {hasMore && <button type="button" className="plain" onClick={onOlder}>Xem tin cũ hơn</button>}
        {!ready && messages.length === 0 && <p className="hint messages__empty">Đang mở tin nhắn…</p>}
        {ready && messages.length === 0 && <p className="hint messages__empty">Gửi lời chào đầu tiên nhé.</p>}
        {messages.map((m, i) => {
          const newDay = i === 0 || day(messages[i - 1]!.at) !== day(m.at);
          const mine = m.from === me;
          const sticker = stickerIn(m);
          const next = messages[i + 1];
          // Tin liền nhau của một người thì gộp lại, chỉ tin cuối mới hiện giờ.
          const end = !next || next.from !== m.from || next.at - m.at > GROUP_MS || day(next.at) !== day(m.at);
          return (
            <div key={keyOf(m)} data-key={keyOf(m)} className={`messages__row ${end ? "messages__row--end" : ""} ${old.current!.has(keyOf(m)) ? "" : "messages__row--new"} ${goal === keyOf(m) ? "messages__row--goal" : ""}`}>
              {newDay && <p className="messages__day">{day(m.at)}</p>}
              {m.re && <Quote mine={mine} m={m} target={byKey.get(keyOf(m.re))} hasMore={hasMore} me={me} partner={partner} onJump={() => void jump(m.re!)} />}
              <div className={`bubble ${m.withdrawn ? "bubble--gone" : ""} ${mine ? "bubble--mine" : ""} ${m.miss ? "bubble--miss" : ""} ${m.draft ? "bubble--share" : ""} ${m.photo ? "bubble--photo" : ""} ${m.link ? "bubble--link" : ""} ${sticker || emojiOnly(plainText(m) ?? "") ? "bubble--emoji" : ""}`}>
                <span className="visually-hidden">{mine ? "Bạn" : partner}: </span>
                {m.withdrawn ? <p>{WITHDRAWN}</p>
                  : m.photo ? <PhotoBody m={m} room={room} mine={mine} gone={gone.includes(m.photo.id)} onOpen={onPhoto} />
                  : m.voice ? <VoiceBody m={m} room={room} />
                  : sticker ? <StickerArt emoji={sticker} moving={moving.has(keyOf(m))} />
                  : <ShareBody m={m} mine={mine} cheered={cheered} onFeedback={onFeedback} onCheer={onCheer} onPrank={onPrank} />}
                {m.link && <LinkCardBody m={m} room={room} gone={m.link.photo !== undefined && gone.includes(m.link.photo.id)} />}
              </div>
              {m.reactions && <Reactions list={m.reactions} me={me} partner={partner} />}
              {!m.withdrawn && m.text !== null && <button type="button" className="secondary bubble__menu" onClick={() => onMenu({ from: m.from, id: m.id })}>Tùy chọn tin nhắn</button>}
              {m.state === "sending" || m.undoing === "sending"
                ? <time><Icon name="clock" /><span className={m.undoing ? "" : "visually-hidden"}>{m.undoing ? "Đang thu hồi…" : "Đang gửi…"}</span></time>
                : <time className={end ? "" : "visually-hidden"} dateTime={new Date(m.at).toISOString()}>{new Date(m.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</time>}
              {(m.state === "failed" || m.reactFailed) && <button type="button" className="bubble__retry" onClick={onRetry}>Chưa gửi, thử lại</button>}
              {m.undoing === "failed" && <button type="button" className="bubble__retry" onClick={onRetry}>Chưa thu hồi, thử lại</button>}
              {m.undoing === "late" && <small className="hint bubble__note">Quá 24 giờ, không thu hồi được</small>}
            </div>
          );
        })}
      </div>
    </div>
    <span className="messages__reply" ref={arrow} aria-hidden="true"><Icon name="reply" /></span>
    {unseen && <button type="button" className="messages__new" onClick={() => {
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      box.current!.scrollTo({ top: 0, behavior: calm ? "instant" : "smooth" });
    }}>Tin mới ↓</button>}
    </div>
  );
}

type ComposerProps = { area: RefObject<HTMLTextAreaElement | null>; text: string; setText: (text: string) => void; disabled: boolean; sending: boolean; onSend: (text: string) => void; onMore: () => void; onSticker: () => void;
  /** Không có thì máy này không ghi được. */
  onVoice: (() => void) | undefined;
};

const SETTLE_MS = 600;

function Composer({ area, text, setText, disabled, sending, onSend, onMore, onSticker, onVoice }: ComposerProps) {
  const empty = !text.trim();
  const cleared = useRef(-Infinity); // lúc nút Gửi vừa đổi thành micro
  const typed = useRef(!empty);
  useLayoutEffect(() => {
    if (empty && typed.current) cleared.current = performance.now();
    typed.current = !empty;
  }, [empty]);
  useLayoutEffect(() => {
    const el = area.current!;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    onSend(value);
    area.current?.focus();
  };
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {/* Luôn ở đây, kể cả lúc đang gõ: nút tự biến mất thì ô nhập nhảy và người dùng phải tìm lại. */}
      <button type="button" className="composer__more" aria-label="Thêm" disabled={disabled} onClick={onMore}><Icon name="plus" /></button>
      <div className="composer__box">
      <textarea ref={area} value={text} readOnly={sending} rows={1} maxLength={MAX_LENGTH} placeholder="Nhắn gì đó…" aria-label="Tin nhắn mới" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !("ontouchstart" in window)) { e.preventDefault(); send(); }
        }} />
      <button type="button" className="composer__sticker" aria-label="Chọn sticker" disabled={disabled} onClick={onSticker}><Icon name="smile" /></button>
      </div>
      {/* Giữ bàn phím không bị đóng khi bấm gửi. */}
      {empty && onVoice
        // Chạm Gửi hai lần liền thì lần sau rơi đúng vào micro: bỏ qua, không ai được bị ghi âm vì lỡ tay.
        ? <button key="voice" type="button" className="composer__more" aria-label="Ghi tin thoại" disabled={disabled} onPointerDown={(e) => e.preventDefault()}
            onClick={() => { if (performance.now() - cleared.current > SETTLE_MS) onVoice(); }}><Icon name="mic" /></button>
        : <button key="send" type="submit" className="composer__go" aria-label="Gửi" aria-busy={sending} disabled={disabled || empty} onPointerDown={(e) => e.preventDefault()}><Icon name="send" /></button>}
    </form>
  );
}
