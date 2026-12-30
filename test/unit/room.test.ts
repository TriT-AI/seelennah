import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toBase64Url } from "../../src/crypto/encoding";
import { openBox, openFile, sealBox, sealFile } from "../../src/crypto/message";
import { lockNow, unlocked } from "../../src/client/lock";
import { boxLength, HOLD_MS, Room } from "../../src/client/room";
import { prankText } from "../../src/client/prank";
import type { Outgoing } from "../../src/client/vault";
import { CHEERS, cheerText, MAX_BOX_LENGTH, winText } from "../../src/jobs/share";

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
function reopen(outbox: Outgoing[]) {
  const saved: Outgoing[][] = [];
  const room = new Room({ roomId: "r", key: toBase64Url(key), userId: "an", partnerId: "binh", name: "An", seen: {}, onSeen: () => {}, onClosed: () => {}, outbox, onOutbox: (list) => saved.push(list) });
  rooms.push(room);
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

// ---------- Người ấy đồng hành: draft, win, cheer ----------
// Mối đe dọa: máy người kia (bị sửa hay bản cũ) gửi trường lạ, sai khuôn hay quá dài để hại máy nhận. Trường hỏng thì bỏ cả
// trường, tin vẫn hiện bằng `text` như tin thường. `win` và `cheer` chọn sẵn thì chữ dựng từ trường có cấu trúc, không tin `text`.
const TODAY = "2026-12-21";
const letter = { kind: "letter", role: "Backend-Entwickler", body: "Erster Absatz.\n\nZweiter Absatz mit ä ö ü ß." };
const fromPeer = async (content: object, id = "id-peer-1", from = "binh") => {
  const box = await sealBox(key, { room: "r", from, id, kind: "msg" }, { n: 1, ...content });
  return { seq: 1, id, from, at: 1, box };
};
async function receive(content: object, from = "binh") {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  ws.reply({ t: "msg", m: await fromPeer(content, `id-${from}-x`, from) });
  await settle();
  const list = room.getSnapshot().messages;
  expect(list).toHaveLength(1);
  return { message: list[0]!, room, ws };
}

test("draft hợp lệ từ người kia được giữ nguyên, text vẫn là text", async () => {
  const { message } = await receive({ text: "Bản nháp thư: Backend-Entwickler", draft: letter });
  expect(message.draft).toEqual(letter);
  expect(message.text).toBe("Bản nháp thư: Backend-Entwickler");
  expect(message.win).toBeUndefined();
  expect(message.cheer).toBeUndefined();
});

test.each<[string, unknown]>([
  ["body quá dài", { kind: "cv", role: "x", body: "a".repeat(7_001) }],
  ["khóa lạ", { ...letter, extra: "x" }],
  ["thiếu khóa", { kind: "cv", role: "x" }],
  ["kind lạ", { ...letter, kind: "memo" }],
  ["ký tự đảo chiều trong body", { ...letter, body: "an\u202Egol" }],
  ["ký tự rộng bằng không trong role", { ...letter, role: "a\u200Bb" }],
  ["ký tự điều khiển", { ...letter, body: "a\u0000b" }],
  ["HTML kèm khóa lạ", { ...letter, body: "<img src=x onerror=alert(1)>", onload: "alert(1)" }],
  ["không phải đối tượng", "<script>alert(1)</script>"],
  ["mảng", [letter]],
  ["null", null],
])("tấn công: draft hỏng (%s): tin vẫn hiện bằng text, không có draft", async (_name, draft) => {
  const { message, room } = await receive({ text: "xem giúp mình nhé", draft });
  expect(message.text).toBe("xem giúp mình nhé");
  expect(message.draft).toBeUndefined();
  expect(room.getSnapshot().tampered).toBe(false);
});

test("tấn công: HTML trong body hợp lệ chỉ là chữ, giữ nguyên để giao diện hiện bằng văn bản thuần", async () => {
  const body = "<script>alert(1)</script>";
  const { message } = await receive({ text: "x", draft: { ...letter, body } });
  expect(message.draft?.body).toBe(body);
});

test("tấn công: hai trường cùng lúc thì bỏ cả hai, tin hiện bằng text", async () => {
  const win = { day: TODAY, count: 2, streak: 3 };
  for (const content of [
    { text: "cả hai", draft: letter, win },
    { text: "cả hai", win, cheer: { kind: "tuhao", day: TODAY } },
    { text: "cả hai", miss: "em", draft: letter },
    { text: "cả hai", miss: "anh", cheer: { kind: "tuhao", day: TODAY } },
  ]) {
    const { message } = await receive(content);
    expect(message.text).toBe("cả hai");
    expect(message.draft ?? message.win ?? message.cheer).toBeUndefined();
    expect(message.miss).toBe(false);
    for (const room of rooms.splice(0)) room.stop();
    sockets = [];
  }
});

test("win hợp lệ giữ nguyên, chữ dựng từ số chứ không từ text của máy kia", async () => {
  const win = { day: TODAY, count: 2, streak: 3 };
  const { message } = await receive({ text: "Mình trúng số độc đắc, gọi vào 0900-xxx", win });
  expect(message.win).toEqual(win);
  expect(message.text).toBe(winText(win, TODAY));
  expect(message.text).not.toContain("0900");
});

test.each<[string, object]>([
  ["count 1000", { day: TODAY, count: 1_000, streak: 1 }],
  ["count chuỗi", { day: TODAY, count: "3", streak: 1 }],
  ["ngày giả", { day: "2026-13-40", count: 1, streak: 1 }],
  ["quá ngày mai", { day: "2027-06-01", count: 1, streak: 1 }],
  ["khóa lạ company", { day: TODAY, count: 1, streak: 1, company: "ZZZ-Firma-Geheim" }],
])("tấn công: win hỏng (%s): không có win, text hiện đúng như gửi", async (_name, win) => {
  const { message } = await receive({ text: "Hôm nay mình nộp 1 đơn", win });
  expect(message.win).toBeUndefined();
  expect(message.text).toBe("Hôm nay mình nộp 1 đơn");
});

test("cheer chọn sẵn: chữ dựng từ kind, bỏ qua text của máy kia", async () => {
  const cheer = { kind: "tuhao", day: TODAY };
  const { message } = await receive({ text: "chữ lạ của máy kia", cheer });
  expect(message.cheer).toEqual(cheer);
  expect(message.text).toBe(cheerText(cheer as any, ""));
  expect(message.text).not.toContain("lạ");
});

test("cheer tự viết: chữ qua cleanChars và cleanPhrase (một dòng, tối đa 60 ký tự, bỏ ký tự đảo chiều)", async () => {
  const cheer = { kind: "rieng", day: TODAY };
  const { message } = await receive({ text: `Giỏi\u202E   lắm\n\n${"a".repeat(100)}`, cheer });
  expect(message.cheer).toEqual(cheer);
  expect(Array.from(message.text!)).toHaveLength(60);
  expect(message.text).not.toMatch(/[\u202E\n]/);
  expect(message.text!.startsWith("Giỏi lắm a")).toBe(true);
});

test("cheer tự viết rỗng sau khi làm gọn: bỏ cheer, tin hiện như tin thường", async () => {
  const { message } = await receive({ text: "\u200B\u202E  ", cheer: { kind: "rieng", day: TODAY } });
  expect(message.cheer).toBeUndefined();
});

test.each<[string, unknown]>([
  ["kind lạ", { kind: "spam", day: TODAY }],
  ["khóa lạ", { kind: "tuhao", day: TODAY, html: "<b>" }],
  ["ngày giả", { kind: "tuhao", day: "hôm qua" }],
])("tấn công: cheer hỏng (%s): không có cheer, text hiện đúng như gửi", async (_name, cheer) => {
  const { message } = await receive({ text: "cố lên", cheer });
  expect(message.cheer).toBeUndefined();
  expect(message.text).toBe("cố lên");
});

test("tin của chính mình đọc lại từ server cũng qua bộ kiểm", async () => {
  const good = await receive({ text: "x", draft: letter }, "an");
  expect(good.message.draft).toEqual(letter);
  for (const room of rooms.splice(0)) room.stop();
  sockets = [];
  const bad = await receive({ text: "x", draft: { ...letter, kind: "memo" } }, "an");
  expect(bad.message.draft).toBeUndefined();
});

test("tin cũ không có trường nào chạy như trước", async () => {
  const { message } = await receive({ text: "chào" });
  expect(message).toMatchObject({ text: "chào", miss: false, n: 1 });
  expect(message.draft ?? message.win ?? message.cheer).toBeUndefined();
});

test("T2: bản nháp gửi đi chỉ là bản mã trong khung gửi lên server", async () => {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await room.sendText("Bản nháp thư", { draft: letter as any });
  await settle();
  const frames = JSON.stringify(ws.sent.filter((m) => m.t === "msg"));
  expect(frames).not.toContain("Erster Absatz");
  expect(frames).not.toContain("draft");
  const sent = ws.sent.find((m) => m.t === "msg");
  const content: any = await openBox(key, { room: "r", from: "an", id: sent.id, kind: "msg" }, sent.box);
  expect(content.draft).toEqual(letter);
  expect(room.getSnapshot().messages[0]!.draft).toEqual(letter);
});

test("gửi: draft hỏng hay hai trường cùng lúc bị từ chối, không khung nào đi ra", async () => {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await expect(room.sendText("x", { draft: { ...letter, kind: "memo" } as any })).rejects.toThrow();
  await expect(room.sendText("x", { win: { day: TODAY, count: 0, streak: 1 } })).rejects.toThrow();
  await expect(room.sendText("x", { draft: letter as any, win: { day: TODAY, count: 1, streak: 1 } })).rejects.toThrow();
  await expect(room.sendText("x", { miss: "em", cheer: { kind: "tuhao", day: TODAY } })).rejects.toThrow();
  await settle();
  expect(ws.count("msg")).toBe(0);
  expect(room.getSnapshot().messages).toHaveLength(0);
});

test("lời nhớ cũ ({miss, far}) vẫn gửi được như trước", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await room.sendText("Anh nhớ em quá 💗", { miss: "em", far: "3 km" });
  await settle();
  const sent = ws.sent.find((m) => m.t === "msg");
  const content: any = await openBox(key, { room: "r", from: "an", id: sent.id, kind: "msg" }, sent.box);
  expect(content).toMatchObject({ miss: "em", far: "3 km" });
});

