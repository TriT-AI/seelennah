import { afterEach, expect, test, vi } from "vitest";
import { MEOW_MS, SOUNDS, notes, play, setSound, soundOn } from "../../src/client/sounds";

const end = (list: ReturnType<typeof notes>) => Math.max(...list.map((n) => n.at + n.decay));

afterEach(() => vi.unstubAllGlobals());

function fakeStorage() {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
}

test("đúng thì đi lên, sai thì đi xuống và trầm hơn", () => {
  const [right, wrong] = [notes("right"), notes("wrong")];
  expect(right.at(-1)!.hz).toBeGreaterThan(right[0]!.hz);
  expect(wrong.at(-1)!.hz).toBeLessThan(wrong[0]!.hz);
  expect(wrong[0]!.hz).toBeLessThan(right[0]!.hz);
  expect(wrong.at(-1)!.hz).toBeGreaterThan(250); // loa điện thoại không phát nổi tiếng trầm hơn
});

test("tiếng nghe nhiều lần thì ngắn, và lật thẻ nhỏ hơn hẳn", () => {
  for (const name of ["flip", "knew", "forgot", "right", "wrong"] as const) expect(end(notes(name)), name).toBeLessThan(0.5);
  expect(end(notes("done"))).toBeLessThan(2);
  expect(notes("flip")[0]!.gain).toBeLessThan(notes("right")[0]!.gain / 2);
});

test("đúng liên tiếp thì cao dần, tới một mức rồi thôi", () => {
  const heights = [0, 1, 2, 3, 4, 5, 50].map((combo) => notes("right", combo)[0]!.hz);
  expect(heights.slice(0, 5)).toEqual([...new Set(heights.slice(0, 5))].sort((a, b) => a - b));
  expect(heights[5]).toBe(heights[4]);
  expect(heights[6]).toBe(heights[4]);
});

test("tắt thì im hẳn, mở lại app vẫn nhớ", () => {
  fakeStorage();
  const made = vi.fn();
  vi.stubGlobal("AudioContext", class { constructor() { made(); } });
  expect(soundOn()).toBe(true);
  setSound(false);
  expect(soundOn()).toBe(false);
  play("right");
  expect(made).not.toHaveBeenCalled();
});

test("máy không có hoặc chặn âm thanh: học vẫn bình thường", () => {
  fakeStorage();
  for (const name of SOUNDS) expect(() => play(name)).not.toThrow();
  vi.stubGlobal("AudioContext", class { constructor() { throw new Error("chặn"); } });
  expect(() => play("right")).not.toThrow();
});

test("meow: lên rồi xuống, dứt trước khi giọng đọc bắt đầu", () => {
  for (const i of [0, 1, 2]) {
    const [up, down] = notes("meow", i);
    expect(up!.bend).toBeLessThan(1); // trượt lên
    expect(down!.bend).toBeGreaterThan(1); // trượt xuống
    expect(end(notes("meow", i)) * 1000).toBeLessThanOrEqual(MEOW_MS);
  }
  expect(end(notes("meowLong"))).toBeGreaterThan(end(notes("meow")));
});

test("ba tiếng meow khác nhau, hết vòng thì lặp lại", () => {
  expect(new Set([0, 1, 2].map((i) => JSON.stringify(notes("meow", i)))).size).toBe(3);
  expect(notes("meow", 3)).toEqual(notes("meow", 0));
});

test("tiếng cũ không đổi", () => {
  for (const name of SOUNDS) if (!name.startsWith("meow")) for (const n of notes(name)) expect(n.glide, name).toBe(0.045);
});

/** Ghi lại lúc bắt đầu và cao độ đích của từng tiếng. */
function fakeAudio() {
  const ramps: { hz: number; at: number }[] = [], starts: number[] = [];
  const param = (pitch: boolean) => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {},
    exponentialRampToValueAtTime(hz: number, at: number) { if (pitch) ramps.push({ hz, at }); } });
  const node = () => ({ gain: param(false), delayTime: param(false), frequency: param(true), connect: (to: unknown) => to, start: (at: number) => starts.push(at), stop() {} });
  vi.stubGlobal("AudioContext", class { state = "running"; currentTime = 10; destination = {}; createGain = node; createDelay = node; createOscillator = node; createBiquadFilter = () => ({ ...node(), Q: param(false), frequency: param(false) }); });
  return { ramps, starts };
}

test("chờ `after` giây rồi mới kêu, và trượt đúng bằng `glide`", async () => {
  fakeStorage();
  vi.resetModules();
  const { ramps, starts } = fakeAudio();
  const fresh = await import("../../src/client/sounds");
  fresh.play("meow", 0, 1.2);
  expect(Math.min(...starts)).toBeCloseTo(11.21);
  const [up] = fresh.notes("meow", 0);
  expect(ramps[0]).toEqual({ hz: up!.hz, at: expect.closeTo(11.21 + up!.glide) });
});

