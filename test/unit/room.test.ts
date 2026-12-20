import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toBase64Url } from "../../src/crypto/encoding";
import { openBox, sealBox } from "../../src/crypto/message";
import { lockNow, unlocked } from "../../src/client/lock";
import { Room } from "../../src/client/room";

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
const wire = async (seq: number, from = "binh", id = `id-${from}-${seq}`, n = seq) =>
  ({ seq, id, from, at: seq, box: await sealBox(key, { room: "r", from, id, kind: "msg" }, { n, text: `tin ${seq}` }) });
const wires = (from: number, to: number) => Promise.all(Array.from({ length: to - from + 1 }, (_, i) => wire(from + i)));
const page = (dir: string, messages: object[], more = false, blobs: object[] = []) => ({ t: "page", dir, messages, more, blobs, online: true });

function open(more: { run?: { from: string; to: string }; since?: string } = {}) {
  const room = new Room({ roomId: "r", key: toBase64Url(key), userId: "an", partnerId: "binh", name: "An", seen: {}, onSeen: () => {}, onClosed: () => {}, ...(more.since && { since: more.since }) });
  if (more.run) room.setRun(more.run);
  rooms.push(room);
  room.start();
  const ws = sockets.at(-1)!;
  ws.onopen!();
  return { room, ws };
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

test("người kia tắt vị trí lúc mình vắng mặt: nối lại là mất khoảng cách", async () => {
  const { room, ws } = open();
  const box = await sealBox(key, { room: "r", from: "binh", id: "loc", kind: "loc" }, { t: 1, lat: 1, lon: 2, acc: 3 });
  ws.reply(page("latest", [], false, [{ from: "binh", kind: "loc", box }]));
  await settle();
  expect(room.getSnapshot().partnerLocation).not.toBeNull();
  (await reconnect()).reply(page("after", []));
  await settle();
  expect(room.getSnapshot().partnerLocation).toBeNull();
});

test("lỡ hơn 50 tin, lại có tin mới chen giữa: không mất tin, không báo động giả", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", await wires(1, 2)));
  await settle();
  const next = await reconnect();
  next.reply({ t: "msg", m: await wire(81) });
  next.reply(page("after", await wires(3, 52), true));
  await settle();
  expect(next.sent.filter((m) => m.t === "sync").at(-1)).toEqual({ t: "sync", after: 52 });
  next.reply(page("after", await wires(53, 81)));
  await settle();
  expect(room.getSnapshot().messages).toHaveLength(81);
  expect(room.getSnapshot().tampered).toBe(false);
});

test("mất hồi âm của tin đầu: tin sau vẫn được gửi ngay sau khi nối lại", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await room.sendText("một");
  await room.sendText("hai");
  await settle();
  const first = ws.sent.find((m) => m.t === "msg");
  const next = await reconnect();
  next.reply(page("after", [{ seq: 1, id: first.id, from: "an", at: 1, box: first.box }]));
  await settle();
  expect(next.sent.filter((m) => m.t === "msg").at(-1).id).not.toBe(first.id);
});

test("mạng chết âm thầm: không thấy hồi âm thì tự nối lại", async () => {
  const { ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(ws.count("ping")).toBeGreaterThan(0);
  expect(sockets.length).toBeGreaterThan(1);
});

test("máy mới khôi phục: chưa biết số thứ tự của mình thì chưa cho gửi", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", await wires(51, 100), true));
  await settle();
  expect(room.getSnapshot().ready).toBe(false);
  expect(ws.sent.at(-1)).toEqual({ t: "sync", before: 51 });
  ws.reply(page("before", [await wire(50, "an", "cu", 7)], true));
  await settle();
  expect(room.getSnapshot().ready).toBe(true);
});

test("bị chặn vì gửi nhanh lúc mới vào: tự xin lại tin nhắn", async () => {
  const { ws } = open();
  ws.reply({ t: "error", code: "slow_down" });
  await settle();
  await vi.advanceTimersByTimeAsync(6000);
  expect(ws.count("sync")).toBe(2);
});

test("nhận tin mới lúc app đang hiện thì xác nhận, lúc ẩn thì không", async () => {
  const { ws } = open();
  ws.reply(page("latest", []));
  ws.reply({ t: "msg", m: await wire(1) });
  await settle();
  expect(ws.sent.filter((m) => m.t === "got")).toEqual([{ t: "got", seq: 1 }]);
  (document as any).visibilityState = "hidden";
  ws.reply({ t: "msg", m: await wire(2) });
  await settle();
  expect(ws.count("got")).toBe(1);
});

