// Mối đe dọa: micro còn mở khi người dùng tưởng đã tắt. Mỗi test dưới đây là một đường ra, và đường nào cũng phải tắt micro.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MAX_VOICE_BYTES, MAX_VOICE_S } from "../../src/chat/media";
import { Recorder, canRecord } from "../../src/client/recorder";

let tracks: { stop: ReturnType<typeof vi.fn> }[] = [];
let recorders: FakeRecorder[] = [];
let asked: { allow: () => void; deny: (name: string) => void }[] = [];
let size = 100;

class FakeRecorder {
  static isTypeSupported = (type: string) => type === "audio/mp4;codecs=mp4a.40.2";
  state = "inactive";
  audioBitsPerSecond = 32_000;
  ondataavailable?: (e: { data: Blob }) => void;
  onstop?: () => void;
  constructor(readonly stream: unknown, readonly options: { mimeType: string }) { recorders.push(this); }
  start() { this.state = "recording"; }
  stop() {
    if (this.state === "inactive") throw new DOMException("", "InvalidStateError");
    this.state = "inactive";
    setTimeout(() => { this.ondataavailable?.({ data: new Blob([new Uint8Array(size)]) }); this.onstop?.(); });
  }
}

const off = () => tracks.every((t) => t.stop.mock.calls.length > 0);
const settle = () => vi.advanceTimersByTimeAsync(5);

beforeEach(() => {
  vi.useFakeTimers();
  [tracks, recorders, asked, size] = [[], [], [], 100];
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => new Promise((resolve, reject) => asked.push({
    allow: () => { const track = { stop: vi.fn() }; tracks.push(track); resolve({ getTracks: () => [track] }); },
    deny: (name) => reject(new DOMException("", name)),
  })) } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function recording() {
  const rec = new Recorder();
  void rec.start();
  asked[0]!.allow();
  await settle();
  expect(rec.getSnapshot().at).toBe("on");
  expect(off()).toBe(false);
  return rec;
}

test("ghi rồi dừng: có bản ghi, độ dài tròn giây, micro tắt ngay lúc bấm dừng", async () => {
  const rec = await recording();
  await vi.advanceTimersByTimeAsync(3_100);
  rec.stop();
  expect(off()).toBe(true); // không chờ onstop
  await settle();
  const now = rec.getSnapshot();
  expect(now.at === "done" && [now.clip.s, now.clip.bytes.length]).toEqual([3, 100]);
});

test("tấn công: bấm bỏ lúc iPhone còn đang hỏi quyền, rồi quyền mới tới: micro tắt ngay, không ghi", async () => {
  const rec = new Recorder();
  void rec.start();
  rec.drop();
  asked[0]!.allow();
  await settle();
  expect(tracks).toHaveLength(1);
  expect(off()).toBe(true);
  expect(recorders).toHaveLength(0);
  expect(rec.getSnapshot()).toEqual({ at: "idle" });
});

test("tấn công: rời chat lúc đang hỏi quyền (stop) cũng như bỏ", async () => {
  const rec = new Recorder();
  void rec.start();
  rec.stop();
  asked[0]!.allow();
  await settle();
  expect(off()).toBe(true);
  expect(rec.getSnapshot()).toEqual({ at: "idle" });
});

test("bỏ lúc đang ghi: micro tắt, bản ghi về muộn không hiện lại", async () => {
  const rec = await recording();
  rec.drop();
  expect(off()).toBe(true);
  await settle();
  expect(rec.getSnapshot()).toEqual({ at: "idle" });
});

test("bấm hai lần chỉ mở micro một lần; bỏ rồi ghi lại thì lượt cũ không đụng lượt mới", async () => {
  const rec = new Recorder();
  void rec.start();
  void rec.start();
  expect(asked).toHaveLength(1);
  rec.drop();
  void rec.start();
  asked[1]!.allow();
  await settle();
  asked[0]!.allow(); // quyền của lượt đã bỏ tới sau cùng
  await settle();
  expect(rec.getSnapshot().at).toBe("on");
  expect(recorders).toHaveLength(1);
  expect(tracks.map((t) => t.stop.mock.calls.length > 0)).toEqual([false, true]);
});

test("quên dừng: tự dừng ở giây 120; máy ghi nặng hơn thì dừng sớm hơn để vừa trần", async () => {
  const rec = await recording();
  await vi.advanceTimersByTimeAsync(MAX_VOICE_S * 1000 + 10);
  expect(off()).toBe(true);
  const now = rec.getSnapshot();
  expect(now.at === "done" && now.clip.s).toBe(MAX_VOICE_S);

  vi.stubGlobal("MediaRecorder", class extends FakeRecorder { override audioBitsPerSecond = 128_000; });
  rec.drop();
  void rec.start();
  asked[1]!.allow();
  await settle();
  const on = rec.getSnapshot();
  expect(on.at === "on" && (on.max * 128_000) / 8 < MAX_VOICE_BYTES && on.max > 30).toBe(true);
});

test("cuộc gọi tới cắt micro: máy tự dừng ghi thì vẫn giữ phần đã nói", async () => {
  const rec = await recording();
  await vi.advanceTimersByTimeAsync(2_000);
  recorders[0]!.stop();
  await settle();
  expect(rec.getSnapshot().at).toBe("done");
  expect(off()).toBe(true);
});

test.each([[0], [MAX_VOICE_BYTES + 1]])("bản ghi %i byte: báo lỗi, không cho gửi", async (bytes) => {
  const rec = await recording();
  size = bytes;
  rec.stop();
  await settle();
  const now = rec.getSnapshot();
  expect(now.at === "idle" && now.error).toBeTruthy();
});

test("bị từ chối quyền thì nói rõ; máy không khởi động được bộ ghi thì micro vẫn tắt", async () => {
  const rec = new Recorder();
  void rec.start();
  asked[0]!.deny("NotAllowedError");
  await settle();
  const denied = rec.getSnapshot();
  expect(denied.at === "idle" && denied.error).toContain("micro");

  vi.stubGlobal("MediaRecorder", class extends FakeRecorder { override start() { throw new DOMException("", "NotSupportedError"); } });
  void rec.start();
  asked[1]!.allow();
  await settle();
  expect(off()).toBe(true);
  expect(rec.getSnapshot().at).toBe("idle");
});

test("không có AAC (Firefox) hay không có micro thì không mời ghi", () => {
  expect(canRecord()).toBe(true);
  vi.stubGlobal("MediaRecorder", class { static isTypeSupported = () => false; });
  expect(canRecord()).toBe(false);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("navigator", {});
  expect(canRecord()).toBe(false);
});
