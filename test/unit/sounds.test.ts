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
  const param = (pitch: boolean) => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {},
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