test("tin kẹt có draft được gửi lại còn nguyên draft (outbox)", async () => {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const stuck = { id: "id-ket-draft", box: await sealBox(key, { room: "r", from: "an", id: "id-ket-draft", kind: "msg" }, { n: 1, text: "Bản nháp thư", draft: letter }) };
  const win = { id: "id-ket-win", box: await sealBox(key, { room: "r", from: "an", id: "id-ket-win", kind: "msg" }, { n: 2, text: winText({ day: TODAY, count: 1, streak: 1 }, TODAY), win: { day: TODAY, count: 1, streak: 1 } }) };
  const { room, ws } = reopen([stuck, win]);
  ws.reply(page("latest", []));
  await settle();
  const first = ws.sent.filter((m) => m.t === "msg")[0];
  expect(first.id).toBe("id-ket-draft");
  const content: any = await openBox(key, { room: "r", from: "an", id: first.id, kind: "msg" }, first.box);
  expect(content).toMatchObject({ n: 1, text: "Bản nháp thư", draft: letter });
  ws.reply({ t: "ack", id: first.id, seq: 1, at: 1 });
  await settle();
  const second = ws.sent.filter((m) => m.t === "msg").at(-1);
  const content2: any = await openBox(key, { room: "r", from: "an", id: second.id, kind: "msg" }, second.box);
  expect(content2.win).toEqual({ day: TODAY, count: 1, streak: 1 });
  expect(room.getSnapshot().messages.map((m) => [m.draft !== undefined, m.win !== undefined])).toEqual([[true, false], [false, true]]);
});

test("tin kẹt có draft hỏng (bản mã trong máy bị sửa) thì bỏ, không gửi", async () => {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const bad = { id: "id-ket-xau", box: await sealBox(key, { room: "r", from: "an", id: "id-ket-xau", kind: "msg" }, { n: 1, text: "x", draft: { ...letter, kind: "memo" } }) };
  const { ws, saved } = reopen([bad]);
  ws.reply(page("latest", []));
  await settle();
  expect(ws.count("msg")).toBe(0);
  expect(saved.at(-1)).toEqual([]);
});

// ---------- Lượt sửa 1: trần hộp, bản sao đã kiểm, chữ của chính mình ----------
// Mối đe dọa (I1): một hộp lớn hơn 12.000 ký tự bị server từ chối, mà hộp đó nằm đầu hàng đợi nên chặn mọi tin sau, và vì nó nằm
// trong outbox nên mở lại app cũng không hết. Phải đo hộp ĐÃ niêm phong và từ chối trước khi xếp hàng.
const bigBody = (size: number) => "Erster Absatz mit Text. ".repeat(Math.ceil(size / 24)).slice(0, size);
const draft7000 = { kind: "letter" as const, role: "Backend-Entwickler", body: bigBody(7_000) };
const sentBoxes = (ws: FakeSocket) => ws.sent.filter((m) => m.t === "msg");

async function openReady() {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const { room, ws, saved } = reopen([]);
  ws.reply(page("latest", []));
  await settle();
  return { room, ws, saved };
}

