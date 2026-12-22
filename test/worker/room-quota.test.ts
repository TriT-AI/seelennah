// Tấn công: một người trong phòng (hay máy bị chiếm) gửi dồn để đốt hạn mức gói miễn phí của CẢ app
// (100.000 hàng ghi, 5 triệu hàng đọc, 5 GB mỗi tài khoản Cloudflare). Hạn mức theo ngày của từng người chặn việc đó.
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { Socket, b64, newUser, pairUp } from "./helpers";

async function couple() {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  return { a, b, room, wa: await Socket.open(a), wb: await Socket.open(b) };
}
const msg = (bytes = 300) => ({ t: "msg", id: crypto.randomUUID(), box: b64(bytes) });
const today = () => new Date().toISOString().slice(0, 10);
const inRoom = <T>(room: string, run: (o: any, state: DurableObjectState) => T) => runInDurableObject(env.ROOMS.getByName(room), run as any) as Promise<Awaited<T>>;
const limit = (room: string, patch: object) => inRoom(room, (o) => { Object.assign(o.limits, patch); });
const stored = (room: string) => inRoom(room, (_o, s) => s.storage.sql.exec<{ n: number }>("SELECT count(*) AS n FROM messages").one().n);
const spent = (room: string, user: string, day: string, row: { msgs?: number; bytes?: number; blobs?: number; syncs?: number }) =>
  inRoom(room, (_o, s) => {
    s.storage.sql.exec("INSERT OR REPLACE INTO quota (user, day, msgs, bytes, blobs, syncs) VALUES (?,?,?,?,?,?)",
      user, day, row.msgs ?? 0, row.bytes ?? 0, row.blobs ?? 0, row.syncs ?? 0);
  });

describe("hạn mức theo ngày của phòng", () => {
  test("mặc định đủ rộng cho người thật và đủ hẹp cho hạn mức miễn phí", async () => {
    const { room } = await couple();
    expect(await inRoom(room, (o) => ({ ...o.limits }))).toEqual({ msgs: 1_500, bytes: 4_000_000, blobs: 2_000, syncs: 1_000, room: 100_000_000 });
  });

  test("quá số tin trong ngày thì từ chối, không ghi; người kia vẫn gửi được", async () => {
    const { room, wa, wb } = await couple();
    await limit(room, { msgs: 3 });
    for (let i = 0; i < 3; i++) { wa.send(msg()); await wa.next("ack"); }
    const over = msg();
    wa.send(over);
    expect(await wa.next("error")).toMatchObject({ code: "quota", id: over.id });
    expect(await stored(room)).toBe(3);
    wb.send(msg());
    await wb.next("ack");
    expect(await stored(room)).toBe(4);
  });

  test("quá số ký tự trong ngày thì từ chối, kể cả khi còn ít tin", async () => {
    const { room, wa } = await couple();
    await limit(room, { bytes: 1_000 });
    wa.send(msg(600)); await wa.next("ack");
    wa.send(msg(600));
    expect(await wa.next("error")).toMatchObject({ code: "quota" });
    expect(await stored(room)).toBe(1);
  });

  test("vị trí, tên và chuỗi ngày (blob) cũng có hạn mức, không chuyển tiếp khi đã hết", async () => {
    const { room, wa, wb } = await couple();
    await limit(room, { blobs: 2 });
    for (const t of ["loc", "profile"]) { wa.send({ t, box: b64(100) }); await wb.next(t); }
    wa.send({ t: "streak", box: b64(100) });
    expect(await wa.next("error")).toMatchObject({ code: "quota" });
    expect(await inRoom(room, (_o, s) => s.storage.sql.exec("SELECT kind FROM blobs").toArray().length)).toBe(2);
    expect(wb.inbox.filter((m) => m.t === "streak")).toEqual([]);
  });

  test("tải tin cũng có hạn mức, vì mỗi lần đọc cả trang", async () => {
    const { room, wa } = await couple();
    await limit(room, { syncs: 2 });
    for (let i = 0; i < 2; i++) { wa.send({ t: "sync" }); await wa.next("page"); }
    wa.send({ t: "sync" });
    expect(await wa.next("error")).toMatchObject({ code: "quota" });
  });

  test("hạn mức còn nguyên sau khi Durable Object ngủ rồi dậy", async () => {
    const { a, room, wa } = await couple();
    await spent(room, a.id, today(), { msgs: 1_500 });
    await evictDurableObject(env.ROOMS.getByName(room));
    wa.send(msg());
    expect(await wa.next("error")).toMatchObject({ code: "quota" });
  });

  test("sang ngày mới (UTC) thì tính lại từ đầu", async () => {
    const { a, room, wa } = await couple();
    await spent(room, a.id, "2000-01-01", { msgs: 1_500, bytes: 4_000_000, blobs: 1_500, syncs: 1_000 });
    wa.send(msg()); await wa.next("ack");
    wa.send({ t: "sync" }); await wa.next("page");
  });

  test("gửi lại tin server đã có thì không tính, vẫn được báo đã nhận khi hết hạn mức", async () => {
    const { room, wa } = await couple();
    await limit(room, { msgs: 1 });
    const m = msg();
    wa.send(m); await wa.next("ack");
    wa.send(m);
    expect(await wa.next("ack")).toMatchObject({ id: m.id });
  });

  test("phòng đầy dung lượng thì không nhận thêm tin", async () => {
    const { room, wa } = await couple();
    await limit(room, { room: 1 });
    const m = msg();
    wa.send(m);
    expect(await wa.next("error")).toMatchObject({ code: "room_full", id: m.id });
    expect(await stored(room)).toBe(0);
  });
});

