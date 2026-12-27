// Câu hỏi mỗi ngày và ngày yêu trong `Room`. Mối đe dọa: server tráo câu của ngày khác hay người khác; máy người kia gửi ngày yêu lạ.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toBase64Url } from "../../src/crypto/encoding";
import { openBox, sealBox } from "../../src/crypto/message";
import { unlocked } from "../../src/client/lock";
import { ApiError } from "../../src/client/errors";
import { Room } from "../../src/client/room";
import { questionFor } from "../../src/chat/daily";

const key = crypto.getRandomValues(new Uint8Array(32));
let sockets: FakeSocket[] = [];
let rooms: Room[] = [];

class FakeSocket {
  static OPEN = 1;
  readyState = 1;
  sent: any[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: (e: { code: number }) => void;
  constructor() { sockets.push(this); }
  send(data: string) { this.sent.push(data === "ping" ? { t: "ping" } : JSON.parse(data)); }
  close() { this.readyState = 3; }
  reply(message: object) { this.onmessage!({ data: JSON.stringify(message) }); }
  count(t: string) { return this.sent.filter((m) => m.t === t).length; }
}

const settle = async () => { for (let i = 0; i < 60; i++) await new Promise<void>((r) => setImmediate(r)); };
/** Đợi lệnh thứ `n` thật sự ra khỏi máy: chọn câu phải tính cả trăm mã băm, máy bận thì lâu hơn vài nhịp. */
const asked = async (ws: FakeSocket, n = 1) => { while (ws.count("daily") < n) await new Promise<void>((r) => setImmediate(r)); };
const page = (dir: string, messages: object[], more = false, blobs: object[] = []) => ({ t: "page", dir, messages, more, blobs, online: true });

function open(more: Partial<ConstructorParameters<typeof Room>[0]> = {}) {
  const room = new Room({ roomId: "r", key: toBase64Url(key), userId: "an", partnerId: "binh", name: "An", seen: {}, onSeen: () => {}, onClosed: () => {}, ...more });
  rooms.push(room);
  room.start();
  const ws = sockets.at(-1)!;
  ws.onopen!();
  return { room, ws, now: () => room.getSnapshot() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  sockets = [];
  const target = { addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal("document", { ...target, visibilityState: "visible" });
  vi.stubGlobal("window", { ...target, setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal("location", { origin: "https://app.test" });
  vi.stubGlobal("WebSocket", FakeSocket);
  unlocked();
});
// Phòng chưa dừng sẽ tự nối lại khi test sau mở khóa app.
afterEach(() => { for (const room of rooms.splice(0)) room.stop(); vi.useRealTimers(); vi.unstubAllGlobals(); });

async function reconnect() {
  sockets.at(-1)!.onclose!({ code: 1006 });
  await vi.advanceTimersByTimeAsync(3000);
  const ws = sockets.at(-1)!;
  ws.onopen!();
  return ws;
}

const TODAY = new Date().toISOString().slice(0, 10);
const box = (from: string, text: string, { day = TODAY, kind = "daily" as "daily" | "msg", q = "a01" } = {}) => sealBox(key, { room: "r", from, id: day, kind }, { q, text });
const view = (mine: string | null, theirs: string | null, locked = false, day = TODAY) => ({ day, mine, theirs, locked });
const first = (daily: object[], now = Date.now()) => ({ ...page("latest", []), now, daily });
const profile = async (content: object) => ({ from: "binh", kind: "profile", box: await sealBox(key, { room: "r", from: "binh", id: "profile", kind: "profile" }, content) });
const profiles = (ws: FakeSocket) => Promise.all(ws.sent.filter((m) => m.t === "profile").map((m) => openBox(key, { room: "r", from: "an", id: "profile", kind: "profile" }, m.box)));

test("trả lời: server chỉ thấy bản mã và ngày; xong khi server đã giữ", async () => {
  const { room, ws, now } = open();
  ws.reply(first([]));
  await settle();
  const sent = room.answerDaily(TODAY, "  cười duyên ");
  await asked(ws);
  const frame = ws.sent.find((m) => m.t === "daily");
  expect(Object.keys(frame)).toEqual(["t", "day", "box"]);
  expect(await openBox(key, { room: "r", from: "an", id: TODAY, kind: "daily" }, frame.box)).toEqual({ q: await questionFor(key, TODAY), text: "cười duyên" });
  ws.reply({ t: "daily", ...view(null, null, true) }); // người ấy trả lời cùng lúc: chưa phải hồi âm của mình
  await settle();
  ws.reply({ t: "daily", ...view(frame.box, await box("binh", "nói nhiều")) });
  expect(await sent).toMatchObject({ mine: { text: "cười duyên" }, theirs: { text: "nói nhiều" } });
  expect(now().daily!.days[TODAY]).toMatchObject({ locked: false, theirs: { q: "a01", text: "nói nhiều" } });
});

test("mất hồi âm rồi gửi lại chữ khác: hiện câu server đang giữ, không phải câu vừa gõ", async () => {
  const { room, ws, now } = open();
  ws.reply(first([]));
  await settle();
  const sent = room.answerDaily(TODAY, "câu sửa lại");
  await asked(ws);
  ws.reply({ t: "daily", ...view(await box("an", "câu đầu"), null) });
  expect((await sent).mine).toEqual({ q: "a01", text: "câu đầu" });
  expect(now().daily!.days[TODAY]!.mine).toEqual({ q: "a01", text: "câu đầu" });
});

test("gửi hỏng thì báo lỗi, không treo: server từ chối, im lặng, mất mạng", async () => {
  const { room, ws } = open();
  ws.reply(first([]));
  await settle();
  const code = (p: Promise<unknown>) => p.then(() => "xong", (e) => (e as ApiError).code);
  const refused = code(room.answerDaily(TODAY, "x"));
  await asked(ws);
  ws.reply({ t: "daily-error", day: TODAY, code: "closed" });
  expect(await refused).toBe("daily_closed");
  const silent = code(room.answerDaily(TODAY, "x"));
  await asked(ws, 2);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await silent).toBe("daily_offline");
  const cut = code(room.answerDaily(TODAY, "x"));
  await asked(ws, 3);
  ws.onclose!({ code: 1006 });
  expect(await cut).toBe("daily_offline");
  expect(await code(room.answerDaily(TODAY, "x"))).toBe("daily_offline");
  await expect(room.answerDaily(TODAY, " \u200b ")).rejects.toThrow("bad_answer");
});

test("tấn công: server tráo người, tráo ngày, đưa tin nhắn thường hay hộp rác thì không hiện nội dung", async () => {
  const mine = await box("an", "của mình");
  for (const theirs of [mine, await box("binh", "hôm khác", { day: "2026-01-01" }), await box("binh", "tin nhắn", { kind: "msg" }), "AAAAAAAA", await box("binh", "x".repeat(301))]) {
    const { ws, now } = open();
    ws.reply(first([view(mine, theirs)]));
    await settle();
    expect(now().daily!.days[TODAY]).toMatchObject({ mine: { text: "của mình" }, theirs: "broken" });
  }
});

test("tấn công: tên ngày lạ từ server thì bỏ cả khung, không ghi vào đâu và không trả lời thay lệnh khác", async () => {
  const { room, ws, now } = open();
  const theirs = await box("binh", "BIMAT");
  ws.reply(first([view(null, null, true, "__proto__"), view(null, null, true, "constructor"), view(null, null, true, "2026-02-30"), view(null, null, true)]));
  await settle();
  expect(Object.keys(now().daily!.days)).toEqual([TODAY]);
  const done = vi.fn();
  void room.olderDaily(TODAY).then(done, done);
  for (const day of ["old", "__proto__", 5]) ws.reply({ t: "daily", ...view(await box("an", "x"), theirs), day });
  await settle();
  expect(done).not.toHaveBeenCalled(); // "old" là khóa nội bộ của lệnh xem lịch sử
  expect(Object.keys(now().daily!.days)).toEqual([TODAY]);
  expect(Object.getPrototypeOf(now().daily!.days)).toBe(Object.prototype);
});

test("đồng hồ máy chậm một ngày: nhớ độ lệch theo server; server cũ không gửi gì thì tính năng ẩn", async () => {
  const a = open();
  a.ws.reply(first([], Date.now() + 86_400_000));
  await settle();
  expect(Math.round(a.now().daily!.skew / 1000)).toBe(86_400);
  const b = open();
  b.ws.reply(page("latest", []));
  await settle();
  expect(b.now().daily).toBeNull();
});

test("lịch sử được mở khóa trên máy", async () => {
  const { room, ws } = open();
  ws.reply(first([]));
  await settle();
  const old = room.olderDaily(TODAY);
  const day = "2026-01-02";
  ws.reply({ t: "daily-old", days: [view(await box("an", "một", { day }), await box("binh", "hai", { day }), false, day)] });
  expect(await old).toEqual([{ day, mine: { q: "a01", text: "một" }, theirs: { q: "a01", text: "hai" }, locked: false }]);
});

test("ngày yêu: đi trong bản mã của tên, hộp dài như cũ, lưu vào máy", async () => {
  const saved: object[] = [];
  const { room, ws, now } = open({ onLove: (love) => saved.push(love) });
  await settle();
  room.setLove("2024-05-01");
  await settle();
  const [before, after] = await profiles(ws);
  expect(before).toEqual({ name: "An" });
  expect(after).toEqual({ name: "An", love: now().love });
  expect(saved).toEqual([{ day: "2024-05-01", t: expect.any(Number) }]);
  expect(new Set(ws.sent.filter((m) => m.t === "profile").map((m) => m.box.length)).size).toBe(1);
});

test("ngày yêu của người ấy: mới hơn thì theo, cũ hơn hay vô lý thì bỏ mà vẫn nhận tên; nối lại thì gửi bản mới nhất", async () => {
  const mine = { day: "2024-05-01", t: Date.now() - 1_000 };
  const { ws, now } = open({ love: mine });
  for (const [name, love, want] of [["B1", { day: "2020-01-01", t: 5 }, mine.day], ["B2", { day: "2020-01-01", t: Date.UTC(2100, 0) }, mine.day], ["B3", { day: "2026-02-30", t: Date.now() }, mine.day], ["B4", { day: "2023-03-03", t: Date.now() }, "2023-03-03"], ["B5", undefined, "2023-03-03"]] as const) {
    ws.reply({ t: "profile", ...(await profile({ name, love })) });
    await settle();
    expect([now().partnerName, now().love!.day]).toEqual([name, want]);
  }
  const again = await reconnect();
  await settle();
  expect(await profiles(again)).toMatchObject([{ love: { day: "2023-03-03" } }]);
});
