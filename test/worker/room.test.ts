import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { Socket, b64, newUser, pairUp, request } from "./helpers";

async function couple() {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  return { a, b, room, wa: await Socket.open(a), wb: await Socket.open(b) };
}
const msg = (id = crypto.randomUUID()) => ({ t: "msg", id, box: b64(300) });
const me = async (user: any) => (await request("GET", "/api/me", { user })).json<any>();
const unpair = (user: any) => request("POST", "/api/pair/unpair", { user });
const restore = (user: any, room: string) => request("POST", `/api/pair/${room}/restore`, { user });

test("tin nhắn tới đúng người kia", async () => {
  const { a, wa, wb } = await couple();
  const m = msg();
  wa.send(m);
  expect(await wa.next("ack")).toMatchObject({ id: m.id });
  expect((await wb.next("msg")).m).toMatchObject({ id: m.id, from: a.id, box: m.box });
});

test("không vào được phòng nếu chưa ghép cặp", async () =>
  expect((await request("GET", "/api/room/ws", { user: await newUser(), headers: { Upgrade: "websocket" } })).status).toBe(404));

test("trang lạ không mở được WebSocket", async () => {
  const { a } = await couple();
  for (const Origin of ["https://evil.test", "null", ""])
    expect((await request("GET", "/api/room/ws", { user: a, headers: { Upgrade: "websocket", Origin } })).status).toBe(403);
});

test("không giả được người gửi", async () => {
  const { a, b, wa, wb } = await couple();
  wa.send({ ...msg(), from: b.id });
  expect((await wb.next("msg")).m.from).toBe(a.id);
});

test("tin của cặp này không lọt sang cặp khác", async () => {
  const x = await couple(), y = await couple();
  x.wa.send(msg());
  await x.wb.next("msg");
  y.wa.send({ t: "sync" });
  expect((await y.wa.next("page")).messages).toEqual([]);
  expect(y.wb.inbox.filter((m) => m.t === "msg")).toEqual([]);
});

test("gửi lại cùng id không tạo tin đôi", async () => {
  const { wa } = await couple();
  const m = msg();
  wa.send(m); wa.send(m);
  const first = await wa.next("ack"), second = await wa.next("ack");
  expect(second.seq).toBe(first.seq);
  wa.send({ t: "sync" });
  expect((await wa.next("page")).messages).toHaveLength(1);
});

test("tải tin theo trang 50 và phần còn thiếu", async () => {
  const { wa, room } = await couple();
  await runInDurableObject(env.ROOMS.getByName(room), (_o: any, state: DurableObjectState) => {
    for (let i = 1; i <= 120; i++) state.storage.sql.exec("INSERT INTO messages (id, sender, at, box) VALUES (?,?,?,?)", `m${i}`, "x", i, "b");
  });
  wa.send({ t: "sync" });
  const last = await wa.next("page");
  expect([last.messages[0].seq, last.messages.at(-1).seq, last.more]).toEqual([71, 120, true]);
  wa.send({ t: "sync", before: 71 });
  const prev = await wa.next("page");
  expect([prev.messages[0].seq, prev.messages.at(-1).seq]).toEqual([21, 70]);
  wa.send({ t: "sync", after: 110 });
  expect((await wa.next("page")).messages.map((m: any) => m.seq)).toEqual([111, 112, 113, 114, 115, 116, 117, 118, 119, 120]);
});

test.each(["không phải json", "null", "[]", '{"t":"la"}', '{"t":"msg"}', '{"t":"msg","id":"x","box":"!!"}', '{"t":"sync","after":"x"}'])(
  "dữ liệu rác %s không làm sập phòng", async (junk) => {
    const { wa, wb } = await couple();
    wa.send(junk);
    expect(await wa.next("error")).toMatchObject({ code: "invalid" });
    wa.send(msg());
    await wb.next("msg");
  });

test("tin quá lớn bị từ chối", async () => {
  const { wa } = await couple();
  wa.send({ ...msg(), box: "A".repeat(13_000) });
  expect(await wa.next("error")).toMatchObject({ code: "invalid" });
});

test("gửi quá nhanh bị chặn", async () => {
  const { wa } = await couple();
  for (let i = 0; i < 80; i++) wa.send(msg());
  expect(await wa.next("error")).toMatchObject({ code: "slow_down" });
});

test("tắt vị trí luôn có tác dụng, kể cả khi đang bị chặn vì gửi nhanh", async () => {
  const { wa, wb, room } = await couple();
  wa.send({ t: "loc", box: "AAAA" });
  for (let i = 0; i < 80; i++) wa.send({ t: "sync" });
  wa.send({ t: "locoff" });
  await wb.next("locoff");
  const rows = await runInDurableObject(env.ROOMS.getByName(room), (_o: any, s: DurableObjectState) => s.storage.sql.exec("SELECT * FROM blobs").toArray());
  expect(rows).toEqual([]);
});