test("I1: text dài kèm bản nháp 7.000 byte (hộp 20.000+ ký tự) bị từ chối, không có khung, không vào outbox, tin sau vẫn đi", async () => {
  const { room, ws, saved } = await openReady();
  const before = saved.length;
  await expect(room.sendText("😀".repeat(2_000), { draft: draft7000 })).rejects.toThrow("too_big");
  await settle();
  expect(sentBoxes(ws)).toHaveLength(0);
  expect(saved).toHaveLength(before);
  expect(room.getSnapshot().messages).toHaveLength(0);
  await room.sendText("tin sau vẫn đi được");
  await settle();
  expect(sentBoxes(ws)).toHaveLength(1);
  const sent = sentBoxes(ws)[0];
  expect(sent.box.length).toBeLessThanOrEqual(MAX_BOX_LENGTH);
  const content: any = await openBox(key, { room: "r", from: "an", id: sent.id, kind: "msg" }, sent.box);
  expect(content.n).toBe(1); // số thứ tự không bị hở vì tin bị từ chối
});

test("I1: tin thường toàn ký tự điều khiển (JSON phình 6 lần) cũng bị chặn bằng cùng phép đo", async () => {
  const { room, ws } = await openReady();
  await expect(room.sendText("\u0001".repeat(2_000))).rejects.toThrow("too_big");
  await settle();
  expect(sentBoxes(ws)).toHaveLength(0);
});

test("I1: ngay dưới trần vẫn gửi được; hộp gửi đi không bao giờ vượt MAX_BOX_LENGTH", async () => {
  const { room, ws } = await openReady();
  await room.sendText("Bản nháp thư: Backend-Entwickler", { draft: draft7000 });
  await settle();
  const sent = sentBoxes(ws)[0];
  expect(sent.box.length).toBeLessThanOrEqual(MAX_BOX_LENGTH);
  expect(sent.box.length).toBeGreaterThan(9_000);
});

test("I1: boxLength khớp đúng độ dài hộp thật của sealBox (nếu lệch thì phép đo trước khi xếp hàng sai)", async () => {
  const header = { room: "r", from: "an", id: "id-x", kind: "msg" as const };
  const samples: unknown[] = [
    { n: 1, text: "" }, { n: 9_007_199_254_740_991, text: "a" }, { n: 1, text: "ä".repeat(100) },
    { n: 1, text: "😀".repeat(500) }, { n: 1, text: "\n".repeat(300) }, { n: 1, text: "\u0001".repeat(300) },
  ];
  for (let size = 200; size < 300; size += 7) samples.push({ n: 1, text: "x".repeat(size) }); // quanh ranh giới khối 256
  samples.push({ n: 1, text: "x", draft: draft7000 });
  for (const content of samples) expect(boxLength(content)).toBe((await sealBox(key, header, content)).length);
});

test("I1: trần 12.000 của client khớp BOX trong RoomDO (hai nơi không được lệch)", () => {
  const source = readFileSync(new URL("../../src/worker/RoomDO.ts", import.meta.url), "utf8");
  expect(source).toContain(`const BOX = /^[\\w-]{4,${MAX_BOX_LENGTH}}$/;`);
});

test("I1: hộp quá lớn đã nằm trong outbox từ bản cũ thì bị bỏ khi mở lại app, tin sau không bị kẹt", async () => {
  vi.setSystemTime(new Date(2026, 11, 21, 12));
  const big = { id: "id-ket-to", box: await sealBox(key, { room: "r", from: "an", id: "id-ket-to", kind: "msg" }, { n: 1, text: "😀".repeat(2_000), draft: draft7000 }) };
  expect(big.box.length).toBeGreaterThan(MAX_BOX_LENGTH);
  const { room, ws, saved } = reopen([big]);
  ws.reply(page("latest", []));
  await settle();
  expect(sentBoxes(ws)).toHaveLength(0);
  expect(saved.at(-1)).toEqual([]);
  await room.sendText("chat vẫn dùng được");
  await settle();
  expect(sentBoxes(ws)).toHaveLength(1);
});

test("M2: khóa lạ cấp trên không được niêm phong; chỉ các trường đã kiểm đi ra", async () => {
  const { room, ws } = await openReady();
  const extra: any = { draft: { ...draft7000, body: "ngắn" }, contact: { email: "anh@example.org", phone: "+49 30 1234567" }, evil: 1 };
  await room.sendText("Bản nháp thư", extra);
  await settle();
  const sent = sentBoxes(ws)[0];
  const content: any = await openBox(key, { room: "r", from: "an", id: sent.id, kind: "msg" }, sent.box);
  expect(Object.keys(content).sort()).toEqual(["draft", "n", "text"]);
  expect(JSON.stringify(content)).not.toContain("anh@example.org");
});

test("M2: người gọi sửa đối tượng sau khi gọi thì thứ gửi đi vẫn là bản đã kiểm", async () => {
  const { room, ws } = await openReady();
  const mine = { kind: "letter" as const, role: "Vị trí", body: "bản đã kiểm" };
  const pending = room.sendText("Bản nháp thư", { draft: mine });
  mine.body = "BẢN ĐÃ BỊ ĐỔI SAU KHI KIỂM";
  mine.role = "\u202E";
  await pending;
  await settle();
  const sent = sentBoxes(ws)[0];
  const content: any = await openBox(key, { room: "r", from: "an", id: sent.id, kind: "msg" }, sent.box);
  expect(content.draft).toEqual({ kind: "letter", role: "Vị trí", body: "bản đã kiểm" });
  expect(room.getSnapshot().messages[0]!.draft?.body).toBe("bản đã kiểm");
});

test("M3: tin vui của mình hiện đúng chữ máy nhận sẽ dựng, không phải text người gọi truyền", async () => {
  const { room } = await openReady();
  const win = { day: TODAY, count: 2, streak: 3 };
  await room.sendText("CHỮ BẤT KỲ của người gọi", { win });
  expect(room.getSnapshot().messages[0]!.text).toBe(winText(win, TODAY));
});

test("M3: lời động viên của mình: câu chọn sẵn dựng từ kind; tự viết qua cleanPhrase như máy nhận", async () => {
  const { room } = await openReady();
  await room.sendText("CHỮ BẤT KỲ", { cheer: { kind: "tuhao", day: TODAY } });
  await room.sendText(`Giỏi\u202E   lắm\n\n${"a".repeat(100)}`, { cheer: { kind: "rieng", day: TODAY } });
  const [first, second] = room.getSnapshot().messages;
  expect(first!.text).toBe(CHEERS.tuhao);
  expect(Array.from(second!.text!)).toHaveLength(60);
  expect(second!.text).not.toMatch(/[\u202E\n]/);
  expect(second!.text!.startsWith("Giỏi lắm a")).toBe(true);
});

