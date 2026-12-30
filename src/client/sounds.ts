/**
 * Âm thanh của phần học và của cú quậy màn hình. Tự tạo bằng Web Audio: không có file để tải nên CSP giữ nguyên, không dính bản quyền.
 * Trên iPhone, Web Audio nghe theo nút gạt im lặng và không cắt nhạc đang phát.
 */
export const SOUNDS = ["flip", "knew", "forgot", "right", "wrong", "done", "meo", "ca", "hon", "muoi", "swat", "meow", "meowLong"] as const;
export type Sound = (typeof SOUNDS)[number];

/** Một tiếng gõ mềm như kalimba. `bend`: lúc bắt đầu lệch bao nhiêu lần so với `hz`, tạo tiếng "bóp" tròn. `glide`: trượt về `hz` trong bao nhiêu giây. `knock`: tiếng gõ ở đầu. */
export type Note = { at: number; hz: number; decay: number; gain: number; bend: number; knock: number; glide: number };

const note = (at: number, hz: number, decay: number, gain: number, bend = 0.97, knock = 0.16, glide = 0.045): Note => ({ at, hz, decay, gain, bend, knock, glide });

const FIFTH = 1.5;
const COMBO = [659.26, 739.99, 880, 987.77, 1108.73]; // ngũ cung La trưởng: nốt nào đi với nốt nào cũng êm

const MEOWS = [1, 1.12, 0.88]; // ba giọng mèo, để nghe nhiều không chán
/** Meow dài bao lâu. Giọng đọc tiếng Đức chờ hết meow mới nói, để không đè lên nhau. */
export const MEOW_MS = 550;
/** Lên nhanh (mi) rồi trượt xuống chậm (ao). Nốt sau bắt đầu đúng cao độ nốt trước vừa tới. */
const meow = (pitch: number, tail: number): Note[] =>
  [note(0, 980 * pitch, 0.2, 0.34, 0.62, 0, 0.12), note(0.13, 560 * pitch, tail, 0.36, 1.75, 0, 0.28)];

/** `combo`: đã đúng liên tiếp bao nhiêu lần trước đó; với "meow" thì là chọn giọng nào. */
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
    case "meow":
      return meow(MEOWS[combo % MEOWS.length]!, 0.4);
    case "meowLong":
      return meow(1, 0.8);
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

  const tone = (at: number, hz: number, from: number, decay: number, gain: number, glide = 0.045) => {
    const osc = audio.createOscillator(), level = audio.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(hz, at + glide);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(gain, at + 0.006);
    level.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    osc.connect(level).connect(out);
    osc.start(at);
    osc.stop(at + decay);
  };
  for (const { at, hz, decay, gain, bend, knock, glide } of list) {
    tone(start + at, hz, hz * bend, decay, gain, glide);
    tone(start + at, hz * 2, hz * 2 * bend, decay * 0.6, gain * 0.18, glide); // thêm quãng tám cho loa nhỏ nghe rõ
    if (knock > 0) tone(start + at, hz * 3.98, hz * 3.98, 0.05, gain * knock);
  }
}

/**
 * Meow là một giọng liền chứ không phải hai tiếng gõ: cao độ lên rồi xuống theo hai nốt, giữ hơi gần hết rồi mới tắt.
 * Tiếng gốc rè như dây thanh; hai bộ lọc là khoang miệng, mở ra ở giữa ("mi-a") rồi khép lại ("ao").
 */
export function scheduleMeow(audio: BaseAudioContext, [up, down]: Note[], start: number): void {
  if (!up || !down) return;
  const top = start + up.glide, fall = start + down.at, bottom = fall + down.glide, end = fall + down.decay;
  const throat = audio.createOscillator(), breath = audio.createGain();
  throat.type = "sawtooth";
  throat.frequency.setValueAtTime(up.hz * up.bend, start);
  throat.frequency.exponentialRampToValueAtTime(up.hz, top);
  throat.frequency.setValueAtTime(up.hz, fall);
  throat.frequency.exponentialRampToValueAtTime(down.hz, bottom);
  breath.gain.setValueAtTime(0, start);
  breath.gain.linearRampToValueAtTime(up.gain, start + 0.05);
  breath.gain.setValueAtTime(up.gain, end - 0.22);
  breath.gain.linearRampToValueAtTime(0, end);
  for (const [closed, open, loud] of [[700, 1500, 1], [2100, 2900, 0.35]] as const) {
    const mouth = audio.createBiquadFilter(), level = audio.createGain();
    mouth.type = "bandpass";
    mouth.Q.value = 3;
    mouth.frequency.setValueAtTime(closed, start);
    mouth.frequency.exponentialRampToValueAtTime(open, fall + 0.04);
    mouth.frequency.exponentialRampToValueAtTime(closed, end);
    level.gain.value = loud;
    throat.connect(mouth).connect(level).connect(breath);
  }
  breath.connect(audio.destination);
  throat.start(start);
  throat.stop(end);
}