test("mở máy mới thì kết nối cũ bị ngắt", async () => {
  const { a, wa } = await couple();
  await Socket.open(a);
  expect(await wa.waitClosed()).toBe(4001);
});

test.each([
  ["đã đăng xuất", 4002, false],
  ["đã đăng xuất, phòng vừa ngủ dậy", 4002, true],
  ["đã bị máy mới thay", 4001, false],
  ["đã bị máy mới thay, phòng vừa ngủ dậy", 4001, true],
])("máy %s mà vẫn cố gửi: không gì lọt vào phòng", async (_name, code, asleep) => {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  const thief = await Socket.open(a, true), wb = await Socket.open(b);
  thief.send({ t: "loc", box: "AAAA" });
  await wb.next("loc");
  if (code === 4002) await request("POST", "/api/auth/logout", { user: a, body: {} });
  else await Socket.open(a);
  expect(await thief.waitClosed()).toBe(code);
  if (asleep) await evictDurableObject(env.ROOMS.getByName(room));

  for (const attack of [msg(), { t: "loc", box: "BBBB" }, { t: "profile", box: "BBBB" }, { t: "locoff" }, { t: "sync" }, "không phải json"]) thief.send(attack);
  await new Promise((r) => setTimeout(r, 100));

  const saved = await runInDurableObject(env.ROOMS.getByName(room), (_o: any, s: DurableObjectState) => ({
    messages: s.storage.sql.exec("SELECT id FROM messages").toArray(),
    blobs: s.storage.sql.exec("SELECT kind, box FROM blobs").toArray(),
  }));
  expect(saved).toEqual({ messages: [], blobs: [{ kind: "loc", box: "AAAA" }] });
  expect(wb.inbox.filter((m) => m.t !== "presence")).toEqual([]);
});

test("vị trí: chỉ giữ bản mới nhất, tắt là xóa", async () => {
  const { a, b, wa, wb, room } = await couple();
  wa.send({ t: "loc", box: "AAAA" });
  await wb.next("loc");
  wa.send({ t: "locoff" });
  expect(await wb.next("locoff")).toMatchObject({ from: a.id });
  const rows = await runInDurableObject(env.ROOMS.getByName(room), (_o: any, s: DurableObjectState) => s.storage.sql.exec("SELECT * FROM blobs WHERE kind='loc'").toArray());
  expect(rows).toEqual([]);
  wb.send({ t: "sync" });
  expect((await wb.next("page")).blobs).toEqual([]);
  expect(b).toBeDefined();
});

test("hủy ghép: ngắt ngay, xóa vị trí, khóa phòng", async () => {
  const { a, b, wa, wb, room } = await couple();
  wa.send({ t: "loc", box: "AAAA" });
  await wb.next("loc");
  expect((await unpair(b)).status).toBe(200);
  expect(await wa.waitClosed()).toBe(4003);
  expect(await wb.waitClosed()).toBe(4003);
  expect((await request("GET", "/api/room/ws", { user: a, headers: { Upgrade: "websocket" } })).status).toBe(404);
  const info = await me(a);
  expect(info.room).toBeNull();
  expect(info.frozen[0]).toMatchObject({ id: room, partnerId: b.id });
  const days = (info.frozen[0].deleteAt - Date.now()) / 86_400_000;
  expect(Math.round(days)).toBe(30);
  const rows = await runInDurableObject(env.ROOMS.getByName(room), (_o: any, s: DurableObjectState) => s.storage.sql.exec("SELECT * FROM blobs WHERE kind='loc'").toArray());
  expect(rows).toEqual([]);
});

test("khôi phục cần cả hai đồng ý, tin cũ còn nguyên", async () => {
  const { a, b, wa, wb, room } = await couple();
  wa.send(msg());
  await wb.next("msg");
  await unpair(a);
  expect((await restore(a, room)).status).toBe(200);
  expect((await me(a)).room).toBeNull();
  await restore(b, room);
  expect((await me(a)).room).toMatchObject({ id: room });
  const ws = await Socket.open(b);
  ws.send({ t: "sync" });
  expect((await ws.next("page")).messages).toHaveLength(1);
  await runDurableObjectAlarm(env.ROOMS.getByName(room));
  ws.send({ t: "sync" });
  expect((await ws.next("page")).messages).toHaveLength(1);
});

test("người lạ không khôi phục được phòng", async () => {
  const { a, room } = await couple();
  await unpair(a);
  expect((await restore(await newUser(), room)).status).toBe(404);
});

test("đã có cặp mới thì không khôi phục cặp cũ", async () => {
  const { a, b, room } = await couple();
  await unpair(a);
  await pairUp(a, await newUser());
  expect((await restore(a, room)).status).toBe(409);
  await restore(b, room);
  expect((await me(b)).room).toBeNull();
});