test("meow là một giọng liền, không phải hai tiếng gõ rời", async () => {
  fakeStorage();
  vi.resetModules();
  const { ramps, starts } = fakeAudio();
  const fresh = await import("../../src/client/sounds");
  fresh.play("meow");
  expect(starts).toHaveLength(1);
  const [up, down] = fresh.notes("meow");
  expect(ramps.map((ramp) => ramp.hz)).toEqual([up!.hz, down!.hz]); // lên tới đỉnh rồi trượt xuống
  expect(down!.hz * down!.bend).toBeCloseTo(up!.hz); // nốt sau bắt đầu đúng chỗ nốt trước vừa tới
});

/** Máy có Web Audio, giải mã được mọi đoạn trừ những đoạn trong `broken`. */
async function withClips(broken: string[] = []) {
  vi.resetModules();
  const { starts } = fakeAudio();
  const played: { clip: string; rate: number; loop: boolean; at: number; stopped: number | null }[] = [];
  const Fake = AudioContext as unknown as { prototype: { createBufferSource?: () => unknown } };
  Fake.prototype.createBufferSource = () => {
    const mine = { clip: "", rate: 1, loop: false, at: 0, stopped: null as number | null };
    const source = { buffer: null as unknown, loop: false, playbackRate: { value: 1 }, onended: null, connect: (to: unknown) => to,
      start(at: number) { played.push(Object.assign(mine, { clip: String(source.buffer), rate: source.playbackRate.value, loop: source.loop, at })); },
      stop(at: number) { mine.stopped = at; } };
    return source;
  };
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData(data: ArrayBuffer) { const name = new TextDecoder().decode(data); return broken.includes(name) ? Promise.reject(new Error("hỏng")) : Promise.resolve(Object.assign(new String(name), { duration: 1 })); } });
  const fresh = await import("../../src/client/sounds");
  await fresh.loadClips(fresh.CLIPS.map((clip) => [clip, new TextEncoder().encode(clip)] as const));
  return { fresh, played, starts };
}

test("Momo có tiếng thật thì dùng tiếng thật, cả lúc chạm lẫn lúc học", async () => {
  fakeStorage();
  const { fresh, played, starts } = await withClips();
  fresh.voice([["purr", 1.1]], { loop: true });
  fresh.play("meow", 0, 1.2);
  fresh.play("meowLong");
  expect(played.map(({ clip }) => clip)).toEqual(["purr", "mew", "long"]);
  expect(played[0]).toMatchObject({ rate: 1.1, loop: true, at: 10 });
  expect(played[1]!.at).toBeCloseTo(11.2);
  expect(starts, "không kêu thêm tiếng tổng hợp").toEqual([]);
});

test("một con mèo một giọng: tiếng mới cắt tiếng cũ, làm im hai lần cũng không sao", async () => {
  fakeStorage();
  const { fresh, played } = await withClips();
  const stop = fresh.voice([["purr"]], { loop: true })!;
  fresh.voice([["call"]]);
  expect(played[0]!.stopped).toBeGreaterThan(10);
  expect(played[1]!.stopped).toBeNull();
  stop(); // hẹn giờ tắt của tiếng gừ cũ tới muộn: không được tắt nhầm tiếng mới
  expect(played[1]!.stopped).toBeNull();
});

test("meow meow: kêu nối nhau, làm im thì im cả chuỗi, thiếu một đoạn thì bỏ qua đoạn đó", async () => {
  fakeStorage();
  const { fresh, played } = await withClips(["mew"]);
  const stop = fresh.voice([["call", 2], ["mew"], ["small"]])!;
  expect(played.map(({ clip, rate }) => [clip, rate])).toEqual([["call", 2], ["small", 1]]);
  expect(played[0]!.at).toBe(10);
  expect(played[1]!.at).toBeCloseTo(10.5 + 0.07); // "call" dài một giây, kêu nhanh gấp đôi, rồi nghỉ một nhịp
  stop();
  expect(played.every(({ stopped }) => stopped !== null)).toBe(true);
  expect(fresh.voice([["mew"]])).toBeNull();
});

test("tắt tiếng thì Momo im hẳn", async () => {
  fakeStorage();
  const { fresh, played } = await withClips();
  fresh.setSound(false);
  expect(fresh.voice([["purr"]], { loop: true })).toBeNull();
  fresh.play("meow");
  expect(played).toEqual([]);
});

test("đoạn nào giải mã hỏng thì chỉ đoạn đó quay về tiếng cũ", async () => {
  fakeStorage();
  const { fresh, played, starts } = await withClips(["mew"]);
  expect(fresh.voice([["mew"]])).toBeNull();
  fresh.play("meow", 0);
  expect(starts).toHaveLength(1);
  fresh.play("meow", 1);
  expect(played.map(({ clip }) => clip)).toEqual(["call"]);
});