test("lời nhớ gửi đi được mã hóa, và nhận về thì nhận ra", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await room.sendText("Anh nhớ em quá 💗", { miss: "em" });
  await settle();
  expect(JSON.stringify(ws.sent.filter((m) => m.t === "msg"))).not.toContain("miss");
  const box = await sealBox(key, { room: "r", from: "binh", id: "id-miss-1", kind: "msg" }, { n: 1, text: "Em nhớ anh quá 💗", miss: "anh" });
  ws.reply({ t: "msg", m: { seq: 1, id: "id-miss-1", from: "binh", at: 1, box } });
  await settle();
  expect(room.getSnapshot().messages.map((m) => [m.from, m.miss])).toEqual(expect.arrayContaining([["an", true], ["binh", true]]));
});

test("gửi vị trí: mất mạng thì báo là chưa gửi", async () => {
  const { room, ws } = open();
  const here = { lat: 1, lon: 2, acc: 3, t: 4 };
  expect(await room.sendLocation(here)).toBe(true);
  ws.readyState = 3;
  expect(await room.sendLocation(here)).toBe(false);
});

test("app đang khóa: không nối, để server gửi thông báo; mở khóa thì nối", () => {
  lockNow();
  const room = new Room({ roomId: "r", key: toBase64Url(key), userId: "an", partnerId: "binh", name: "An", seen: {}, onSeen: () => {}, onClosed: () => {} });
  room.start();
  expect(sockets).toHaveLength(0);
  unlocked();
  expect(sockets).toHaveLength(1);
  room.stop();
});

test("khóa giữa chừng: ngắt kết nối và không báo đã nhận tin", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  lockNow();
  expect(ws.readyState).toBe(3);
  ws.reply({ t: "msg", m: await wire(1) });
  await settle();
  expect(ws.count("got")).toBe(0);
  room.stop();
});

const mine = async (id: string, n: number, text: string) => ({ id, box: await sealBox(key, { room: "r", from: "an", id, kind: "msg" }, { n, text }) });
function reopen(outbox: { id: string; box: string }[]) {
  const saved: { id: string; box: string }[][] = [];
  const room = new Room({ roomId: "r", key: toBase64Url(key), userId: "an", partnerId: "binh", name: "An", seen: {}, onSeen: () => {}, onClosed: () => {}, outbox, onOutbox: (list) => saved.push(list) });
  room.start();
  const ws = sockets.at(-1)!;
  ws.onopen!();
  return { room, ws, saved };
}

test("tin chưa gửi được cất lại, gửi xong mới bỏ", async () => {
  const { room, ws, saved } = reopen([]);
  ws.reply(page("latest", []));
  await settle();
  await room.sendText("đừng mất nhé");
  const { id, box } = ws.sent.find((m) => m.t === "msg");
  expect(saved.at(-1)).toEqual([{ id, box }]);
  ws.reply({ t: "ack", id, seq: 1, at: 1 });
  await settle();
  expect(saved.at(-1)).toEqual([]);
});

test("app bị tắt giữa chừng: mở lại thì tự gửi tin còn kẹt, đúng thứ tự", async () => {
  const { room, ws } = reopen([await mine("id-ket-1", 1, "một"), await mine("id-ket-2", 2, "hai")]);
  expect(ws.count("msg")).toBe(0); // chưa biết server có gì thì chưa gửi
  ws.reply(page("latest", []));
  await settle();
  expect(new Set(ws.sent.filter((m) => m.t === "msg").map((m) => m.id))).toEqual(new Set(["id-ket-1"])); // tin hai chờ tin một
  ws.reply({ t: "ack", id: "id-ket-1", seq: 1, at: 1 });
  await settle();
  expect(ws.sent.filter((m) => m.t === "msg").at(-1).id).toBe("id-ket-2");
  expect(room.getSnapshot().messages.map((m) => [m.text, m.n])).toEqual([["một", 1], ["hai", 2]]);
});

test("server đã nhận tin kẹt từ trước: không gửi lần hai", async () => {
  const { ws, saved } = reopen([await mine("id-an-1", 1, "một")]);
  ws.reply(page("latest", [await wire(1, "an", "id-an-1", 1)]));
  await settle();
  expect(ws.count("msg")).toBe(0);
  expect(saved.at(-1)).toEqual([]);
});

test("máy khác đã dùng mất số thứ tự: đánh số lại, không báo động giả", async () => {
  const { room, ws } = reopen([await mine("id-ket-1", 1, "một")]);
  ws.reply(page("latest", [await wire(1, "an", "id-may-khac", 1)]));
  await settle();
  const sent = ws.sent.find((m) => m.t === "msg");
  expect(sent.id).not.toBe("id-ket-1"); // id cũ mà server từng nhận thì số mới sẽ bị lệch
  ws.reply({ t: "ack", id: sent.id, seq: 2, at: 2 });
  await settle();
  expect(room.getSnapshot().messages.map((m) => m.n)).toEqual([1, 2]);
  expect(room.getSnapshot().tampered).toBe(false);
});

// Chuỗi học chung
const D = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
const streak = async (from: string, content: object, kind: "streak" | "loc" = "streak") =>
  ({ from, kind: "streak", box: await sealBox(key, { room: "r", from, id: kind, kind }, content) });