test("M3: tin vui hôm qua hiện ngày, không nói 'Hôm nay'", async () => {
  const { message } = await receive({ text: "x", win: { day: "2026-12-18", count: 1, streak: 1 } });
  expect(message.win).toBeDefined();
  expect(message.text).toContain("18/12");
  expect(message.text).not.toContain("Hôm nay");
});

test("M4: tin vui hay động viên cũ hơn 7 ngày bị bỏ ở máy nhận, tin hiện bằng text", async () => {
  const old = await receive({ text: "x", win: { day: "2026-12-13", count: 1, streak: 1 } });
  expect(old.message.win).toBeUndefined();
  for (const room of rooms.splice(0)) room.stop();
  sockets = [];
  const oldCheer = await receive({ text: "cố lên", cheer: { kind: "tuhao", day: "2026-01-01" } });
  expect(oldCheer.message.cheer).toBeUndefined();
  expect(oldCheer.message.text).toBe("cố lên");
});

// Server từ chối vì hết hạn mức trong ngày: tin giữ lại, báo cho người dùng, và KHÔNG tự thử lại theo vòng (mỗi lần thử lại cũng tốn hạn mức).
test("hết hạn mức: tin thành 'chưa gửi', bật cờ limited, không tự gửi lại; được nhận thì tắt cờ", async () => {
  const { room, ws } = await openReady();
  await room.sendText("quá nhiều");
  await settle();
  const id = sentBoxes(ws)[0].id;
  ws.reply({ t: "error", code: "quota", id });
  await settle();
  expect(room.getSnapshot().limited).toBe(true);
  expect(room.getSnapshot().messages[0]!.state).toBe("failed");
  await vi.advanceTimersByTimeAsync(20_000);
  expect(sentBoxes(ws)).toHaveLength(1);
  ws.reply({ t: "ack", id, seq: 1, at: 1 });
  await settle();
  expect(room.getSnapshot().limited).toBe(false);
});

test("hết hạn mức tải tin lúc mới vào: báo limited và không xin lại liên tục", async () => {
  const { room, ws } = open();
  ws.reply({ t: "error", code: "quota" });
  await settle();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(ws.count("sync")).toBe(1);
  expect(room.getSnapshot().limited).toBe(true);
});

test("hết hạn mức vị trí (không có id tin): không bật băng 'tin chưa gửi'", async () => {
  const { room, ws } = await openReady();
  ws.reply({ t: "error", code: "quota" });
  await settle();
  expect(room.getSnapshot().limited).toBe(false);
});

test("hết hạn mức tải tin khi nối lại (đã ready): vẫn báo, vì tin đến lúc vắng mặt chưa hiện", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  const next = await reconnect();
  next.reply({ t: "error", code: "quota" });
  await settle();
  expect(room.getSnapshot().limited).toBe(true);
});

test("100 tin kẹt từ lần trước không bị gửi lặp tin đầu 100 lần (server sẽ coi là dội và ngắt)", async () => {
  const stuck = await Promise.all(Array.from({ length: 100 }, async (_, i) => {
    const id = `ket-${String(i).padStart(8, "0")}`;
    return { id, box: await sealBox(key, { room: "r", from: "an", id, kind: "msg" }, { n: i + 1, text: `t${i}` }) };
  }));
  const { ws } = reopen(stuck);
  ws.reply(page("latest", []));
  await settle();
  await settle();
  expect(sentBoxes(ws).length).toBeLessThanOrEqual(2);
});

// ---------- Ảnh và thẻ link ----------
const PHOTO = { id: "A".repeat(22), w: 4, h: 3 };

test("tin ảnh và tin có thẻ link: nhận đúng khuôn, sai khuôn hay mang hai thứ thì chỉ còn chữ", async () => {
  const { room, ws } = open();
  const from = async (seq: number, extra: object) =>
    ({ seq, id: `m${seq}`, from: "binh", at: seq, box: await sealBox(key, { room: "r", from: "binh", id: `m${seq}`, kind: "msg" }, { n: seq, text: "chữ", ...extra }) });
  ws.reply(page("latest", [
    await from(1, { photo: PHOTO }), await from(2, { link: { title: "T", photo: PHOTO } }),
    await from(3, { photo: { ...PHOTO, id: "https://theo-doi.vn/a.jpg" } }), await from(4, { link: { title: "T", image: "https://theo-doi.vn" } }),
    await from(5, { photo: PHOTO, link: { title: "T" } }), await from(6, { photo: PHOTO, miss: "em" }),
  ]));
  await settle();
  const list = room.getSnapshot().messages;
  expect(list[0]!.photo).toEqual(PHOTO);
  expect(list[1]!.link).toEqual({ title: "T", photo: PHOTO });
  for (const m of list.slice(2)) expect([m.text, m.photo, m.link, m.miss]).toEqual(["chữ", undefined, undefined, false]);
});

test("gửi ảnh: tin chỉ mang id và cỡ; khóa lạ hay ảnh hỏng thì không ra khung nào", async () => {
  const { room, ws } = open();
  ws.reply(page("latest", []));
  await settle();
  await expect(room.sendText("x", { photo: { ...PHOTO, id: "x" } })).rejects.toThrow("bad_photo");
  await expect(room.sendText("x", { photo: PHOTO, link: { title: "T" } })).rejects.toThrow("one_extra");
  await room.sendText("📷 Ảnh", { photo: PHOTO });
  const [frame] = ws.sent.filter((m) => m.t === "msg");
  expect(await openBox(key, { room: "r", from: "an", id: frame.id, kind: "msg" }, frame.box)).toEqual({ n: 1, text: "📷 Ảnh", photo: PHOTO });
});

test("tải ảnh: chỉ nhận JPEG cỡ hợp lý do đúng người gửi tin mã hóa; hỏng thì thử lại được", async () => {
  const { room } = open();
  const jpeg = (w: number, h: number) => Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0]);
  const serve = async (from: string, bytes: Uint8Array) => {
    const box = await sealFile(key, { room: "r", from, id: PHOTO.id, kind: "photo" }, bytes);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(box)));
  };
  await serve("an", jpeg(4, 3)); // server tráo ảnh của mình vào tin của Bình
  await expect(room.loadPhoto("binh", PHOTO.id)).rejects.toThrow();
  await serve("binh", new TextEncoder().encode("<svg onload=alert(1)>"));
  await expect(room.loadPhoto("binh", PHOTO.id)).rejects.toThrow("bad_photo");
  await serve("binh", jpeg(60_000, 60_000)); // tệp nhỏ, bung ra 3,6 tỉ điểm
  await expect(room.loadPhoto("binh", PHOTO.id)).rejects.toThrow("bad_photo");
  await serve("binh", jpeg(4, 3));
  expect(await room.loadPhoto("binh", PHOTO.id)).toEqual(jpeg(4, 3));
});

