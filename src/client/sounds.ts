/**
 * Âm thanh của phần học và của cú quậy màn hình. Tự tạo bằng Web Audio: không có file để tải nên CSP giữ nguyên, không dính bản quyền.
 * Trên iPhone, Web Audio nghe theo nút gạt im lặng và không cắt nhạc đang phát.
 */
export const SOUNDS = ["flip", "knew", "forgot", "right", "wrong", "done", "meo", "ca", "hon", "muoi", "swat"] as const;
export type Sound = (typeof SOUNDS)[number];

/** Một tiếng gõ mềm như kalimba. `bend`: lúc bắt đầu lệch bao nhiêu lần so với `hz`, tạo tiếng "bóp" tròn. `knock`: tiếng gõ ở đầu. */
export type Note = { at: number; hz: number; decay: number; gain: number; bend: number; knock: number };

const note = (at: number, hz: number, decay: number, gain: number, bend = 0.97, knock = 0.16): Note => ({ at, hz, decay, gain, bend, knock });

const FIFTH = 1.5;
const COMBO = [659.26, 739.99, 880, 987.77, 1108.73]; // ngũ cung La trưởng: nốt nào đi với nốt nào cũng êm

/** `combo`: đã đúng liên tiếp bao nhiêu lần trước đó. */
export function notes(sound: Sound, combo = 0): Note[] {
  switch (sound) {
    case "flip":
      return [note(0, 1180, 0.05, 0.12, 1.25, 0)];
    case "knew":
      return [note(0, 587.33, 0.13, 0.32, 0.72, 0.05)];
    case "forgot":
      return [note(0, 369.99, 0.13, 0.3, 1.18, 0)];
    case "right": {
      const hz = COMBO[Math.min(combo, COMBO.length - 1)]!;
      return [note(0, hz, 0.22, 0.42), note(0.08, hz * FIFTH, 0.38, 0.4)]; // hai nốt, như hai người
    }
    case "wrong":
      return [note(0, 392, 0.14, 0.4, 1.06, 0.04), note(0.12, 311.13, 0.24, 0.4, 1.08, 0.04)];
    case "meo":
      return [note(0, 880, 0.18, 0.34, 0.6, 0), note(0.15, 520, 0.36, 0.34, 1.7, 0)];
    case "ca":
      return [note(0, 262, 0.2, 0.5, 2.6, 0.3), note(0.12, 294, 0.2, 0.4, 2.4, 0.3)];
    case "hon":
      return [note(0, 1240, 0.09, 0.34, 0.45, 0.1)];
    case "muoi":
      return [0, 0.09, 0.18, 0.27].map((at, i) => note(at, i % 2 ? 640 : 690, 0.12, 0.14, 1.04, 0));
    case "swat":
      return [note(0, 330, 0.1, 0.5, 2.2, 0.5)];
    case "done":
      return [
        ...[659.26, 880, 1108.73, 1318.51].map((hz, i) => note(i * 0.1, hz, 0.45, 0.36)),
        ...[880, 1108.73, 1318.51, 1760].map((hz) => note(0.46, hz, 1.2, 0.2)),
      ];
  }
}

/** Lên lịch phát. Tách riêng để dựng thử được mà không cần loa. */
export function schedule(audio: BaseAudioContext, list: Note[], start: number): void {
  const out = audio.createGain();
  const echo = audio.createDelay(0.3), echoLevel = audio.createGain();
  out.gain.value = 0.55;
  echo.delayTime.value = 0.12;
  echoLevel.gain.value = 0.14; // vang nhẹ một lần, cho bớt khô
  out.connect(audio.destination);
  out.connect(echo).connect(echoLevel).connect(audio.destination);

  const tone = (at: number, hz: number, from: number, decay: number, gain: number) => {
    const osc = audio.createOscillator(), level = audio.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(hz, at + 0.045);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(gain, at + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(level).connect(out);
    osc.start(at);
    osc.stop(at + decay);
  };
  for (const { at, hz, decay, gain, bend, knock } of list) {
    tone(start + at, hz, hz * bend, decay, gain);
    tone(start + at, hz * 2, hz * 2 * bend, decay * 0.6, gain * 0.18); // thêm quãng tám cho loa nhỏ nghe rõ
    if (knock > 0) tone(start + at, hz * 3.98, hz * 3.98, 0.05, gain * knock);
  }
}

const KEY = "sounds";
export const soundOn = (): boolean => localStorage.getItem(KEY) !== "off";
export const setSound = (on: boolean): void => localStorage.setItem(KEY, on ? "on" : "off");

let audio: AudioContext | null = null;

/** Phải gọi trong lúc người dùng chạm, không thì iPhone không cho phát. Không phát được thì thôi. */
export function play(sound: Sound, combo = 0): void {
  if (!soundOn()) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") audio.resume().catch(() => undefined); // vừa quay lại app thì iPhone tạm ngắt
    schedule(audio, notes(sound, combo), audio.currentTime + 0.01);
  } catch {
    // Máy không có Web Audio: học không có tiếng.
  }
}