/** Tiếng Momo thu từ mèo thật (scripts/make-meow.py), nằm chung gói với hình nên không thêm lượt tải nào. */
export const CLIPS = ["mew", "call", "small", "trill", "soft", "sweet", "long", "purr", "shake", "grr", "grumble", "tiny", "kitten", "chirp", "brr", "huff", "short"] as const;
export type Clip = (typeof CLIPS)[number];
const IN_LESSON: readonly Clip[] = ["mew", "call", "small", "short"]; // đều ngắn hơn MEOW_MS
let clips: ReadonlyMap<string, AudioBuffer> = new Map();

/** Giải mã sẵn lúc gói vừa về: chạm vào mới giải mã thì tiếng tới sau cú chạm. Hỏng đoạn nào thì đoạn đó im. */
export async function loadClips(files: Iterable<readonly [string, Uint8Array]>): Promise<void> {
  try {
    const decoder = new OfflineAudioContext(1, 1, 44_100);
    const all = await Promise.all([...files].map(async ([name, data]) => {
      const sound = await decoder.decodeAudioData(data.slice().buffer as ArrayBuffer).catch(() => null);
      return sound && ([name, sound] as const);
    }));
    clips = new Map(all.filter((one) => one !== null));
  } catch {
    // Máy không có Web Audio: Momo không có tiếng.
  }
}

const KEY = "sounds";
export const soundOn = (): boolean => localStorage.getItem(KEY) !== "off";
export const setSound = (on: boolean): void => localStorage.setItem(KEY, on ? "on" : "off");

let audio: AudioContext | null = null;
function ready(): AudioContext {
  audio ??= new AudioContext();
  if (audio.state !== "running") audio.resume().catch(() => undefined); // vừa quay lại app thì iPhone tạm ngắt
  return audio;
}

const FADE = 0.06;
let hush: () => void = () => undefined;
/** Một chuỗi tiếng kêu, ví dụ meow meow. Số là cao hay trầm hơn bản thu bao nhiêu lần. */
export type Song = readonly (readonly [clip: Clip, rate?: number])[];
const PAUSE = 0.07; // nghỉ một nhịp giữa hai tiếng
/** Momo kêu. Một con mèo chỉ có một giọng: tiếng mới cắt tiếng cũ. Trả về cách làm im, hay null nếu không kêu được. */
export function voice(song: Song, { rate = 1, after = 0, loop = false } = {}): (() => void) | null {
  const notes = song.flatMap(([clip, own = 1]) => { const sound = clips.get(clip); return sound ? [{ sound, speed: own * rate }] : []; });
  if (notes.length === 0 || !soundOn()) return null;
  try {
    const audio = ready(), level = audio.createGain(), sources: AudioBufferSourceNode[] = [];
    hush();
    level.connect(audio.destination);
    let at = audio.currentTime + after, over = false;
    for (const { sound, speed } of notes) {
      const source = audio.createBufferSource();
      source.buffer = sound;
      source.loop = loop;
      source.playbackRate.value = speed;
      source.connect(level);
      source.start(at);
      sources.push(source);
      at += sound.duration / speed + PAUSE;
    }
    sources.at(-1)!.onended = () => { over = true; };
    return (hush = () => {
      if (over) return;
      over = true;
      level.gain.setTargetAtTime(0, audio.currentTime, FADE / 3); // tắt phụt thì nghe "bụp"
      for (const source of sources) source.stop(audio.currentTime + FADE);
    });
  } catch {
    return null;
  }
}

/** Phải gọi trong lúc người dùng chạm, không thì iPhone không cho phát. Không phát được thì thôi. `after`: chờ bao nhiêu giây mới kêu. */
export function play(sound: Sound, combo = 0, after = 0): void {
  if (!soundOn()) return;
  if (sound === "meow" && voice([[IN_LESSON[combo % IN_LESSON.length]!]], { after })) return;
  if (sound === "meowLong" && voice([["long"]], { after })) return;
  try {
    const audio = ready();
    (sound.startsWith("meow") ? scheduleMeow : schedule)(audio, notes(sound, combo), audio.currentTime + 0.01 + after);
  } catch {
    // Máy không có Web Audio: học không có tiếng.
  }
}