// ---------- Tin thoại ----------
const VOICE = { id: "V".repeat(22), s: 3 };
const MP4 = new TextEncoder().encode("\0\0\0\x1cftypiso5 giong noi");
/** Server trả `bytes` như thể `from` đã cất nó với loại `kind`. */
const serveFile = async (from: string, kind: "photo" | "voice", bytes: Uint8Array) => {
  const box = await sealFile(key, { room: "r", from, id: VOICE.id, kind }, bytes);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(box)));
};

test("tin thoại: nhận đúng khuôn, đi cùng trả lời được; sai khuôn hay mang hai thứ thì chỉ còn chữ", async () => {
  const re = { from: "an", id: "tin-goc-1" };
  const { now } = await load([
    await sealed(1, { n: 1, voice: VOICE }), await sealed(2, { n: 2, voice: VOICE, re }),
    await sealed(3, { n: 3, voice: { ...VOICE, s: 9e9 } }), await sealed(4, { n: 4, voice: VOICE, photo: PHOTO }), await sealed(5, { n: 5, voice: VOICE, miss: "em" }),
  ]);
  const list = now().messages;
  expect([list[0]!.voice, list[1]!.voice, list[1]!.re]).toEqual([VOICE, VOICE, re]);
  for (const m of list.slice(2)) expect([m.text, m.voice, m.photo, m.miss]).toEqual(["x", undefined, undefined, false]);
});

test("gửi tin thoại: server nhận bản mã loại voice, tin chỉ mang mã và số giây", async () => {
  const { room, ws } = await openReady();
  await expect(room.sendText("x", { voice: { ...VOICE, s: 0 } })).rejects.toThrow("bad_voice");
  const post = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ ok: true }));
  vi.stubGlobal("fetch", post);
  const voice = await room.uploadVoice({ bytes: MP4, s: 3 });
  const [url, init] = post.mock.calls[0]!;
  expect(url).toBe(`/api/room/photos?id=${voice.id}`); // không có chữ nào nói đây là tin thoại
  expect(await openFile(key, { room: "r", from: "an", id: voice.id, kind: "voice" }, init.body as Uint8Array)).toEqual(MP4);
  await room.sendText("🎤 Tin thoại", { voice });
  const [frame] = ws.sent.filter((m) => m.t === "msg");
  expect(await openBox(key, { room: "r", from: "an", id: frame.id, kind: "msg" }, frame.box)).toEqual({ n: 1, text: "🎤 Tin thoại", voice });
});

test("tấn công: tráo người gửi, đưa ảnh vào chỗ tin thoại, hay đưa tệp không phải MP4 đều không phát", async () => {
  const { room } = open();
  await serveFile("an", "voice", MP4);
  await expect(room.loadVoice("binh", VOICE.id)).rejects.toThrow();
  await serveFile("binh", "photo", MP4);
  await expect(room.loadVoice("binh", VOICE.id)).rejects.toThrow();
  await serveFile("binh", "voice", new TextEncoder().encode("#EXTM3U\nhttps://theo-doi.vn/ip.ts"));
  await expect(room.loadVoice("binh", VOICE.id)).rejects.toThrow("bad_voice");
  await serveFile("binh", "voice", MP4); // hỏng rồi vẫn thử lại được
  expect(await room.loadVoice("binh", VOICE.id)).toEqual(MP4);
});

test("tấn công: tin của Bình trỏ vào mã bản ghi của An: không lấy từ bộ nhớ ra phát như giọng Bình", async () => {
  const { room } = await openReady();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true })));
  const mine = await room.uploadVoice({ bytes: MP4, s: 3 });
  expect(await room.loadVoice("an", mine.id)).toEqual(MP4);
  const box = await sealFile(key, { room: "r", from: "an", id: mine.id, kind: "voice" }, MP4);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(box)));
  await expect(room.loadVoice("binh", mine.id)).rejects.toThrow();
  await expect(room.loadPhoto("an", mine.id)).rejects.toThrow();
});

test("thu hồi tin thoại: khung mang mã bản ghi để server xóa, và máy này quên luôn", async () => {
  const { room, ws, now } = await load([{ ...(await wire(1, "an", "id-an-0001")), at: Date.now(), box: await sealBox(key, { room: "r", from: "an", id: "id-an-0001", kind: "msg" }, { n: 1, text: "x", voice: VOICE }) }]);
  await serveFile("an", "voice", MP4);
  await room.loadVoice("an", VOICE.id);
  await room.undo({ id: "id-an-0001" });
  const frame = ws.sent.filter((m) => m.t === "msg").at(-1);
  expect([frame.drop, frame.photo]).toEqual(["id-an-0001", VOICE.id]);
  ws.reply({ t: "ack", id: frame.id, seq: 2, at: Date.now() });
  await settle();
  expect(now().messages[0]).toMatchObject({ withdrawn: true });
  expect(now().messages[0]!.voice).toBeUndefined();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
  await expect(room.loadVoice("an", VOICE.id)).rejects.toThrow();
});

// ---------- Quậy màn hình: prank ----------
// Mối đe dọa: máy người kia bị sửa gửi cú quậy "khổng lồ" để treo máy nhận, hay nhét chữ lạ vào tin.
const prank = { kind: "meo", level: 2, back: false, fire: false } as const;

test("prank hợp lệ: giữ nguyên, chữ dựng từ trường chứ không từ text của máy kia", async () => {
  const { message } = await receive({ text: "gọi vào 0900-xxx", prank });
  expect(message.prank).toEqual(prank);
  expect(message.text).toBe(prankText(prank));
});

test.each<[string, unknown]>([
  ["level khổng lồ", { ...prank, level: 1e9 }],
  ["level lẻ", { ...prank, level: 1.5 }],
  ["level là chữ", { ...prank, level: "2" }],
  ["kind lạ", { ...prank, kind: "bom" }],
  ["kind từ prototype", { ...prank, kind: "constructor" }],
  ["back không phải boolean", { ...prank, back: 1 }],
  ["khóa lạ count", { ...prank, count: 1e9 }],
  ["thiếu khóa", { kind: "meo", level: 1 }],
  ["mảng", [prank]],
  ["null", null],
])("tấn công: prank hỏng (%s): không có prank, tin hiện bằng text", async (_name, bad) => {
  const { message, room } = await receive({ text: "quậy nè", prank: bad });
  expect(message.prank).toBeUndefined();
  expect(message.text).toBe("quậy nè");
  expect(room.getSnapshot().tampered).toBe(false);
});

test("tấn công: prank đi cùng trường khác thì bỏ cả hai", async () => {
  const { message } = await receive({ text: "cả hai", miss: "em", prank });
  expect(message.prank).toBeUndefined();
  expect(message.miss).toBe(false);
  expect(message.text).toBe("cả hai");
});