test("sau 30 ngày dữ liệu bị xóa", async () => {
  const { a, wa, wb, room } = await couple();
  wa.send(msg());
  await wb.next("msg");
  await unpair(a);
  const stub = env.ROOMS.getByName(room);
  await env.DB.prepare("UPDATE pairs SET delete_at=1 WHERE room_id=?").bind(room).run();
  expect(await runDurableObjectAlarm(stub)).toBe(true);
  expect((await me(a)).frozen).toEqual([]);
  const tables = await runInDurableObject(stub, (_o: any, s: DurableObjectState) => {
    const exists = s.storage.sql.exec("SELECT name FROM sqlite_master WHERE name='messages'").toArray().length;
    return exists ? s.storage.sql.exec("SELECT * FROM messages").toArray().length : 0;
  });
  expect(tables).toBe(0);
});

test("hai người cùng bấm khôi phục một lúc thì không kẹt", async () => {
  const { a, b, room } = await couple();
  await unpair(a);
  await Promise.all([restore(a, room), restore(b, room)]);
  await env.DB.prepare("UPDATE pair_members SET wants_restore=1 WHERE room_id=?").bind(room).run();
  await restore(a, room);
  expect((await me(a)).room).toMatchObject({ id: room });
});

test("hai cờ đều bật mà phòng còn khóa: bấm lại là mở", async () => {
  const { a, room } = await couple();
  await unpair(a);
  await env.DB.prepare("UPDATE pair_members SET wants_restore=1 WHERE room_id=?").bind(room).run();
  expect(await (await restore(a, room)).json()).toEqual({ restored: true });
});

test("người kia đang có cặp mới thì không ghi nhận đồng ý", async () => {
  const { a, b, room } = await couple();
  await unpair(a);
  await restore(a, room);
  await pairUp(a, await newUser());
  expect((await restore(b, room)).status).toBe(409);
  expect((await me(b)).frozen[0]).toMatchObject({ iWantRestore: false, theyWantRestore: false });
});

test("rút lại đồng ý khôi phục", async () => {
  const { a, b, room } = await couple();
  await unpair(a);
  await restore(a, room);
  expect((await request("POST", `/api/pair/${room}/withdraw`, { user: a })).status).toBe(200);
  expect(await (await restore(b, room)).json()).toEqual({ restored: false });
});

test("phòng đã khóa không nhận thêm vị trí", async () => {
  const { room } = await couple();
  const rows = await runInDurableObject(env.ROOMS.getByName(room), async (o: any, s: DurableObjectState) => {
    const ws = s.getWebSockets()[0]!;
    await s.storage.put("frozen", true);
    await o.webSocketMessage(ws, JSON.stringify({ t: "loc", box: "AAAA" }));
    return s.storage.sql.exec("SELECT * FROM blobs WHERE kind='loc'").toArray();
  });
  expect(rows).toEqual([]);
});

test("báo thức kêu trúng lúc vừa khôi phục thì không xóa nhầm", async () => {
  const { a, b, wa, wb, room } = await couple();
  wa.send(msg());
  await wb.next("msg");
  await unpair(a);
  const left = await runInDurableObject(env.ROOMS.getByName(room), async (o: any, s: DurableObjectState) => {
    await env.DB.prepare("UPDATE pairs SET status='active' WHERE room_id=?").bind(room).run();
    await o.alarm();
    return s.storage.sql.exec("SELECT * FROM messages").toArray().length;
  });
  expect(left).toBe(1);
  expect(b).toBeDefined();
});

/** Thay việc gửi thông báo thật bằng bộ đếm. */
const countAlerts = (room: string) => (runInDurableObject as any)(env.ROOMS.getByName(room), (o: any) => {
  o.alerts = 0;
  o.confirmMs = 100;
  o.alert = async () => { o.alerts++; };
});
const alerts = (room: string) => (runInDurableObject as any)(env.ROOMS.getByName(room) as any, (o: any) => o.alerts as number);

test("kết nối còn mở nhưng máy kia đã ngủ: vẫn gửi thông báo", async () => {
  const { wa, wb, room } = await couple();
  await countAlerts(room);
  wa.send(msg());
  await wb.next("msg"); // iPhone bị treo: không xác nhận
  await new Promise((r) => setTimeout(r, 250));
  expect(await alerts(room)).toBe(1);
});

test("máy kia đang mở app và xác nhận đã nhận: không gửi thông báo thừa", async () => {
  const { wa, wb, room } = await couple();
  await countAlerts(room);
  wa.send(msg());
  wb.send({ t: "got", seq: (await wb.next("msg")).m.seq });
  await new Promise((r) => setTimeout(r, 250));
  expect(await alerts(room)).toBe(0);
});