const sentRuns = (ws: FakeSocket) => Promise.all(ws.sent.filter((m) => m.t === "streak").map((m) =>
  openBox(key, { room: "r", from: "an", id: "streak", kind: "streak" }, m.box) as Promise<any>));
const noon = () => vi.setSystemTime(new Date(2026, 11, 11, 12));

test("chuỗi học: nhận của người kia, gửi của mình sau khi tải trang đầu", async () => {
  noon();
  const { room, ws } = open({ run: { from: D(9), to: D(11) } });
  await settle();
  expect(ws.count("streak")).toBe(0);
  ws.reply(page("latest", [], false, [await streak("binh", { t: 1, from: D(1), to: D(11) })]));
  await settle();
  expect(room.getSnapshot().partnerRun).toEqual({ from: D(1), to: D(11) });
  expect(await sentRuns(ws)).toEqual([{ t: Date.now(), from: D(9), to: D(11) }]);
});

test("chuỗi học: vừa học xong là gửi; chưa học gì thì không gửi", async () => {
  noon();
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  expect(ws.count("streak")).toBe(0);
  room.setRun({ from: D(11), to: D(11) });
  await settle();
  room.setRun({ from: D(11), to: D(11) }); // không đổi thì không gửi lại
  await settle();
  expect(await sentRuns(ws)).toMatchObject([{ from: D(11), to: D(11) }]);
});

test("tấn công: máy mới chưa có tiến độ không xóa chuỗi đang có", async () => {
  noon();
  const { room, ws } = open();
  ws.reply(page("latest", [], false, [await streak("an", { t: 1, from: D(1), to: D(10) })]));
  await settle();
  expect(ws.count("streak")).toBe(0);
  expect(room.getSnapshot().myRun).toEqual({ from: D(1), to: D(10) });
  room.setRun({ from: D(11), to: D(11) });
  await settle();
  expect(await sentRuns(ws)).toMatchObject([{ from: D(1), to: D(11) }]);
  expect(room.getSnapshot().myRun).toEqual({ from: D(1), to: D(11) });
});

test("tấn công: server tráo người gửi, tráo loại, sửa bản mã, gửi ngày vô lý", async () => {
  noon();
  const { room, ws } = open({ run: { from: D(11), to: D(11) } });
  const good = { t: 1, from: D(1), to: D(11) };
  const mine = await streak("an", good), loc = await streak("binh", good, "loc"), theirs = await streak("binh", good);
  ws.reply(page("latest", [], false, [
    { ...mine, from: "binh" }, loc, { ...theirs, box: theirs.box.slice(0, -4) + "AAAA" }, { ...theirs, from: "la" },
    await streak("binh", { t: 1, from: D(1), to: "2099-01-01" }), await streak("binh", { t: "x", from: D(1), to: D(11) }),
  ]));
  await settle();
  expect(room.getSnapshot().partnerRun).toBeNull();
  expect(room.getSnapshot().myRun).toEqual({ from: D(11), to: D(11) });
});

test("tấn công: server phát lại chuỗi cũ của người kia", async () => {
  noon();
  const { room, ws } = open();
  ws.reply(page("latest", [], false, [await streak("binh", { t: 20, from: D(1), to: D(11) })]));
  ws.reply({ t: "streak", from: "binh", box: (await streak("binh", { t: 10, from: D(1), to: D(5) })).box });
  await settle();
  expect(room.getSnapshot().partnerRun).toEqual({ from: D(1), to: D(11) });
  ws.reply({ t: "streak", from: "binh", box: (await streak("binh", { t: 30, from: D(1), to: D(12) })).box });
  await settle();
  expect(room.getSnapshot().partnerRun).toEqual({ from: D(1), to: D(12) });
});

test("người mới ghép không thấy mình đã học từ trước khi quen", async () => {
  noon();
  const { room, ws } = open({ run: { from: D(1), to: D(11) }, since: D(8) });
  ws.reply(page("latest", []));
  await settle();
  expect(await sentRuns(ws)).toMatchObject([{ from: D(8), to: D(11) }]);
  expect(room.getSnapshot().myRun).toEqual({ from: D(8), to: D(11) });
});

// Kiểm tra sâu 2026-W51: mạng chập chờn, hồi âm mất nhiều lần liền.
test("mạng chập chờn: nối lại nhiều lần thì tin đang gửi vẫn giữ đúng một id, server không tạo tin đôi", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await room.sendText("đến chưa?");
  await settle();
  const ids = new Set(ws.sent.filter((m) => m.t === "msg").map((m) => m.id));
  for (let i = 0; i < 3; i++) {
    const next = await reconnect();
    next.reply(page("after", []));
    await settle();
    for (const m of next.sent.filter((m) => m.t === "msg")) ids.add(m.id);
  }
  expect(ids.size).toBe(1);
  expect(room.getSnapshot().messages.map((m) => m.text)).toEqual(["đến chưa?"]);
});