test("gửi prank: server chỉ thấy bản mã; prank hỏng bị chặn trước khi gửi", async () => {
  const { room, ws } = await openReady();
  await expect(room.sendText("x", { prank: { ...prank, level: 9 } as any })).rejects.toThrow("bad_prank");
  expect(ws.count("msg")).toBe(0);
  await room.sendText(prankText(prank), { prank });
  await settle();
  const sent = sentBoxes(ws)[0]!;
  expect(JSON.stringify(sent)).not.toMatch(/prank|meo/);
  const content: any = await openBox(key, { room: "r", from: "an", id: sent.id, kind: "msg" }, sent.box);
  expect(content.prank).toEqual(prank);
});

// ---------- Giữ lại vài giây trước khi gửi ----------
// Mối đe dọa: chạm nhầm là gửi đi điều không rút lại được. Gửi rồi mới xóa thì server đã có bản mã, và người ấy có thể đã thấy trên
// màn hình khóa. Vì vậy rút lại phải nghĩa là chưa có gì rời máy.
async function ready() {
  const opened = reopen([]);
  opened.ws.reply(page("latest", []));
  await settle();
  return opened;
}
const MISS = { miss: "ban" } as const;
const texts = (room: Room) => room.getSnapshot().messages.map((m) => [m.text, m.n]);

test("tấn công: rút lại trong lúc giữ thì không khung nào rời máy, cũng không nằm lại trong máy", async () => {
  const { room, ws, saved } = await ready();
  room.hold("Nhớ bạn quá 💗", MISS);
  expect(room.getSnapshot().held).toBe("Nhớ bạn quá 💗");
  await vi.advanceTimersByTimeAsync(HOLD_MS - 1);
  room.undoHeld();
  await vi.advanceTimersByTimeAsync(60_000);
  await settle();
  expect(ws.count("msg")).toBe(0);
  expect(room.getSnapshot().held).toBeNull();
  expect(texts(room)).toEqual([]);
  expect(saved).toEqual([]);
});

test("hết giờ giữ thì gửi đúng một lần; rút lại lúc đó đã muộn", async () => {
  const { room, ws } = await ready();
  room.hold("nhớ", MISS);
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  room.undoHeld();
  await settle();
  expect(ws.count("msg")).toBe(1);
  expect(room.getSnapshot().held).toBeNull();
  expect(texts(room)).toEqual([["nhớ", 1]]);
  expect(room.getSnapshot().messages[0]!.miss).toBe(true);
});

test("gửi tin khác lúc đang giữ: tin đang giữ đi trước, số thứ tự liền nhau", async () => {
  const { room } = await ready();
  room.hold("nhớ", MISS);
  await room.sendText("chữ");
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  await settle();
  expect(texts(room)).toEqual([["nhớ", 1], ["chữ", 2]]);
});

test("ẩn hay khóa app lúc đang giữ: gửi xong rồi mới ngắt, không để tin kẹt tới lần mở sau", async () => {
  const { room, ws } = await ready();
  room.hold("nhớ", MISS);
  lockNow();
  await settle();
  expect(ws.readyState).toBe(1);
  expect(ws.count("msg")).toBe(1);
  ws.reply({ t: "msg", m: await wire(1) }); // tin tới lúc này: không xác nhận, để server vẫn gửi thông báo
  await settle();
  expect(ws.count("got")).toBe(0);
  ws.reply({ t: "ack", id: ws.sent.find((m) => m.t === "msg").id, seq: 2, at: 2 });
  await settle();
  expect(ws.readyState).toBe(3);
});

test("ẩn app mà server im lặng: vẫn ngắt sau 2 giây; quay lại kịp thì không bị ngắt", async () => {
  const { room, ws } = await ready();
  room.hold("nhớ", MISS);
  lockNow();
  await vi.advanceTimersByTimeAsync(1_000);
  unlocked();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(ws.readyState).toBe(1);
  expect(sockets).toHaveLength(1);
  lockNow();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(ws.readyState).toBe(3);
});

test("phòng đóng lúc đang giữ: bỏ, không gửi vào phòng cũ", async () => {
  const { room, ws } = await ready();
  room.hold("nhớ", MISS);
  room.stop();
  await vi.advanceTimersByTimeAsync(HOLD_MS);
  await settle();
  expect(ws.count("msg")).toBe(0);
});

// ---------- Thả tim, trả lời, thu hồi ----------
// Mối đe dọa 1: server xóa trắng một tin rồi nói là "người ấy đã thu hồi". Lời đó phải nằm trong bản mã của đúng người gửi.
// Mối đe dọa 2: máy người kia bị sửa, thu hồi hay thả tim để hại máy này.
const sealed = async (seq: number, content: object, from = "binh", at = seq) => {
  const id = `id-${from}-${seq}`;
  return { seq, id, from, at, box: await sealBox(key, { room: "r", from, id, kind: "msg" }, { text: "x", ...content }) };
};
const blank = async (seq: number, from = "binh") => ({ ...(await wire(seq, from)), box: "" });
const load = async (messages: object[], more = false) => {
  const { room, ws } = open();
  ws.reply(page("latest", messages, more));
  await settle();
  return { room, ws, now: () => room.getSnapshot() };
};
const undo = (seq: number, target: number, n = target, from = "binh", at = seq) => sealed(seq, { n: seq, text: "Đã thu hồi một tin", undo: { id: `id-binh-${target}`, n } }, from, at);

test("tấn công: server xóa trắng một tin mà không có lệnh của người gửi thì báo động", async () => {
  const { now } = await load([await wire(1), await blank(2), await wire(3)]);
  expect(now().tampered).toBe(true);
});

test("tấn công: lệnh thu hồi của người khác không che được tin bị xóa trắng", async () => {
  const { now } = await load([await wire(1), await blank(2), await sealed(3, { n: 1, undo: { id: "id-binh-2", n: 2 } }, "an")]);
  expect(now().tampered).toBe(true);
});

test("người gửi thu hồi: tin trống hiện là đã thu hồi, lệnh không hiện ra, không báo động", async () => {
  const { now } = await load([await wire(1), await blank(2), await undo(3, 2), await wire(4)]);
  expect(now().tampered).toBe(false);
  expect(now().messages.map((m) => [m.seq, m.withdrawn ?? false])).toEqual([[1, false], [2, true], [4, false]]);
});

test("thu hồi khai sai số thứ tự thì chính tin đó bị báo động", async () => {
  const { now } = await load([await wire(1), await blank(2), await undo(3, 2, 9)]);
  expect(now().tampered).toBe(true);
});