test("không nhận hộ được: người gửi tự xác nhận thì người kia vẫn được báo", async () => {
  const { wa, wb, room } = await couple();
  await countAlerts(room);
  wa.send(msg());
  wa.send({ t: "got", seq: (await wa.next("ack")).seq });
  wb.send({ t: "got", seq: "1" });
  await new Promise((r) => setTimeout(r, 250));
  expect(await alerts(room)).toBe(1);
});

const lastOf = async (user: any) => (await request("GET", "/api/room/last", { user })).json<any>();

test("thông báo chỉ lấy được tin mới nhất của người kia, còn nguyên bản mã", async () => {
  const { a, b, room, wa, wb } = await couple();
  expect((await lastOf(b)).last).toBeNull();
  const first = msg(), second = msg(), mine = msg();
  wa.send({ t: "profile", box: b64(300) });
  for (const m of [first, second]) { wa.send(m); await wa.next("ack"); }
  wb.send(mine); await wb.next("ack");
  expect((await lastOf(b)).last).toMatchObject({ room, from: a.id, id: second.id, box: second.box });
  expect((await lastOf(a)).last).toMatchObject({ from: b.id, id: mine.id, profile: null });
});

test("người ngoài không lấy được tin mới nhất", async () => {
  const { a, wa } = await couple();
  wa.send(msg()); await wa.next("ack");
  expect((await request("GET", "/api/room/last")).status).toBe(401);
  expect((await request("GET", "/api/room/last", { user: await newUser() })).status).toBe(404);
  const other = await couple();
  expect((await lastOf(other.a)).last).toBeNull();
  await unpair(a);
  expect((await request("GET", "/api/room/last", { user: a })).status).toBe(404);
});

test("chuỗi học: tới đúng người kia, chỉ giữ bản mới nhất", async () => {
  const { a, wa, wb } = await couple();
  const [first, second] = [b64(300), b64(300)];
  wa.send({ t: "streak", box: first });
  expect(await wb.next("streak")).toEqual({ t: "streak", from: a.id, box: first });
  wa.send({ t: "streak", box: second });
  await wb.next("streak");
  wb.send({ t: "sync" });
  expect((await wb.next("page")).blobs).toEqual([{ from: a.id, kind: "streak", box: second }]);
});

test("tấn công: ghi chuỗi học hộ người kia, hoặc gửi rác", async () => {
  const { a, b, wa, wb } = await couple();
  wa.send({ t: "streak", box: b64(300), from: b.id, user: b.id });
  expect((await wb.next("streak")).from).toBe(a.id);
  for (const box of [undefined, 7, "", "!!", "A".repeat(13_000)]) {
    wa.send({ t: "streak", box });
    expect(await wa.next("error"), String(box).slice(0, 9)).toMatchObject({ code: "invalid" });
  }
});

test("tấn công: chuỗi học không lọt sang cặp khác, và không tạo thông báo", async () => {
  const x = await couple(), y = await couple();
  await countAlerts(x.room);
  x.wa.send({ t: "streak", box: b64(300) });
  await x.wb.next("streak");
  y.wa.send({ t: "sync" });
  expect((await y.wa.next("page")).blobs).toEqual([]);
  await new Promise((r) => setTimeout(r, 250));
  expect(await alerts(x.room)).toBe(0);
});

test("tắt vị trí không xóa chuỗi học", async () => {
  const { wa, wb } = await couple();
  wa.send({ t: "streak", box: b64(300) });
  wa.send({ t: "loc", box: "AAAA" });
  wa.send({ t: "locoff" });
  await wb.next("locoff");
  wb.send({ t: "sync" });
  expect((await wb.next("page")).blobs.map((blob: any) => blob.kind)).toEqual(["streak"]);
});

// Kiểm tra sâu 2026-W51: phòng bị Cloudflare cho ngủ (hibernation) rồi đánh thức thì mất hết biến trong bộ nhớ.
test("phòng ngủ dậy giữa chừng: gửi lại cùng id không tạo tin đôi, máy kia không mất tin", async () => {
  const { a, b, wa, room } = await couple();
  await countAlerts(room); // khỏi chờ 5 giây xác nhận trước khi phòng được ngủ
  const m = msg();
  wa.send(m);
  const first = await wa.next("ack");
  await evictDurableObject(env.ROOMS.getByName(room));
  // Máy gửi không nhận được hồi âm nên nối lại và gửi lần nữa.
  const again = await Socket.open(a);
  again.send(m);
  expect((await again.next("ack")).seq).toBe(first.seq);
  const later = await Socket.open(b);
  later.send({ t: "sync", after: 0 });
  expect((await later.next("page")).messages.map((x: any) => x.id)).toEqual([m.id]);
});
