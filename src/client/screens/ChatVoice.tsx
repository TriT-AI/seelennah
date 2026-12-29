import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { clock } from "../../chat/media";
import type { Bytes } from "../../crypto/encoding";
import { ApiError, errorText } from "../errors";
import { Icon } from "../Icon";
import { isActive, subscribe } from "../lock";
import { type Clip, type Rec, Recorder } from "../recorder";
import type { Message, Room } from "../room";
import { useNear } from "../useNear";

let playing: HTMLAudioElement | null = null; // mỗi lúc một tin
export const hush = () => playing?.pause();

/** Micro của màn chat. Ẩn hay khóa app thì dừng ngay trong sự kiện, không chờ React vẽ lại; rời màn (`away`) cũng dừng. */
export function useRecorder(away: boolean): [Recorder, Rec] {
  const [recorder] = useState(() => new Recorder());
  const state = useSyncExternalStore(recorder.subscribe, recorder.getSnapshot);
  useEffect(() => {
    const off = subscribe(() => { if (!isActive()) recorder.stop(); });
    return () => { off(); recorder.drop(); };
  }, [recorder]);
  useEffect(() => { if (away) recorder.stop(); }, [away, recorder]);
  return [recorder, state];
}

export function Player({ bytes, s, label }: { bytes: Bytes | null; s: number; label: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [src, setSrc] = useState<string>();
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (!bytes) return;
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/mp4" }));
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [bytes]);
  // Khóa hay ẩn app mà loa vẫn đọc tin thì khóa cũng như không.
  useEffect(() => subscribe(() => { if (!isActive()) audio.current?.pause(); }), []);
  if (bad) return <p>Không nghe được tin này.</p>;
  const all = audio.current && Number.isFinite(audio.current.duration) ? audio.current.duration : s;
  return (
    <div className="voice">
      <button type="button" aria-label={on ? "Dừng phát" : `${label}, ${clock(s)}`} disabled={!src}
        onClick={() => { const el = audio.current!; if (el.paused) void el.play().catch(() => undefined); else el.pause(); }}>
        <Icon name={on ? "pause" : "play"} />
      </button>
      <span className="voice__bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, at / all)})` }} /></span>
      <span className="voice__time" aria-hidden="true">{clock(on || at > 0 ? at : s)}</span>
      <audio ref={audio} src={src} preload="metadata"
        onPlay={(e) => { if (playing !== e.currentTarget) hush(); playing = e.currentTarget; setOn(true); }}
        onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }}
        onTimeUpdate={(e) => { if (!e.currentTarget.ended) setAt(e.currentTarget.currentTime); }} onError={() => setBad(true)} />
    </div>
  );
}

/** Tải khi sắp cuộn tới, để lúc chạm là phát được ngay: iPhone chỉ cho phát ngay trong cú chạm. */
export function VoiceBody({ m, room }: { m: Message; room: Room }) {
  const { id, s } = m.voice!;
  const [box, near] = useNear();
  const [state, setState] = useState<Bytes | "loading" | "gone" | "failed">("loading");
  useEffect(() => {
    if (!near || state !== "loading") return;
    let live = true;
    room.loadVoice(m.from, id).then(
      (bytes) => { if (live) setState(bytes); },
      (e) => { if (live) setState(e instanceof ApiError && e.status === 404 ? "gone" : "failed"); },
    );
    return () => { live = false; };
  }, [near, state, room, m.from, id]);
  return (
    <div ref={box}>
      {state === "gone" ? <p>Tin thoại đã bị xóa</p>
        : state === "failed" ? <button type="button" className="share__btn" onClick={() => setState("loading")}>Chưa tải được. Thử lại</button>
        : <Player bytes={state === "loading" ? null : state} s={s} label="Nghe tin thoại" />}
    </div>
  );
}

const BARS = 24;

/** Đồng hồ và sóng: nhìn là biết micro có nghe thấy mình không. */
export function Live({ recorder, since }: { recorder: Recorder; since: number }) {
  const [bars, setBars] = useState<number[]>(() => Array(BARS).fill(0));
  useEffect(() => {
    const timer = setInterval(() => setBars((old) => [...old.slice(1), recorder.level()]), 100);
    return () => clearInterval(timer);
  }, [recorder]);
  return (
    <>
      <span className="recording__dot" aria-hidden="true" />
      <span className="voice__time" role="timer" aria-live="off">{clock((performance.now() - since) / 1000)}</span>
      <span className="recording__wave" aria-hidden="true">{bars.map((v, i) => <i key={i} style={{ transform: `scaleY(${0.08 + v * 0.92})` }} />)}</span>
    </>
  );
}

/** Thay ô soạn trong lúc ghi và nghe lại. Gửi hỏng thì bản ghi còn đây để gửi lại. */
export function VoiceComposer({ recorder, state, disabled, onSend }: { recorder: Recorder; state: Exclude<Rec, { at: "idle" }>; disabled: boolean; onSend: (clip: Clip) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  // Ô soạn vừa bị thay: đưa tiêu điểm sang nút kế tiếp, để bàn phím và VoiceOver không bị rơi về đầu trang.
  useEffect(() => next.current?.focus({ preventScroll: true }), [state.at]);
  return (
    <>
      {error && <p className="error recording__error" role="alert">{error}</p>}
      <div className="composer" role="group" aria-label="Ghi tin thoại">
        <button type="button" className="composer__more" aria-label="Bỏ bản ghi" disabled={busy} onClick={() => recorder.drop()}><Icon name="close" /></button>
        <div className="recording">
          {state.at === "asking" ? <p className="hint" role="status">Đang mở micro…</p>
            : state.at === "on" ? <Live recorder={recorder} since={state.since} />
            : <Player bytes={state.clip.bytes} s={state.clip.s} label="Nghe lại" />}
        </div>
        {state.at === "done"
          ? <button key="send" ref={next} type="button" className="composer__go" aria-label="Gửi tin thoại" aria-busy={busy} disabled={busy || disabled} onClick={async () => {
              setBusy(true);
              setError(null);
              hush();
              try {
                await onSend(state.clip);
                recorder.drop();
              } catch (e) {
                setError(errorText(e));
                setBusy(false);
              }
            }}><Icon name="send" /></button>
          : <button key="stop" ref={next} type="button" className="recording__stop" aria-label="Dừng ghi" disabled={state.at !== "on"} onClick={() => recorder.stop()}><Icon name="stop" /></button>}
      </div>
    </>
  );
}