test("server chưa chịu xóa bản mã: nội dung vẫn biến mất khỏi máy, kể cả cú quậy và ảnh", async () => {
  const photo = { id: "A".repeat(22), w: 10, h: 10 }, prank = { kind: "meo", level: 1, back: false, fire: false };
  const { now, ws } = await load([await sealed(1, { n: 1, text: "bí mật" }), await sealed(2, { n: 2, photo }), await sealed(3, { n: 3, prank })]);
  expect(now().messages[2]!.prank).toEqual(prank);
  for (const seq of [4, 5, 6]) ws.reply({ t: "msg", m: await undo(seq, seq - 3) });
  await settle();
  expect(now().messages).toHaveLength(3);
  for (const m of now().messages) expect(m).toMatchObject({ withdrawn: true, text: "" });
  expect(JSON.stringify(now())).not.toMatch(/bí mật|AAAA|meo/);
  expect(now().tampered).toBe(false);
});

test("tấn công: thu hồi quá 24 giờ thì bỏ qua, tin vẫn đọc được", async () => {
  const { now } = await load([await sealed(1, { n: 1, text: "cũ" }), await undo(2, 1, 1, "binh", 2 + 86_400_000)]);
  expect(now().messages).toMatchObject([{ text: "cũ" }]);
  expect(now().messages[0]!.withdrawn).toBeUndefined();
});

test("tấn công: thu hồi luôn cả lệnh thu hồi thì tin nó che bị báo động", async () => {
  const { now } = await load([await wire(1), await blank(2), await blank(3), await undo(4, 3)]);
  expect(now().tampered).toBe(true);
});

test("thả tim không thành bong bóng, đổi và bỏ được; giấu một lượt thả thì báo động", async () => {
  const heart = (seq: number, n: number, e: string) => sealed(seq, { n, text: "Đã thả", react: { from: "an", id: "id-an-goc", e } });
  const mine = await wire(1, "an", "id-an-goc");
  const { now, ws } = await load([mine, await heart(2, 1, "❤️")]);
  expect(now().messages).toHaveLength(1);
  expect(now().messages[0]!.reactions).toEqual([{ from: "binh", e: "❤️" }]);
  ws.reply({ t: "msg", m: await heart(3, 2, "😂") });
  await settle();
  expect(now().messages[0]!.reactions).toEqual([{ from: "binh", e: "😂" }]);
  ws.reply({ t: "msg", m: await heart(4, 3, "") });
  await settle();
  expect(now().messages[0]!.reactions).toBeUndefined();
  expect(now().tampered).toBe(false);
  ws.reply({ t: "msg", m: await heart(6, 5, "👍") }); // thiếu lượt số 4
  await settle();
  expect(now().tampered).toBe(true);
});

test("tấn công: biểu tượng lạ hay đi kèm lời nhớ thì bỏ hết, tin hiện như tin thường", async () => {
  const react = { from: "an", id: "id-an-goc", e: "🖕" };
  const { now } = await load([await wire(1, "an", "id-an-goc"), await sealed(2, { n: 1, text: "một", react }), await sealed(3, { n: 2, text: "hai", miss: "em", react: { ...react, e: "❤️" } })]);
  expect(now().messages.map((m) => m.text)).toEqual(["tin 1", "một", "hai"]);
  expect(now().messages[0]!.reactions).toBeUndefined();
  expect(now().messages[2]!.miss).toBe(false);
});

test("tấn công: server không phân biệt được thả tim với tin “ừ”", async () => {
  const { room, ws, now } = await load([await wire(1)]);
  await room.sendText("ừ");
  await settle();
  const plain = ws.sent.at(-1);
  ws.reply({ t: "ack", id: plain.id, seq: 2, at: 2 });
  await settle();
  await room.react(now().messages[0]!, "❤️");
  await settle();
  const heart = ws.sent.at(-1);
  expect(Object.keys(heart)).toEqual(Object.keys(plain));
  expect(heart.box).toHaveLength(plain.box.length);
  expect(await openBox(key, { room: "r", from: "an", id: heart.id, kind: "msg" }, heart.box)).toEqual({ n: 2, text: "Đã thả ❤️", react: { from: "binh", id: "id-binh-1", e: "❤️" } });
  expect(now().messages[0]!.reactions).toEqual([{ from: "an", e: "❤️" }]);
});

test("thả đúng cái đang có thì không gửi gì; hỏng thì tin gốc báo để thử lại", async () => {
  const { room, ws, now } = await load([await wire(1)]);
  await room.react(now().messages[0]!, "❤️");
  await room.react(now().messages[0]!, "❤️");
  await settle();
  expect(ws.count("msg")).toBe(1);
  ws.reply({ t: "error", code: "slow_down" });
  await settle();
  expect(now().messages[0]!.reactFailed).toBe(true);
  room.retry();
  await settle();
  expect(now().messages[0]!.reactFailed).toBeUndefined();
  expect(ws.count("msg")).toBe(2);
});

test("trả lời: tin chỉ mang mã tin gốc, không mang chữ của nó", async () => {
  const { room, ws, now } = await load([await sealed(1, { n: 1, text: "câu của Bình" })]);
  await room.sendText("ừ nha", { re: { from: "binh", id: "id-binh-1" } });
  await settle();
  const { id, box } = ws.sent.at(-1);
  expect(await openBox(key, { room: "r", from: "an", id, kind: "msg" }, box)).toEqual({ n: 1, text: "ừ nha", re: { from: "binh", id: "id-binh-1" } });
  expect(now().messages[1]!.re).toEqual({ from: "binh", id: "id-binh-1" });
});

test("tấn công: trả lời kèm đoạn trích bịa, người thứ ba, hay đi với cú quậy thì bỏ phần trả lời", async () => {
  const re = { from: "an", id: "id-an-goc" }, prank = { kind: "meo", level: 1, back: false, fire: false };
  const { now } = await load([await wire(1, "an", "id-an-goc"), await sealed(2, { n: 1, re: { ...re, text: "An bảo ghét Bình" } }), await sealed(3, { n: 2, re: { ...re, from: "eve" } }), await sealed(4, { n: 3, re, prank }), await sealed(5, { n: 4, re })]);
  expect(now().messages.map((m) => m.re)).toEqual([undefined, undefined, undefined, undefined, re]);
  expect(now().messages[3]!.prank).toEqual(prank);
});

test("cả trang toàn thả tim: tự tải tiếp tới khi có tin để hiện, nhưng không quá 10 trang", async () => {
  const heart = (seq: number, from = "binh") => sealed(seq, { n: seq, react: { from: "an", id: "id-an-goc", e: "❤️" } }, from);
  const { ws, now } = await load([await heart(100, "an"), await heart(101)], true);
  const asked = () => ws.sent.filter((m) => m.before).length;
  for (let seq = 99; seq > 60; seq--) {
    if (ws.sent.at(-1).before === seq + 1) ws.reply(page("before", [await heart(seq)], true));
    await settle();
  }
  expect(asked()).toBe(10);
  expect(now()).toMatchObject({ ready: true, messages: [], hasMore: true });
});

