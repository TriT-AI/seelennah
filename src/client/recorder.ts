import { MAX_VOICE_BYTES, MAX_VOICE_S, VOICE_MIME } from "../chat/media";
import type { Bytes } from "../crypto/encoding";

/** Bản ghi chưa gửi. Chỉ nằm trong bộ nhớ. */
export type Clip = { bytes: Bytes; s: number };
/** `since`: mốc `performance.now()` lúc bắt đầu. `max`: số giây tối đa của lượt này. */
export type Rec = { at: "idle"; error?: string } | { at: "asking" } | { at: "on"; since: number; max: number } | { at: "done"; clip: Clip };

/** Tiếng nói nghe rõ ở mức này; 2 phút khoảng 480 KB. */
const BITS = 32_000;

export const canRecord = () => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(VOICE_MIME) && typeof navigator.mediaDevices?.getUserMedia === "function";

const release = (stream: MediaStream) => { for (const track of stream.getTracks()) track.stop(); };
const FAILED = "Chưa ghi được. Thử lại nhé.";
const askError = (e: unknown) => {
  const name = e instanceof Error ? e.name : "";
  return name === "NotAllowedError" ? "Chưa có quyền dùng micro. Cho phép rồi thử lại." : name === "NotFoundError" ? "Máy này không có micro." : FAILED;
};

/**
 * Giữ micro. Luật duy nhất: rời khỏi "on" bằng đường nào thì micro cũng đã tắt, và tắt ngay chứ không chờ bộ ghi trả lời.
 * Việc bất đồng bộ (hỏi quyền, lấy byte) về lúc `turn` đã đổi là của một lượt đã bỏ: chỉ dọn, không đụng trạng thái.
 */
export class Recorder {
  private state: Rec = { at: "idle" };
  private listeners = new Set<() => void>();
  private turn = 0;
  private end = () => {}; // tắt micro và bộ ghi của lượt đang ghi
  private meter: AnalyserNode | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.state;

  private set(state: Rec) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }

  async start(): Promise<void> {
    if (this.state.at !== "idle") return;
    const turn = ++this.turn;
    this.set({ at: "asking" });
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      if (turn === this.turn) this.set({ at: "idle", error: askError(e) });
      return;
    }
    if (turn !== this.turn) return release(stream); // đã bỏ trong lúc máy còn hỏi quyền
    try {
      this.record(stream, turn);
    } catch {
      release(stream);
      this.set({ at: "idle", error: FAILED });
    }
  }

  private record(stream: MediaStream, turn: number) {
    const recorder = new MediaRecorder(stream, { mimeType: VOICE_MIME, audioBitsPerSecond: BITS });
    const parts: Blob[] = [];
    const since = performance.now();
    let s = 0;
    // Máy được phép ghi nặng hơn mức xin: khi đó cho ghi ngắn lại, thay vì để người dùng nói xong mới báo quá lớn.
    const max = Math.min(MAX_VOICE_S, Math.floor((MAX_VOICE_BYTES * 8 * 0.9) / (recorder.audioBitsPerSecond || BITS)));
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = () => { // cũng tới khi cuộc gọi hay iOS cắt micro
      this.end();
      if (turn === this.turn) void this.finish(parts, s, turn);
    };
    recorder.start();
    const closeMeter = this.listen(stream);
    const timer = setTimeout(() => this.end(), max * 1000);
    this.end = () => {
      this.end = () => {};
      clearTimeout(timer);
      s = Math.min(MAX_VOICE_S, Math.max(1, Math.round((performance.now() - since) / 1000)));
      if (recorder.state !== "inactive") recorder.stop();
      release(stream);
      closeMeter();
    };
    this.set({ at: "on", since, max });
  }

  private async finish(parts: Blob[], s: number, turn: number) {
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    if (turn !== this.turn) return;
    this.set(bytes.length > 0 && bytes.length <= MAX_VOICE_BYTES ? { at: "done", clip: { bytes, s } } : { at: "idle", error: FAILED });
  }

  /** Đo tiếng để vẽ sóng. Không có cũng ghi được, nên hỏng thì bỏ qua. */
  private listen(stream: MediaStream): () => void {
    try {
      const audio = new AudioContext(), meter = audio.createAnalyser();
      meter.fftSize = 4096; // khoảng 90 ms: màn hình hỏi mỗi 100 ms, ngắn hơn thì lọt tiếng
      audio.createMediaStreamSource(stream).connect(meter);
      void audio.resume().catch(() => undefined);
      this.meter = meter;
      return () => {
        this.meter = null;
        void audio.close().catch(() => undefined);
      };
    } catch {
      return () => {};
    }
  }

  /** Độ to lúc này, 0 đến 1. */
  level(): number {
    if (!this.meter) return 0;
    const wave = new Uint8Array(this.meter.fftSize);
    this.meter.getByteTimeDomainData(wave);
    return Math.min(1, Math.sqrt(wave.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / wave.length) * 5);
  }

  /** Dừng và giữ bản ghi để nghe lại. Đang hỏi quyền thì chưa có gì để giữ: bỏ luôn. */
  stop() {
    if (this.state.at === "asking") this.drop();
    else this.end();
  }

  /** Bỏ bản ghi, hoặc bỏ câu báo lỗi. */
  drop() {
    this.turn++;
    this.end();
    if (this.state.at !== "idle" || this.state.error) this.set({ at: "idle" });
  }
}