// `got` và `locoff` không ghi hàng nào, nhưng 20 tin WebSocket tính một lượt vào 100.000 lượt gọi mỗi ngày của cả tài khoản.
describe("dội lệnh", () => {
  const flood = (socket: Socket, message: object, times: number) => { for (let i = 0; i < times; i++) socket.send(message); };

  test("dội got không ngừng thì bị ngắt kết nối", async () => {
    const { wa } = await couple();
    flood(wa, { t: "got", seq: 1 }, 400);
    expect(await wa.waitClosed()).toBe(4008);
  });

  test("dội locoff thì bị ngắt, nhưng lệnh tắt vị trí vẫn được làm", async () => {
    const { room, wa, wb } = await couple();
    wa.send({ t: "loc", box: b64(100) });
    await wb.next("loc");
    flood(wa, { t: "locoff" }, 400);
    expect(await wa.waitClosed()).toBe(4008);
    expect(await inRoom(room, (_o, s) => s.storage.sql.exec("SELECT kind FROM blobs").toArray())).toEqual([]);
  });

  test("bị báo chậm lại mà vẫn dội tiếp thì bị ngắt", async () => {
    const { wa } = await couple();
    flood(wa, { t: "sync" }, 200);
    expect(await wa.waitClosed()).toBe(4008);
  });

  test("dùng bình thường dồn dập (60 xác nhận, 1 tắt vị trí, vài lệnh quá tốc độ) không bị ngắt", async () => {
    const { wa } = await couple();
    flood(wa, { t: "got", seq: 1 }, 60);
    wa.send({ t: "locoff" });
    flood(wa, { t: "sync" }, 65);
    await wa.next("error");
    await new Promise((r) => setTimeout(r, 300));
    expect(wa.closed).toBeNull();
  });
});

// Máy bị sửa lờ khung đóng và gửi tiếp: `close` chỉ tắt chiều server nói, tin vẫn tới Durable Object. Chỉ `abort` mới cắt.
test("máy bị sửa gửi tiếp sau khi bị ngắt thì Durable Object cắt hẳn kết nối", async () => {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  const wa = await Socket.open(a, true);
  await inRoom(room, (o) => { o.marker = 1; });
  for (let i = 0; i < 600; i++) wa.send({ t: "got", seq: 1 });
  await new Promise((r) => setTimeout(r, 500));
  expect(await inRoom(room, (o) => o.marker ?? null)).toBeNull(); // đối tượng đã dựng lại, mọi socket cũ đã đứt
});