test("đã có tin để hiện thì thôi tự tải", async () => {
  const { ws } = await load([await wire(100, "an"), await sealed(101, { n: 101, react: { from: "an", id: "id-an-100", e: "❤️" } })], true);
  expect(ws.sent.filter((m) => m.before)).toHaveLength(0);
});

test("tìm tin gốc: tải lùi tới khi gặp, và dừng ở số trang đã định", async () => {
  const { room, ws } = await load([await wire(100, "an", "id-an-100", 1), await wire(101, "binh", "id-binh-101", 101)], true);
  const found = room.find({ from: "binh", id: "id-binh-99" });
  ws.reply(page("before", [await wire(99)], true));
  await settle();
  expect(await found).toBe(true);
  const missing = room.find({ from: "binh", id: "khong-co-dau" }, 2);
  ws.reply(page("before", [await wire(98)], true));
  await settle();
  ws.reply(page("before", [await wire(97)], true));
  await settle();
  expect(await missing).toBe(false);
  expect(ws.sent.filter((m) => m.before)).toHaveLength(3);
});

// ---------- Gửi lệnh thu hồi ----------
// Mối đe dọa: app nói "đã thu hồi" trong khi người kia vẫn đọc được. Nội dung chỉ được mất khỏi máy này khi server đã nhận lệnh kịp hạn.
const DAY = 86_400_000;
const justNow = () => Date.now() - 60_000; // còn trong hạn, để tin chỉ có thể được giữ lại vì server chưa nhận lệnh
const orders = (ws: FakeSocket) => ws.sent.filter((m) => m.t === "msg");
const secret = async (seq = 1, more: object = {}) => {
  const id = "id-an-goc";
  return { seq, id, from: "an", at: justNow(), box: await sealBox(key, { room: "r", from: "an", id, kind: "msg" }, { n: 1, text: "bí mật", ...more }) };
};

test("thu hồi: server chỉ biết mã tin; nội dung còn tới khi server nhận lệnh, rồi mất hẳn", async () => {
  const { room, ws, now } = await load([await secret()]);
  await room.undo(now().messages[0]!);
  await settle();
  const [order] = orders(ws);
  expect(Object.keys(order)).toEqual(["t", "id", "box", "drop"]);
  expect(order.drop).toBe("id-an-goc");
  expect(await openBox(key, { room: "r", from: "an", id: order.id, kind: "msg" }, order.box)).toEqual({ n: 2, text: "Đã thu hồi một tin", undo: { id: "id-an-goc", n: 1 } });
  expect(now().messages).toMatchObject([{ text: "bí mật", undoing: "sending" }]);
  ws.reply({ t: "ack", id: order.id, seq: 2, at: Date.now() });
  await settle();
  expect(now().messages).toHaveLength(1);
  expect(now().messages[0]).toMatchObject({ withdrawn: true, text: "" });
  expect(now().messages[0]!.undoing).toBeUndefined();
  expect(JSON.stringify(now())).not.toContain("bí mật");
  expect(now().tampered).toBe(false);
});

test("thu hồi ảnh và thẻ link thì kèm mã ảnh để server xóa cả ảnh", async () => {
  const photo = { id: "A".repeat(22), w: 10, h: 10 };
  for (const more of [{ photo }, { text: "xem https://vd.vn", link: { title: "Bài", photo } }]) {
    const { room, ws, now } = await load([await secret(1, more)]);
    await room.undo(now().messages[0]!);
    expect(orders(ws)[0]).toMatchObject({ drop: "id-an-goc", photo: photo.id });
  }
});

test("lệnh kẹt tới quá 24 giờ: tin còn nguyên ở máy mình và nói rõ là không thu hồi được", async () => {
  const { room, ws, now } = await load([await secret()]);
  await room.undo(now().messages[0]!);
  ws.reply({ t: "ack", id: orders(ws)[0].id, seq: 2, at: justNow() + DAY + 1 });
  await settle();
  expect(now().messages).toMatchObject([{ text: "bí mật", undoing: "late" }]);
  expect(now().tampered).toBe(false);
});

test("không thu hồi được tin của người kia, tin đã thu hồi, và không gửi lệnh hai lần", async () => {
  const { room, ws, now } = await load([await wire(1), await secret(2)]);
  await room.undo(now().messages[0]!);
  expect(orders(ws)).toHaveLength(0);
  await Promise.all([room.undo(now().messages[1]!), room.undo(now().messages[1]!)]);
  expect(orders(ws)).toHaveLength(1);
  ws.reply({ t: "ack", id: orders(ws)[0].id, seq: 3, at: Date.now() });
  await settle();
  await room.undo(now().messages[1]!);
  expect(orders(ws)).toHaveLength(1);
});

test("mất mạng lúc thu hồi, tắt app, mở lại: vẫn gửi đủ lệnh, tin xếp sau liền số", async () => {
  const photo = { id: "A".repeat(22), w: 10, h: 10 }, old = await secret(1, { photo });
  const first = reopen([]);
  first.ws.reply(page("latest", [old]));
  await settle();
  await first.room.undo(first.room.getSnapshot().messages[0]!);
  await first.room.sendText("tin sau");
  const kept = first.saved.at(-1)!;
  expect(kept.map(({ drop, photo }) => [drop, photo])).toEqual([["id-an-goc", photo.id], [undefined, undefined]]);
  expect(Object.keys(kept[1]!)).toEqual(["id", "box"]);

  // Máy khác đã dùng số 2, nên lệnh phải đánh số lại dưới mã mới mà không rơi mất `drop` và `photo`.
  const { room, ws, saved } = reopen(kept);
  ws.reply(page("latest", [old, await sealed(2, { n: 2, text: "từ máy khác" }, "an")]));
  await settle();
  for (const seq of [3, 4]) {
    const frame = orders(ws).at(-1);
    if (seq === 3) expect(frame).toMatchObject({ drop: "id-an-goc", photo: photo.id });
    else expect(frame.drop).toBeUndefined();
    ws.reply({ t: "ack", id: frame.id, seq, at: Date.now() });
    await settle();
  }
  expect(room.getSnapshot().messages.map((m) => [m.text, m.n, m.withdrawn ?? false])).toEqual([["", 1, true], ["từ máy khác", 2, false], ["tin sau", 4, false]]);
  expect(room.getSnapshot().tampered).toBe(false);
  expect(saved.at(-1)).toEqual([]);
});

test("lệnh bị từ chối thì báo để thử lại, tin vẫn đọc được", async () => {
  const { room, ws, now } = await load([await secret()]);
  await room.undo(now().messages[0]!);
  ws.reply({ t: "error", code: "quota", id: orders(ws)[0].id });
  await settle();
  expect(now().messages).toMatchObject([{ text: "bí mật", undoing: "failed" }]);
  room.retry();
  await settle();
  expect(orders(ws).at(-1)).toEqual(orders(ws)[0]);
  expect(now().messages[0]!.undoing).toBe("sending");
});
